import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Download, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { listManagedPlayers, saveManagedPlayer, importManagedPlayers, archiveManagedPlayer, bulkSetBasePrice, bulkArchiveManagedPlayers } from "@/lib/player-management-fns";
import { PageHeader, SectionCard } from "@/components/common/Kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authed/admin/players")({
  head: () => ({ meta: [{ title: "Player management — Cricket Auction Arena" }] }),
  component: AdminPlayers,
});

const FIELDS = [
  ["Player Name","full_name","text"],["Not outs","not_outs","number"],["Runs","runs","number"],
  ["Highest","highest","number"],["Batting Avg","batting_avg","number"],["Batting SR","batting_sr","number"],
  ["30s","thirties","number"],["50s","fifties","number"],["4s","fours","number"],["6s","sixes","number"],
  ["Ducks","ducks","number"],["Wickets","wickets","number"],["Best","bowling_best","text"],
  ["3 Wickets","three_wickets","number"],["5 Wickets","five_wickets","number"],["Economy","economy","number"],
  ["Bowling SR","bowling_sr","number"],["Bowling Avg","bowling_avg","number"],
  ["Captaincy Matches","captaincy_matches","number"],["Captaincy Win %","captaincy_win_percentage","number"],
  ["Base Price","base_price","number"],
];


function crc32(bytes){let crc=0xffffffff;for(const b of bytes){crc^=b;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function zipStored(files){
  const enc=new TextEncoder(),locals=[],centrals=[];let offset=0;
  for(const [name,content] of files){const n=enc.encode(name),d=enc.encode(content),crc=crc32(d);
    const local=new Uint8Array(30+n.length+d.length),v=new DataView(local.buffer);
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0,true);v.setUint16(8,0,true);
    v.setUint32(14,crc,true);v.setUint32(18,d.length,true);v.setUint32(22,d.length,true);v.setUint16(26,n.length,true);
    local.set(n,30);local.set(d,30+n.length);locals.push(local);
    const central=new Uint8Array(46+n.length),c=new DataView(central.buffer);
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0,true);c.setUint16(10,0,true);
    c.setUint32(16,crc,true);c.setUint32(20,d.length,true);c.setUint32(24,d.length,true);c.setUint16(28,n.length,true);c.setUint32(42,offset,true);
    central.set(n,46);centrals.push(central);offset+=local.length;
  }
  const centralSize=centrals.reduce((a,b)=>a+b.length,0),end=new Uint8Array(22),e=new DataView(end.buffer);
  e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);
  e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
  return new Blob([...locals,...centrals,end],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}

function parseCsvClient(source) {
  const rows=[]; let row=[], field="", quoted=false; const text=String(source||"").replace(/^\uFEFF/,"");
  for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){field+='"';i++;}else if(c==='"')quoted=false;else field+=c;}
    else if(c==='"')quoted=true;else if(c===","){row.push(field);field="";}else if(c==="\n"){row.push(field);rows.push(row);row=[];field="";}else if(c!=="\r")field+=c;}
  if(field.length||row.length){row.push(field);rows.push(row);}return rows;
}
async function unzipEntry(bytes, wanted) {
  const view=new DataView(bytes); let eocd=-1;
  for(let i=bytes.byteLength-22;i>=Math.max(0,bytes.byteLength-65558);i--){if(view.getUint32(i,true)===0x06054b50){eocd=i;break;}}
  if(eocd<0)throw new Error("Invalid XLSX archive.");
  const count=view.getUint16(eocd+10,true), start=view.getUint32(eocd+16,true); let offset=start;
  for(let n=0;n<count;n++){if(view.getUint32(offset,true)!==0x02014b50)break;
    const method=view.getUint16(offset+10,true),size=view.getUint32(offset+20,true),nameLen=view.getUint16(offset+28,true),
      extraLen=view.getUint16(offset+30,true),commentLen=view.getUint16(offset+32,true),local=view.getUint32(offset+42,true);
    const name=new TextDecoder().decode(new Uint8Array(bytes,offset+46,nameLen));
    if(name===wanted){const localName=view.getUint16(local+26,true),localExtra=view.getUint16(local+28,true),begin=local+30+localName+localExtra;
      const compressed=new Uint8Array(bytes,begin,size);
      if(method===0)return new TextDecoder().decode(compressed);
      if(method!==8)throw new Error("Unsupported XLSX compression method.");
      const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return await new Response(stream).text();
    }
    offset+=46+nameLen+extraLen+commentLen;
  }
  return null;
}
async function readXlsxRows(file) {
  const bytes=await file.arrayBuffer();
  const sharedXml=await unzipEntry(bytes,"xl/sharedStrings.xml");
  const strings=[];
  if(sharedXml){const doc=new DOMParser().parseFromString(sharedXml,"application/xml");for(const si of [...doc.getElementsByTagName("si")])strings.push([...si.getElementsByTagName("t")].map(t=>t.textContent||"").join(""));}
  const sheet=await unzipEntry(bytes,"xl/worksheets/sheet1.xml");
  if(!sheet)throw new Error("Could not find the first worksheet in this Excel file.");
  const doc=new DOMParser().parseFromString(sheet,"application/xml");
  const colIndex=ref=>{let n=0;for(const c of ref.replace(/[0-9]/g,""))n=n*26+c.charCodeAt(0)-64;return n-1;};
  return [...doc.getElementsByTagName("row")].map(row=>{
    const values=[];for(const cell of [...row.getElementsByTagName("c")]){const idx=colIndex(cell.getAttribute("r")||"A1"),type=cell.getAttribute("t"),v=cell.getElementsByTagName("v")[0];
      let value=v?.textContent??"";if(type==="s")value=strings[Number(value)]??"";else if(type==="inlineStr")value=[...cell.getElementsByTagName("t")].map(t=>t.textContent||"").join("");
      values[idx]=value;
    }return values.map(v=>v??"");
  });
}

