import { Gavel } from "lucide-react";
import { TierBadge, RoleTag } from "@/components/common/Badges";
import { cn } from "@/lib/utils";

export function recordLabel(player) {
    return player ? "Host-managed player statistics" : "";
}

const fmt = (v, digits) => (v == null || v === 0 ? "—" : digits ? Number(v).toFixed(digits) : v);

export function PlayerLotCard({ player, compact = false, children }) {
    if (!player) {
        return (
            <div className="grid h-full min-h-[300px] place-items-center rounded-xl border border-dashed border-border/70 bg-card/30 p-6 text-center">
                <div>
                    <Gavel className="mx-auto h-6 w-6 text-muted-foreground/50" />
                    <p className="mt-3 font-heading text-sm font-semibold">No player on the block</p>
                    <p className="mt-1 text-[12px] text-muted-foreground">The host nominates the next lot.</p>
                </div>
            </div>
        );
    }

    return (
        <div className={cn("overflow-hidden rounded-xl border border-border/80 bg-gradient-to-b from-secondary/40 to-card", compact && "text-sm")}>
            <div className="flex items-start gap-4 p-4">
                <div className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-secondary/80 font-display text-xl font-semibold ring-1 ring-border">
                    {(player.full_name || "?").split(" ").map((p) => p[0]).slice(0, 2).join("")}
                </div>
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-lg font-semibold leading-tight tracking-tight">{player.full_name}</h3>
                        <TierBadge tier={player.price_tier} score={Math.round(player.performance_score || 0)} />
                    </div>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                        {player.nationality || "—"} · {player.playing_role || "Player"}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {player.batting_style ? <RoleTag role={player.batting_style} /> : null}
                        {player.bowling_style ? <RoleTag role={player.bowling_style} /> : null}
                        {player.data_quality && player.data_quality !== "complete" ? (
                            <span className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-accent">
                                {player.data_quality} data
                            </span>
                        ) : null}
                    </div>
                </div>
            </div>

            <div className="border-y border-border/60 bg-background/30 px-4 py-2">
                <p className="text-[10px] uppercase tracking-[0.16em] text-primary/90">{recordLabel(player)}</p>
            </div>

            <div className="grid grid-cols-4 gap-px bg-border/40">
                {[
                    ["MAT", player.matches],
                    ["RUNS", player.runs],
                    ["HS", player.highest_score],
                    ["AVG", fmt(player.batting_average, 1)],
                    ["SR", fmt(player.strike_rate, 1)],
                    ["4s", player.fours],
                    ["6s", player.sixes],
                    ["WKTS", player.wickets],
                    ["ECON", fmt(player.economy_rate, 2)],
                    ["BOWL AVG", fmt(player.bowling_average, 1)],
                    ["CT", player.catches],
                    ["POTM", player.player_of_match_awards],
                ].map(([k, v]) => (
                    <div key={k} className="bg-card px-2.5 py-2">
                        <p className="text-[9px] uppercase tracking-wider text-muted-foreground">{k}</p>
                        <p className="num text-[13px] font-semibold">{v ?? "—"}</p>
                    </div>
                ))}
            </div>

            <div className="grid grid-cols-5 gap-2 border-t border-border/60 px-4 py-2.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                <span>Bat {Math.round(player.batting_score || 0)}</span>
                <span>Bowl {Math.round(player.bowling_score || 0)}</span>
                <span>Field {Math.round(player.fielding_score || 0)}</span>
                <span>Exp {Math.round(player.experience_score || 0)}</span>
                <span>Rec {Math.round(player.recognition_score || 0)}</span>
            </div>

            {children}
        </div>
    );
}