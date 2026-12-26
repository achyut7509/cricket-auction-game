import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Trophy } from "lucide-react";
import { getRoomState } from "@/lib/server-fns";
import { PageHeader, SectionCard } from "@/components/common/Kit";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authed/room/$code/points")({
    head: () => ({ meta: [{ title: "Points table — Cricket Auction Arena" }] }),
    component: PointsPage,
});

function PointsPage() {
    const { code } = Route.useParams();
    const load = useServerFn(getRoomState);
    const [state, setState] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => {
        let alive = true;
        load({ data: { roomCode: code } })
            .then((res) => { if (!alive) return; if (res.ok) setState(res); else setError(res.error); })
            .catch((e) => { if (alive) setError(e.message || "Could not load the table."); });
        return () => { alive = false; };
    }, [load, code]);

    if (error) return <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-5 text-sm text-destructive">{error}</div>;
    if (!state) return <div className="space-y-3"><Skeleton className="h-12 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>;

    const rows = (state.pointsTable || []).slice().sort(
        (a, b) => (b.points || 0) - (a.points || 0) || (b.net_run_rate || 0) - (a.net_run_rate || 0),
    );

    return (
        <div>
            <Link to="/room/$code" params={{ code }} className="mb-3 inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-3.5 w-3.5" /> Back to room
            </Link>
            <PageHeader
                eyebrow="Leaderboard"
                title="Points table"
                description="Win 2, tie 1. Ranking is points first, then net run rate."
                actions={<Button asChild size="sm" variant="outline"><Link to="/room/$code/match" params={{ code }}>Match centre</Link></Button>}
            />

            {rows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/80 p-12 text-center">
                    <Trophy className="mx-auto h-6 w-6 text-muted-foreground/60" />
                    <p className="mt-3 text-[13px] text-muted-foreground">No matches have been simulated yet.</p>
                </div>
            ) : (
                <SectionCard bodyClassName="p-0">
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[720px] text-[12.5px]">
                            <thead>
                                <tr className="border-b border-border/60 text-left text-[10px] uppercase tracking-wider text-muted-foreground">
                                    <th className="px-4 py-2">#</th><th className="px-2 py-2">Team</th>
                                    <th className="px-2 py-2 text-right">P</th><th className="px-2 py-2 text-right">W</th>
                                    <th className="px-2 py-2 text-right">L</th><th className="px-2 py-2 text-right">T</th>
                                    <th className="px-2 py-2 text-right">NR</th><th className="px-2 py-2 text-right">Pts</th>
                                    <th className="px-2 py-2 text-right">For</th><th className="px-2 py-2 text-right">Against</th>
                                    <th className="px-4 py-2 text-right">NRR</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/50">
                                {rows.map((r, i) => (
                                    <tr key={r.id} className={i === 0 ? "bg-primary/[0.06]" : ""}>
                                        <td className="px-4 py-2 num text-muted-foreground">{i + 1}</td>
                                        <td className="px-2 py-2 font-medium">{r.team_name}</td>
                                        <td className="px-2 py-2 text-right num">{r.played || 0}</td>
                                        <td className="px-2 py-2 text-right num">{r.wins || 0}</td>
                                        <td className="px-2 py-2 text-right num">{r.losses || 0}</td>
                                        <td className="px-2 py-2 text-right num">{r.ties || 0}</td>
                                        <td className="px-2 py-2 text-right num">{r.no_results || 0}</td>
                                        <td className="px-2 py-2 text-right num font-semibold text-primary">{r.points || 0}</td>
                                        <td className="px-2 py-2 text-right num text-muted-foreground">{r.runs_for || 0}</td>
                                        <td className="px-2 py-2 text-right num text-muted-foreground">{r.runs_against || 0}</td>
                                        <td className="px-4 py-2 text-right num">{(r.net_run_rate || 0).toFixed(3)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </SectionCard>
            )}
        </div>
    );
}   