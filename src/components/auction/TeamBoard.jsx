import { cn } from "@/lib/utils";
import { Credits } from "@/components/common/Badges";

export function TeamBoard({ participants, room, meId, isHost = false, onHold }) {
    const slots = Array.from({ length: room?.max_bidders || 10 });
    return (
        <div className="grid grid-cols-1 gap-2">
            {slots.map((_, i) => {
                const p = participants[i];
                if (!p) {
                    return (
                        <div key={i} className="rounded-lg border border-dashed border-border/60 px-3 py-2.5 text-[11.5px] text-muted-foreground/70">
                            Empty seat
                        </div>
                    );
                }
                const spent = p.purse_spent || 0;
                const pct = room?.purse_limit ? Math.min(100, (spent / room.purse_limit) * 100) : 0;
                const isMe = p.id === meId;
                const full = (p.players_count || 0) >= (room?.squad_size || 11);
                return (
                    <div
                        key={p.id}
                        className={cn(
                            "rounded-lg border px-3 py-2.5 transition",
                            isMe ? "border-primary/50 bg-primary/[0.07]" : "border-border/70 bg-card/60",
                        )}
                    >
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                                <span
                                    className={cn(
                                        "h-1.5 w-1.5 shrink-0 rounded-full",
                                        p.connection_status === "connected" ? "bg-primary" : "bg-muted-foreground/50",
                                    )}
                                />
                                <p className="truncate text-[12.5px] font-medium">{p.team_name}</p>
                                {p.is_host ? <span className="rounded bg-accent/15 px-1 text-[9px] uppercase tracking-wide text-accent">H</span> : null}
                                {isMe ? <span className="rounded bg-primary/15 px-1 text-[9px] uppercase tracking-wide text-primary">You</span> : null}
                            </div>
                            <span className={cn("num text-[12px] font-semibold", full && "text-primary")}>
                                {p.players_count || 0}/{room?.squad_size || 11}
                            </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px]">
                            <span className="text-muted-foreground">
                                <Credits value={p.purse_remaining} unit={false} /> left
                            </span>
                            <span className="text-muted-foreground">
                                spent <Credits value={spent} unit={false} />
                            </span>
                        </div>
                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-secondary">
                            <div className="h-full rounded-full bg-primary/70" style={{ width: `${pct}%` }} />
                        </div>
                        {isHost && !p.is_spectator && p.participant_role !== "spectator" ? (
                            <button
                                type="button"
                                onClick={() => onHold?.(p.id, !p.bidder_held)}
                                className={`mt-2 rounded-md border px-2 py-1 text-[10.5px] ${p.bidder_held ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}
                            >
                                {p.bidder_held ? "Release bid hold" : "Hold bidder"}
                            </button>
                        ) : null}
                    </div>
                );
            })}
        </div>
    );
}