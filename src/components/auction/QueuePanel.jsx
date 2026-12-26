import { Gavel, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TierBadge } from "@/components/common/Badges";
import { cn } from "@/lib/utils";

export function QueuePanel({ queue, isHost, onNominate, busy, currentKey }) {
    return (
        <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-border/60 px-3 py-2">
                <p className="text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">Up next</p>
                {isHost ? (
                    <Button size="sm" variant="ghost" className="h-6 gap-1 px-1.5 text-[11px]" disabled={busy} onClick={() => onNominate("")}>
                        <Plus className="h-3 w-3" /> Auto
                    </Button>
                ) : null}
            </div>
            <ul className="max-h-[420px] divide-y divide-border/40 overflow-y-auto no-scrollbar">
                {(queue || []).length === 0 ? (
                    <li className="px-3 py-6 text-center text-[11.5px] text-muted-foreground">Reserve pool empty.</li>
                ) : (
                    queue.map((p) => (
                        <li key={p.id} className={cn("flex items-center gap-2 px-3 py-2", p.player_key === currentKey && "bg-secondary/40")}>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-[12px] font-medium">{p.full_name}</p>
                                <div className="mt-0.5 flex items-center gap-1.5">
                                    <span className="num text-[10.5px] text-muted-foreground">{p.base_price}</span>
                                    <TierBadge tier={p.price_tier} className="scale-90" />
                                </div>
                            </div>
                            {isHost ? (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onNominate(p.player_key)}
                                    className="rounded border border-border/70 p-1 text-muted-foreground transition hover:border-primary/50 hover:text-primary disabled:opacity-40"
                                    title="Nominate"
                                >
                                    <Gavel className="h-3 w-3" />
                                </button>
                            ) : null}
                        </li>
                    ))
                )}
            </ul>
        </div>
    );
}