const emptyPlayer = () => Object.fromEntries(FIELDS.map(([,key])=>[key,key==="full_name"||key==="bowling_best"?"":key==="base_price"?0:null]));
const numberFields = new Set(FIELDS.filter(([,k,t])=>t==="number").map(([,k])=>k));
const integerFields = new Set(["not_outs","runs","highest","thirties","fifties","fours","sixes","ducks","wickets","three_wickets","five_wickets","captaincy_matches"]);

function AdminPlayers() {
  const listFn=useServerFn(listManagedPlayers), saveFn=useServerFn(saveManagedPlayer),
    importFn=useServerFn(importManagedPlayers), archiveFn=useServerFn(archiveManagedPlayer),
    bulkFn=useServerFn(bulkSetBasePrice), bulkArchiveFn=useServerFn(bulkArchiveManagedPlayers);
  const [rows,setRows]=useState(null),[history,setHistory]=useState([]),[search,setSearch]=useState(""),[editing,setEditing]=useState(null),
    [busy,setBusy]=useState(false),[selected,setSelected]=useState([]),[fileName,setFileName]=useState(""),
    [preview,setPreview]=useState(null),[bulkPrice,setBulkPrice]=useState(""),[duplicateMode,setDuplicateMode]=useState("skip");
  const fileRef=useRef(null);

  const refresh=async()=>{try{const result=await listFn();setRows(result.players||[]);setHistory(result.history||[]);}catch(e){toast.error(e.message||"Unable to load players.");setRows([]);}};
  useEffect(()=>{refresh();},[]);
  const filtered=useMemo(()=>{const q=search.trim().toLowerCase();return (rows||[]).filter(p=>!q||[p.full_name,p.player_key].some(v=>String(v||"").toLowerCase().includes(q)));},[rows,search]);

  const change=(key,value)=>setEditing(old=>({...old,[key]:numberFields.has(key)?(value===""?null:Number(value)):value}));
  const save=async()=>{
    if(!editing?.full_name?.trim()){toast.error("Player Name is required.");return;}
    if(editing.base_price===null||editing.base_price===undefined||!Number.isFinite(Number(editing.base_price))||Number(editing.base_price)<0){toast.error("Enter a valid non-negative Base Price.");return;}
    setBusy(true);
    try{const result=await saveFn({data:{id:editing.id,player:{...emptyPlayer(),...editing,base_price:Number(editing.base_price)}}});
      if(!result.ok)throw new Error(result.error);toast.success(editing.id?"Player updated.":"Player added.");setEditing(null);await refresh();
    }catch(e){toast.error(e.message||"Save failed.");}finally{setBusy(false);}
  };

  const parseFile=async(file)=>{
    if(!file)return;
    setFileName(file.name);setPreview(null);setBusy(true);
    try{
      const isExcel=/\.xlsx?$/i.test(file.name);
      const matrix=isExcel?await readXlsxRows(file):parseCsvClient(await file.text());
      if(!matrix.length)throw new Error("The file is empty.");
      const headers=matrix[0].map(v=>String(v).trim());
      const missing=FIELDS.map(([label])=>label).filter(label=>!headers.includes(label));
      if(missing.length)throw new Error(`Missing required column headers: ${missing.join(", ")}`);
      const index=Object.fromEntries(FIELDS.map(([label,key])=>[key,headers.indexOf(label)]));
      const valid=[],invalid=[];
      matrix.slice(1).forEach((cells,i)=>{
        if(!cells.some(v=>String(v??"").trim()))return;
        const values={};
        for(const [label,key,type] of FIELDS){
          const raw=String(cells[index[key]]??"").trim();
          if(type==="text")values[key]=raw|| (key==="bowling_best"?null:"");
          else if(raw==="")values[key]=key==="base_price"?null:null;
          else {const n=Number(raw.replace(/,/g,""));if(!Number.isFinite(n)||(key==="base_price"&&n<0)||(integerFields.has(key)&&!Number.isInteger(n))){values[key]=null;invalid.push({row:i+2,player:cells[index.full_name]||"",issue:`${label} must be a valid ${key==="base_price"?"non-negative ":""}${integerFields.has(key)?"integer":"number"}`});}else values[key]=n;}
        }
        if(!values.full_name)invalid.push({row:i+2,player:"",issue:"Player Name is required"});
        if(values.base_price===null)invalid.push({row:i+2,player:values.full_name,issue:"Base Price is required"});
        if(!invalid.some(e=>e.row===i+2))valid.push({row:i+2,values});
      });
      const seen=new Set(),duplicates=[];
      valid.forEach(r=>{const key=r.values.full_name.trim().toLowerCase();if(seen.has(key))duplicates.push({row:r.row,player:r.values.full_name,issue:"Duplicate player name in this file"});else seen.add(key);});
      setPreview({valid,invalid,duplicates,total:matrix.length-1});
    }catch(e){toast.error(e.message||"Unable to read file.");}finally{setBusy(false);}
  };

  const importNow=async()=>{
    if(!preview?.valid?.length)return;
    setBusy(true);
    try{const result=await importFn({data:{fileName,rows:preview.valid,duplicates:duplicateMode}});
      if(!result.ok)throw new Error(result.error);
      toast.success(`Import complete: ${result.created} added, ${result.updated} updated, ${result.skipped} duplicates skipped.`);
      if(result.rejected?.length)toast.error(`${result.rejected.length} rows rejected by server validation.`);
      setPreview(null);setFileName("");if(fileRef.current)fileRef.current.value="";await refresh();
    }catch(e){toast.error(e.message||"Import failed.");}finally{setBusy(false);}
  };
  const downloadTemplate=()=>{
    const csv=FIELDS.map(([label])=>label).join(",")+"\n";
    const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);
    const a=document.createElement("a");a.href=url;a.download="cricket-player-template.csv";a.click();URL.revokeObjectURL(url);
  };
  const downloadExcelTemplate=()=>{
    const headers=FIELDS.map(([label],i)=>`<c r="${String.fromCharCode(65+i)}1" t="inlineStr"><is><t>${label.replace(/&/g,"&amp;").replace(/</g,"&lt;")}</t></is></c>`).join("");
    const files=[
      ["[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
      ["_rels/.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ["xl/workbook.xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Players" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ["xl/_rels/workbook.xml.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
      ["xl/worksheets/sheet1.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1">${headers}</row></sheetData></worksheet>`]
    ];
    const url=URL.createObjectURL(zipStored(files));const a=document.createElement("a");a.href=url;a.download="cricket-player-template.xlsx";a.click();URL.revokeObjectURL(url);
  };
  const exportCsv=()=>{
    const quote=v=>`"${String(v??"").replace(/"/g,'""')}"`;
    const csv=[FIELDS.map(([label])=>quote(label)).join(","),...filtered.map(p=>FIELDS.map(([,key])=>quote(p[key])).join(","))].join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="players-export.csv";a.click();URL.revokeObjectURL(url);
  };
  const archive=async(p)=>{if(!confirm(`Archive ${p.full_name}? Historical auction data will be preserved.`))return;
    try{await archiveFn({data:{id:p.id}});toast.success("Player archived.");await refresh();}catch(e){toast.error(e.message||"Archive failed.");}};
  const bulkArchive=async()=>{if(!selected.length||!confirm(`Archive ${selected.length} selected players?`))return;
    try{const r=await bulkArchiveFn({data:{ids:selected}});toast.success(`${r.archived} players archived.`);setSelected([]);await refresh();}catch(e){toast.error(e.message||"Bulk archive failed.");}};
  const exportSelected=()=>{const picked=(rows||[]).filter(p=>selected.includes(p.id));const quote=v=>`"${String(v??"").replace(/"/g,'""')}"`;
    const csv=[FIELDS.map(([label])=>quote(label)).join(","),...picked.map(p=>FIELDS.map(([,key])=>quote(p[key])).join(","))].join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="selected-players.csv";a.click();URL.revokeObjectURL(url);};
  const bulkUpdate=async()=>{const n=Number(bulkPrice);if(!selected.length||!Number.isFinite(n)||n<0){toast.error("Select players and enter a valid base price.");return;}
    try{const r=await bulkFn({data:{ids:selected,base_price:n}});toast.success(`${r.updated} players updated.`);setSelected([]);setBulkPrice("");await refresh();}catch(e){toast.error(e.message||"Bulk update failed.");}};
  const toggle=id=>setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);

  return <div className="space-y-4">
    <PageHeader eyebrow="Host control panel" title="Player Management" description="Import, edit, search, export and manage the central player database. All 21 imported fields are editable." />
    <div className="grid gap-3 sm:grid-cols-3">
      <Stat label="Total Players" value={rows?.length??"—"}/>
      <Stat label="Showing" value={filtered.length}/>
      <Stat label="Selected" value={selected.length}/>
    </div>
    <SectionCard title="Import player database">
      <div className="flex flex-wrap items-center gap-2">
        <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" onChange={e=>parseFile(e.target.files?.[0])} className="max-w-full text-xs"/>
        <Button size="sm" variant="outline" onClick={downloadTemplate}><Download className="mr-1 h-4 w-4"/>CSV template</Button>
        <Button size="sm" variant="outline" onClick={downloadExcelTemplate}><Download className="mr-1 h-4 w-4"/>Excel template</Button>
        <Button size="sm" variant="outline" onClick={()=>setEditing(emptyPlayer())}><Plus className="mr-1 h-4 w-4"/>Add player</Button>
        <Button size="sm" variant="outline" onClick={exportCsv}><Download className="mr-1 h-4 w-4"/>Export filtered</Button>
      </div>
      {fileName&&<p className="mt-2 text-xs text-muted-foreground">{fileName}</p>}
      {preview&&<div className="mt-4 space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><Stat label="Rows detected" value={preview.total}/><Stat label="Valid" value={preview.valid.length}/><Stat label="Invalid" value={preview.invalid.length}/><Stat label="Duplicates in file" value={preview.duplicates.length}/></div>
        <div className="flex flex-wrap items-center gap-2"><label className="text-xs">Existing player duplicates:</label><select className="rounded-md border bg-background p-2 text-xs" value={duplicateMode} onChange={e=>setDuplicateMode(e.target.value)}><option value="skip">Skip existing</option><option value="update">Update existing</option></select>
          <Button size="sm" disabled={busy||!preview.valid.length} onClick={importNow}><Upload className="mr-1 h-4 w-4"/>Import {preview.valid.length} valid rows</Button>
          <Button size="sm" variant="ghost" onClick={()=>setPreview(null)}>Cancel</Button>
        </div>
        {(preview.invalid.length>0||preview.duplicates.length>0)&&<div className="max-h-40 overflow-auto rounded border p-2 text-xs">
          {[...preview.invalid,...preview.duplicates].map((e,i)=><p key={i} className="text-destructive">Row {e.row} · {e.player||"(blank)"} · {e.issue}</p>)}
        </div>}
        <div className="max-h-64 overflow-auto rounded border"><table className="w-full text-xs"><thead><tr>{FIELDS.map(([label])=><th key={label} className="whitespace-nowrap px-2 py-2 text-left">{label}</th>)}</tr></thead><tbody>{preview.valid.slice(0,50).map(r=><tr key={r.row} className="border-t">{FIELDS.map(([,key])=><td key={key} className="whitespace-nowrap px-2 py-1">{r.values[key]??"—"}</td>)}</tr>)}</tbody></table></div>
      </div>}
    </SectionCard>
    <SectionCard title="Player database">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"/><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search player name or key" className="pl-9"/></div>
        <Button size="sm" variant="outline" onClick={refresh}>Refresh</Button>
      </div>
      {selected.length>0&&<div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-secondary/50 p-2">
        <span className="text-xs">{selected.length} selected</span><Input type="number" min="0" value={bulkPrice} onChange={e=>setBulkPrice(e.target.value)} placeholder="New base price" className="w-36"/>
        <Button size="sm" onClick={bulkUpdate}>Apply base price</Button><Button size="sm" variant="outline" onClick={exportSelected}>Export selected</Button><Button size="sm" variant="destructive" onClick={bulkArchive}>Archive selected</Button><Button size="sm" variant="ghost" onClick={()=>setSelected([])}>Clear selection</Button>
      </div>}
      {!rows?<div className="space-y-2">{[0,1,2].map(i=><Skeleton key={i} className="h-10"/> )}</div>:<div className="overflow-x-auto"><table className="w-full min-w-[900px] text-xs">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2"><input type="checkbox" checked={filtered.length>0&&filtered.every(p=>selected.includes(p.id))} onChange={e=>setSelected(e.target.checked?filtered.map(p=>p.id):[])}/></th>{["Player Name","Runs","Highest","Batting Avg","Batting SR","Wickets","Economy","Captaincy Win %","Base Price","Actions"].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{filtered.map(p=><tr key={p.id} className="border-b border-border/60 hover:bg-secondary/20">
          <td className="p-2"><input type="checkbox" checked={selected.includes(p.id)} onChange={()=>toggle(p.id)}/></td>
          <td className="p-2 font-medium">{p.full_name}</td><td className="p-2">{p.runs??"—"}</td><td className="p-2">{p.highest??"—"}</td><td className="p-2">{p.batting_avg??"—"}</td><td className="p-2">{p.batting_sr??"—"}</td><td className="p-2">{p.wickets??"—"}</td><td className="p-2">{p.economy??"—"}</td><td className="p-2">{p.captaincy_win_percentage??"—"}</td><td className="p-2">{p.base_price??"—"}</td>
          <td className="p-2"><div className="flex gap-1"><Button size="sm" variant="ghost" onClick={()=>setEditing({...emptyPlayer(),...p})}><Pencil className="h-3.5 w-3.5"/></Button><Button size="sm" variant="ghost" className="text-destructive" onClick={()=>archive(p)}><Trash2 className="h-3.5 w-3.5"/></Button></div></td>
        </tr>)}</tbody></table>{filtered.length===0&&<p className="p-8 text-center text-muted-foreground">No players found.</p>}</div>}
    </SectionCard>
    <SectionCard title="Import and edit history">
      {history.length===0?<p className="py-4 text-xs text-muted-foreground">No player-management history yet.</p>:
        <div className="max-h-64 divide-y divide-border/60 overflow-auto">
          {history.map(item=><div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
            <div><p className="font-medium">{item.file_name||item.import_type||"Player update"}</p>
              <p className="text-muted-foreground">{item.import_type} · {item.successful_rows||0} successful · {item.duplicate_rows||0} duplicates · {item.rejected_rows||0} rejected</p>
            </div><div className="text-right text-muted-foreground"><p>{item.administrator_email||item.created_by||"Host"}</p><p>{item.created_date?new Date(item.created_date).toLocaleString():""}</p></div>
          </div>)}
        </div>}
    </SectionCard>
    <Dialog open={!!editing} onOpenChange={v=>!v&&setEditing(null)}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>{editing?.id?"Edit player — all 21 fields":"Add player"}</DialogTitle></DialogHeader>
        {editing&&<div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map(([label,key,type])=><div key={key} className="space-y-1"><Label>{label}{(key==="full_name"||key==="base_price")?" *":""}</Label>
            <Input type={type==="number"?"number":"text"} min={type==="number"?"0":undefined} step="any" value={editing[key]??""} onChange={e=>change(key,e.target.value)} placeholder={key==="base_price"?"Required": "Optional"}/>
          </div>)}
          <div className="col-span-full flex flex-wrap justify-end gap-2 pt-3"><Button variant="outline" onClick={()=>setEditing(null)}>Cancel</Button><Button disabled={busy} onClick={save}>{busy?"Saving…":"Save changes"}</Button></div>
        </div>}
      </DialogContent>
    </Dialog>
  </div>;
}
function Stat({label,value}){return <div className="rounded-lg border border-border/70 bg-card/50 p-3"><p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{value}</p></div>}
