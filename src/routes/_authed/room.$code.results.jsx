import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Trophy, Users } from "lucide-react";
import { getRoomResults } from "@/lib/server-fns";
import { PageHeader, SectionCard } from "@/components/common/Kit";
import { StatusPill } from "@/components/common/Badges";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function zipStored(files) {
    const encoder = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const [name, content] of files) {
        const nameBytes = encoder.encode(name);
        const data = encoder.encode(content);
        const crc = crc32(data);
        const local = new Uint8Array(30 + nameBytes.length + data.length);
        const localView = new DataView(local.buffer);
        localView.setUint32(0, 0x04034b50, true);
        localView.setUint16(4, 20, true);
        localView.setUint32(14, crc, true);
        localView.setUint32(18, data.length, true);
        localView.setUint32(22, data.length, true);
        localView.setUint16(26, nameBytes.length, true);
        local.set(nameBytes, 30);
        local.set(data, 30 + nameBytes.length);
        locals.push(local);

        const central = new Uint8Array(46 + nameBytes.length);
        const centralView = new DataView(central.buffer);
        centralView.setUint32(0, 0x02014b50, true);
        centralView.setUint16(4, 20, true);
        centralView.setUint16(6, 20, true);
        centralView.setUint32(16, crc, true);
        centralView.setUint32(20, data.length, true);
        centralView.setUint32(24, data.length, true);
        centralView.setUint16(28, nameBytes.length, true);
        centralView.setUint32(42, offset, true);
        central.set(nameBytes, 46);
        centrals.push(central);
        offset += local.length;
    }
    const centralSize = centrals.reduce((sum, entry) => sum + entry.length, 0);
    const end = new Uint8Array(22);
    const endView = new DataView(end.buffer);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(8, files.length, true);
    endView.setUint16(10, files.length, true);
    endView.setUint32(12, centralSize, true);
    endView.setUint32(16, offset, true);
    return new Blob([...locals, ...centrals, end], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export const Route = createFileRoute("/_authed/room/$code/results")({
    head: () => ({ meta: [{ title: "Auction results — Cricket Auction Arena" }] }),
    component: ResultsPage,
});

function ResultsPage() {
    const { code } = Route.useParams();
    const load = useServerFn(getRoomResults);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => {
        let alive = true;
        load({ data: { roomCode: code } })
            .then((res) => { if (alive) { if (res.ok) setData(res); else setError(res.error); } })
            .catch((e) => { if (alive) setError(e.message || "Could not load results."); });
        return () => { alive = false; };
    }, [load, code]);

    const teams = useMemo(() => {
        if (!data) return [];
        const pool = new Map(data.pool.map((p) => [p.player_key, p]));
        return data.participants.map((p) => {
            const squad = data.squads
                .filter((s) => s.participant_id === p.id)
                .map((s) => ({ ...s, pool: pool.get(s.player_key) || {} }))
                .sort((a, b) => (a.batting_order || 99) - (b.batting_order || 99));
            const bat = squad.slice().sort((a, b) => (b.pool.batting_score || 0) - (a.pool.batting_score || 0)).slice(0, 7);
            const bowl = squad.slice().sort((a, b) => (b.pool.bowling_score || 0) - (a.pool.bowling_score || 0)).slice(0, 5);
            const allRounders = squad.filter((s) => s.pool.playing_role === "All-rounder").length;
            const keepers = squad.filter((s) => s.pool.playing_role === "Wicketkeeper" || s.is_keeper).length;
            const spent = p.purse_spent || 0;
            const highest = squad.reduce((a, s) => Math.max(a, s.purchase_price || 0), 0);
            return {
                participant: p,
                squad,
                spent,
                remaining: p.purse_remaining || 0,
                average: squad.length ? Math.round((spent / squad.length) * 10) / 10 : 0,
                highest,
                batting: Math.round(bat.reduce((a, s) => a + (s.pool.batting_score || 0), 0)),
                bowling: Math.round(bowl.reduce((a, s) => a + (s.pool.bowling_score || 0), 0)),
                allRounders,
                keepers,
                short: Math.max(0, (data.room.squad_size || 11) - squad.length),
            };
        });
    }, [data]);

    if (error) return <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-5 text-sm text-destructive">{error}</div>;
    if (!data) return <div className="space-y-3"><Skeleton className="h-12 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>;

    const { room } = data;
    const exportCsv = () => {
        const quote = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
        const rows = [
            ["Participant", "Starting Purse", "Spent", "Remaining", "Players"],
            ...teams.map((team) => [
                team.participant.team_name,
                team.participant.purse_total,
                team.spent,
                team.remaining,
                team.squad.length,
            ]),
        ];
        const csv = rows.map((row) => row.map(quote).join(",")).join("\r\n");
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `${room.name || "auction"}-results.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };
    const exportXlsx = () => {
        const escapeXml = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const sheetRows = (rows) => rows.map((row) => `<row>${row.map((value) => `<c t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`).join("")}</row>`).join("");
        const participantRows = [
            ["Participant", "Starting Purse", "Spent", "Remaining", "Players"],
            ...teams.map((team) => [team.participant.team_name, team.participant.purse_total, team.spent, team.remaining, team.squad.length]),
        ];
        const playerRows = [
            ["Player", "Base Price", "Final Price", "Winning Team", "Status"],
            ...data.pool.map((player) => [
                player.full_name,
                player.base_price,
                player.sold_price || "",
                player.sold_to_team || "",
                player.status === "sold" ? "SOLD" : player.status === "unsold" ? "UNSOLD" : "PENDING",
            ]),
        ];
        const files = [
            ["[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
            ["_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
            ["xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Participants" sheetId="1" r:id="rId1"/><sheet name="Players" sheetId="2" r:id="rId2"/></sheets></workbook>'],
            ["xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>'],
            ["xl/worksheets/sheet1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows(participantRows)}</sheetData></worksheet>`],
            ["xl/worksheets/sheet2.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows(playerRows)}</sheetData></worksheet>`],
        ];
        const url = URL.createObjectURL(zipStored(files));
        const link = document.createElement("a");
        link.href = url;
        link.download = `${room.name || "auction"}-results.xlsx`;
        link.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div>
            <Link to="/room/$code" params={{ code }} className="mb-3 inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-3.5 w-3.5" /> Back to room
            </Link>
            <PageHeader
                eyebrow="Auction results"
                title={room.name}
                description={`${room.description || "Host-managed player pool"} · ${room.purse_limit} credits purse`}
                actions={
                    <>
                        <StatusPill status={room.status} />
                        <Button size="sm" variant="outline" onClick={exportCsv}>Export CSV</Button>
                        <Button size="sm" variant="outline" onClick={exportXlsx}>Export XLSX</Button>
                        <Button asChild size="sm" variant="outline"><Link to="/room/$code/match" params={{ code }}>Matches</Link></Button>
                    </>
                }
            />

            <SectionCard title="Team comparison" bodyClassName="p-0">
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-[12.5px]">
                        <thead>
                            <tr className="border-b border-border/60 text-left text-[10px] uppercase tracking-wider text-muted-foreground">
                                <th className="px-4 py-2">Team</th>
                                <th className="px-2 py-2 text-right">Squad</th>
                                <th className="px-2 py-2 text-right">Spent</th>
                                <th className="px-2 py-2 text-right">Left</th>
                                <th className="px-2 py-2 text-right">Avg</th>
                                <th className="px-2 py-2 text-right">Top buy</th>
                                <th className="px-2 py-2 text-right">Bat</th>
                                <th className="px-2 py-2 text-right">Bowl</th>
                                <th className="px-2 py-2 text-right">AR</th>
                                <th className="px-4 py-2 text-right">WK</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50">
                            {teams.map((t) => (
                                <tr key={t.participant.id} className={t.short ? "bg-destructive/5" : ""}>
                                    <td className="px-4 py-2">
                                        <span className="font-medium">{t.participant.team_name}</span>
                                        {t.participant.is_host ? <span className="ml-1.5 rounded bg-accent/15 px-1 text-[9px] uppercase text-accent">Host</span> : null}
                                        {t.short ? <span className="ml-1.5 text-[10.5px] text-destructive">{t.short} short</span> : null}
                                    </td>
                                    <td className="px-2 py-2 text-right num">{t.squad.length}/{room.squad_size}</td>
                                    <td className="px-2 py-2 text-right num">{t.spent}</td>
                                    <td className="px-2 py-2 text-right num text-muted-foreground">{t.remaining}</td>
                                    <td className="px-2 py-2 text-right num">{t.average}</td>
                                    <td className="px-2 py-2 text-right num text-accent">{t.highest}</td>
                                    <td className="px-2 py-2 text-right num">{t.batting}</td>
                                    <td className="px-2 py-2 text-right num">{t.bowling}</td>
                                    <td className="px-2 py-2 text-right num">{t.allRounders}</td>
                                    <td className="px-4 py-2 text-right num">{t.keepers}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </SectionCard>

            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {teams.map((t) => (
                    <SectionCard key={t.participant.id} title={t.participant.team_name} subtitle={`${t.squad.length} players · ${t.remaining} credits left`} bodyClassName="p-0">
                        {t.squad.length === 0 ? (
                            <p className="flex items-center justify-center gap-1.5 px-4 py-8 text-[12px] text-muted-foreground"><Users className="h-3.5 w-3.5" /> No players bought</p>
                        ) : (
                            <ul className="divide-y divide-border/50">
                                {t.squad.map((s) => (
                                    <li key={s.id} className="flex items-center justify-between gap-2 px-4 py-1.5 text-[12px]">
                                        <span className="flex min-w-0 items-center gap-1.5">
                                            <span className="num w-4 text-[10px] text-muted-foreground">{s.batting_order}</span>
                                            <span className="truncate">{s.player_name}</span>
                                            {s.pool.playing_role ? <span className="shrink-0 text-[9.5px] uppercase text-muted-foreground">{s.pool.playing_role.slice(0, 3)}</span> : null}
                                        </span>
                                        <span className="num shrink-0 text-muted-foreground">{s.purchase_price}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </SectionCard>
                ))}
            </div>

            {teams.some((t) => t.short > 0) && room.status === "AUCTION_LIVE" ? (
                <div className="mt-4 flex items-center gap-2 rounded-xl border border-accent/40 bg-accent/10 p-3 text-[12.5px] text-accent">
                    <Trophy className="h-4 w-4" /> Some teams still need players — keep nominating from the reserve pool.
                </div>
            ) : null}
        </div>
    );
}