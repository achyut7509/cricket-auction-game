import { useState } from "react";
import { Check, Copy, Loader2, LogOut, Play, Share2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/common/Badges";

export function LobbyPanel({ room, participants, me, isHost, onStart, onLeave, busy }) {
    const [copied, setCopied] = useState("");
    const link = typeof window !== "undefined" ? `${window.location.origin}/room/${room.room_code}` : "";
    const bidderCount = (participants || []).filter((p) => p.participant_role !== "spectator" && !p.is_spectator).length;
    const spectatorCount = (participants || []).filter((p) => p.participant_role === "spectator" || p.is_spectator).length;

    const copy = async (value, label) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopied(label);
            setTimeout(() => setCopied(""), 1800);
        } catch {
            setCopied("");
        }
    };

    const share = async () => {
        const text = `Join my cricket auction — room code ${room.room_code}`;
        if (navigator.share) {
            try { await navigator.share({ title: room.name, text, url: link }); return; } catch { /* fall through */ }
        }
        copy(`${text} — ${link}`, "link");
    };

    return (
        <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <div className="rounded-xl border border-border/80 bg-gradient-to-b from-secondary/40 to-card p-5">
                <div className="flex items-center justify-between">
                    <p className="text-[10.5px] uppercase tracking-[0.16em] text-muted-foreground">Room code</p>
                    <StatusPill status={room.status} />
                </div>
                <p className="mt-2 font-mono text-3xl font-semibold tracking-[0.35em] text-foreground">{room.room_code}</p>

                <div className="mt-4 flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => copy(room.room_code, "code")}>
                        {copied === "code" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy code
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => copy(link, "link")}>
                        {copied === "link" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy link
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={share}>
                        <Share2 className="h-3.5 w-3.5" /> Share
                    </Button>
                </div>

                <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-border/60 pt-4 text-[12.5px]">
                    <div><dt className="text-[10px] uppercase tracking-wider text-muted-foreground">Room</dt><dd className="mt-0.5">{room.description || "Host-managed player pool"}</dd></div>
                    <div><dt className="text-[10px] uppercase tracking-wider text-muted-foreground">Mode</dt><dd className="mt-0.5 capitalize">{room.auction_type} bidding</dd></div>
                    <div><dt className="text-[10px] uppercase tracking-wider text-muted-foreground">Purse</dt><dd className="mt-0.5 num">{room.purse_limit} credits</dd></div>
                    <div><dt className="text-[10px] uppercase tracking-wider text-muted-foreground">Squad</dt><dd className="mt-0.5 num">{room.squad_size} players</dd></div>
                </dl>

                <div className="mt-5 flex flex-wrap gap-2">
                    {isHost ? (
                        <Button className="gap-1.5" disabled={busy || bidderCount < 2} onClick={onStart}>
                            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                            Start auction
                        </Button>
                    ) : (
                        <Button variant="outline" className="gap-1.5" disabled={busy} onClick={onLeave}>
                            <LogOut className="h-4 w-4" /> Leave room
                        </Button>
                    )}
                    {isHost && bidderCount < 2 ? (
                        <p className="self-center text-[11.5px] text-muted-foreground">At least two bidders are needed.</p>
                    ) : null}
                </div>
            </div>

            <div className="rounded-xl border border-border/80 bg-card/50">
                <header className="flex items-center justify-between border-b border-border/60 px-4 py-2.5">
                    <p className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
                        <Users className="h-3 w-3" /> Teams
                    </p>
                    <span className="num text-[12px]">{bidderCount}/{room.max_bidders} bidders · {spectatorCount} spectators</span>
                </header>
                <ul className="divide-y divide-border/50">
                    {(participants || []).map((p) => (
                        <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                            <div className="flex min-w-0 items-center gap-2">
                                <span className={`h-1.5 w-1.5 rounded-full ${p.connection_status === "connected" ? "bg-primary" : "bg-muted-foreground/50"}`} />
                                <div className="min-w-0">
                                    <p className="truncate text-[13px] font-medium">{p.team_name}</p>
                                    <p className="truncate text-[10.5px] text-muted-foreground">{p.display_name}</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                                {p.is_host ? <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-accent">Host</span> : null}
                                {p.participant_role === "spectator" || p.is_spectator ? <span className="rounded bg-secondary px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-muted-foreground">Spectator</span> : null}
                                {me?.id === p.id ? <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-primary">You</span> : null}
                            </div>
                        </li>
                    ))}
                    {Array.from({ length: Math.max(0, (room.max_bidders || 10) - (participants?.length || 0)) }).map((_, i) => (
                        <li key={`empty-${i}`} className="px-4 py-2.5 text-[12px] text-muted-foreground/60">Waiting for a team…</li>
                    ))}
                </ul>
            </div>
        </div>
    );
}