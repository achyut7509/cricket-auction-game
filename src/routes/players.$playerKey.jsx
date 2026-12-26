import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { localClient } from "@/api/localClient";
import { PageHeader, SectionCard } from "@/components/common/Kit";

export const Route = createFileRoute("/players/$playerKey")({
    head: () => ({ meta: [{ title: "Player — Cricket Auction Arena" }] }),
    component: PlayerDetail,
});

function PlayerDetail() {
    const { playerKey } = Route.useParams();
    const [player, setPlayer] = useState(null);
    useEffect(() => {
        localClient.entities.PlayerMaster.filter({ player_key: playerKey }, { limit: 1 })
            .then((page) => setPlayer((page.items || page)[0] || null))
            .catch(() => setPlayer(null));
    }, [playerKey]);
    if (!player) return <p className="py-10 text-center text-sm text-muted-foreground">Player not found.</p>;
    const fields = [
        ["Player Name", player.full_name], ["Not outs", player.not_outs], ["Runs", player.runs], ["Highest", player.highest],
        ["Batting Avg", player.batting_avg], ["Batting SR", player.batting_sr], ["30s", player.thirties], ["50s", player.fifties],
        ["4s", player.fours], ["6s", player.sixes], ["Ducks", player.ducks], ["Wickets", player.wickets], ["Best", player.bowling_best],
        ["3 Wickets", player.three_wickets], ["5 Wickets", player.five_wickets], ["Economy", player.economy],
        ["Bowling SR", player.bowling_sr], ["Bowling Avg", player.bowling_avg], ["Captaincy Matches", player.captaincy_matches],
        ["Captaincy Win %", player.captaincy_win_percentage], ["Base Price", player.base_price],
    ];
    return (
        <div>
            <Link to="/players" className="mb-3 inline-flex items-center gap-1 text-[12.5px] text-muted-foreground"><ArrowLeft className="h-3.5 w-3.5" /> All players</Link>
            <PageHeader eyebrow="Central player" title={player.full_name} />
            <SectionCard>
                <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {fields.map(([label, value]) => (
                        <div key={label} className="rounded-lg border border-border/60 p-3">
                            <dt className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</dt>
                            <dd className="mt-1 text-[13px] font-medium">{value ?? "—"}</dd>
                        </div>
                    ))}
                </dl>
            </SectionCard>
        </div>
    );
}
