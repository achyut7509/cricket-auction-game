import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, FastForward, Pause, Play, RotateCcw } from "lucide-react";
import { getMatch } from "@/lib/server-fns";
import { summarize, runRate } from "@/lib/scorecard";
import { SectionCard } from "@/components/common/Kit";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/room/$code/match/$matchId")({
    head: () => ({ meta: [{ title: "Live scorecard — Cricket Auction Arena" }] }),
    component: MatchDetailPage,
});

const SPEEDS = [
    { key: "normal", label: "Normal", ms: 1100 },
    { key: "fast", label: "Fast", ms: 260 },
    { key: "instant", label: "Instant", ms: 0 },
];

function MatchDetailPage() {
    const { code, matchId } = Route.useParams();
    const load = useServerFn(getMatch);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [index, setIndex] = useState(0);
    const [playing, setPlaying] = useState(true);
    const [speed, setSpeed] = useState("normal");

    useEffect(() => {
        let alive = true;
        load({ data: { matchId } })
            .then((res) => { if (!alive) return; if (res.ok) setData(res); else setError(res.error); })
            .catch((e) => { if (alive) setError(e.message || "Could not load the match."); });
        return () => { alive = false; };
    }, [load, matchId]);

    const deliveries = data?.deliveries || [];
    const total = deliveries.length;
    const ms = SPEEDS.find((s) => s.key === speed)?.ms ?? 1100;

    useEffect(() => {
        if (!playing || !total) return;
        if (speed === "instant") { setIndex(total); setPlaying(false); return; }
        const id = setInterval(() => {
            setIndex((i) => {
                if (i >= total) { setPlaying(false); return i; }
                return i + 1;
            });
        }, ms);
        return () => clearInterval(id);
    }, [playing, speed, ms, total]);

    const view = useMemo(() => summarize(deliveries, index || 1), [deliveries, index]);
    const currentInnings = view.innings[view.innings.length - 1];
    const done = index >= total;

    if (error) return <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-5 text-sm text-destructive">{error}</div>;
    if (!data) return <div className="space-y-3"><Skeleton className="h-24 rounded-xl" /><Skeleton className="h-72 rounded-xl" /></div>;

    const { match } = data;
    const atCrease = (currentInnings?.batters || []).filter((b) => !b.out).slice(-2);
    const bowlerName = view.last?.bowler_name || "";
    const bowlerFigures = (currentInnings?.bowlers || []).find((b) => b.name === bowlerName);
    const recentOvers = (currentInnings?.overs || []).slice(-2).reverse();

    return (
        <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <Link to="/room/$code/match" params={{ code }} className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground hover:text-foreground">
                    <ArrowLeft className="h-3.5 w-3.5" /> Match centre
                </Link>
                <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="outline" className="gap-1" onClick={() => { setIndex(0); setPlaying(true); }}>
                        <RotateCcw className="h-3.5 w-3.5" /> Replay
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1" onClick={() => setPlaying((p) => !p)}>
                        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {playing ? "Pause" : "Play"}
                    </Button>
                    {SPEEDS.map((s) => (
                        <button
                            key={s.key}
                            onClick={() => setSpeed(s.key)}
                            className={cn("rounded-md border px-2 py-1 text-[11.5px] transition", speed === s.key ? "border-primary/50 bg-primary/12 text-primary" : "border-border text-muted-foreground")}
                        >
                            {s.key === "instant" ? <FastForward className="h-3 w-3" /> : s.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-border/80 bg-gradient-to-b from-secondary/40 to-card">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5">
                    <p className="text-[10.5px] uppercase tracking-[0.16em] text-muted-foreground">Match {match.match_number} · {match.format} · {match.overs_limit} overs</p>
                    <p className="text-[11.5px] text-muted-foreground">{Math.min(index, total)} / {total} deliveries</p>
                </div>

                <div className="grid gap-4 p-4 sm:grid-cols-2">
                    {[1, 2].map((n) => {
                        const inn = view.innings.find((i) => i.number === n);
                        const isCurrent = currentInnings?.number === n && !done;
                        return (
                            <div key={n} className={cn("rounded-lg border px-3 py-2.5", isCurrent ? "border-primary/50 bg-primary/[0.06]" : "border-border/60 bg-background/30")}>
                                <p className="truncate text-[11.5px] text-muted-foreground">{inn?.team || (n === 1 ? match.batting_first_id === match.team_a_id ? match.team_a_name : match.team_b_name : "")}</p>
                                <p className="num mt-0.5 font-display text-2xl font-semibold">
                                    {inn?.runs ?? 0}/{inn?.wickets ?? 0}
                                    <span className="ml-1.5 text-[12px] font-normal text-muted-foreground">({inn?.oversText || "0.0"})</span>
                                </p>
                                <p className="text-[11px] text-muted-foreground">CRR {runRate(inn?.runs || 0, inn?.balls || 0)}</p>
                            </div>
                        );
                    })}
                </div>

                {match.target && !done ? (
                    <p className="border-t border-border/60 px-4 py-2 text-[12px] text-accent">
                        {view.innings[1]?.team || match.team_b_name} need {Math.max(0, match.target - (view.innings[1]?.runs || 0))} from {Math.max(0, match.overs_limit * 6 - (view.innings[1]?.balls || 0))} balls
                    </p>
                ) : null}

                <div className="grid gap-3 border-t border-border/60 p-4 sm:grid-cols-2">
                    <div className="rounded-lg border border-border/60 bg-background/40 p-3">
                        <p className="text-[9.5px] uppercase tracking-wider text-muted-foreground">At the crease</p>
                        {atCrease.length === 0 ? <p className="mt-1 text-[12px] text-muted-foreground">—</p> : atCrease.map((b) => (
                            <p key={b.key} className="mt-1 flex items-center justify-between text-[12.5px]">
                                <span className="truncate">{b.name}</span>
                                <span className="num text-muted-foreground">{b.runs} ({b.balls})</span>
                            </p>
                        ))}
                    </div>
                    <div className="rounded-lg border border-border/60 bg-background/40 p-3">
                        <p className="text-[9.5px] uppercase tracking-wider text-muted-foreground">Bowling</p>
                        <p className="mt-1 flex items-center justify-between text-[12.5px]">
                            <span className="truncate">{bowlerName || "—"}</span>
                            <span className="num text-muted-foreground">
                                {bowlerFigures ? `${bowlerFigures.wickets}/${bowlerFigures.runs}` : ""}
                            </span>
                        </p>
                    </div>
                </div>

                <div className="border-t border-border/60 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[9.5px] uppercase tracking-wider text-muted-foreground">Recent</span>
                        {recentOvers.length === 0 ? <span className="text-[12px] text-muted-foreground">—</span> : recentOvers.map((o) => (
                            <span key={o.over} className="flex items-center gap-1 rounded-md border border-border/60 bg-background/40 px-1.5 py-0.5 text-[11px]">
                                <span className="text-muted-foreground">{o.over}</span>
                                {o.balls.map((b, i) => (
                                    <span key={i} className={cn("num grid h-4 w-4 place-items-center rounded text-[9.5px]", b.wicket ? "bg-destructive/80 text-white" : b.boundary ? "bg-primary/80 text-black" : "bg-secondary text-foreground/80")}>
                                        {b.label}
                                    </span>
                                ))}
                            </span>
                        ))}
                    </div>
                    <p className="mt-3 min-h-[18px] text-[13px] text-foreground/90">
                        {view.last ? `${view.last.over_number}.${view.last.ball_in_over} — ${view.last.commentary}` : "Waiting for the first ball…"}
                    </p>
                </div>

                {done ? (
                    <div className="border-t border-primary/40 bg-primary/10 px-4 py-3">
                        <p className="font-heading text-sm font-semibold text-primary">{match.result_text}</p>
                        <p className="mt-0.5 text-[11.5px] text-muted-foreground">Player of the match: {match.player_of_match_name}</p>
                    </div>
                ) : null}
            </div>

            <div className="mt-4 grid gap-3 lg:grid-cols-2">
                {view.innings.map((inn) => (
                    <SectionCard key={inn.number} title={`Innings ${inn.number} — ${inn.team}`} subtitle={`${inn.runs}/${inn.wickets} in ${inn.oversText} overs`} bodyClassName="p-0">
                        <table className="w-full text-[12px]">
                            <thead>
                                <tr className="border-b border-border/60 text-left text-[9.5px] uppercase tracking-wider text-muted-foreground">
                                    <th className="px-3 py-1.5">Batter</th><th className="px-1 py-1.5 text-right">R</th>
                                    <th className="px-1 py-1.5 text-right">B</th><th className="px-1 py-1.5 text-right">4s</th>
                                    <th className="px-3 py-1.5 text-right">6s</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/40">
                                {inn.batters.map((b) => (
                                    <tr key={b.key}>
                                        <td className="px-3 py-1.5">
                                            <span className="truncate">{b.name}</span>
                                            <span className="ml-1 text-[9.5px] text-muted-foreground">{b.out ? b.how : "not out"}</span>
                                        </td>
                                        <td className="px-1 py-1.5 text-right num font-medium">{b.runs}</td>
                                        <td className="px-1 py-1.5 text-right num text-muted-foreground">{b.balls}</td>
                                        <td className="px-1 py-1.5 text-right num text-muted-foreground">{b.fours}</td>
                                        <td className="px-3 py-1.5 text-right num text-muted-foreground">{b.sixes}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <div className="border-t border-border/60">
                            <table className="w-full text-[12px]">
                                <thead>
                                    <tr className="text-left text-[9.5px] uppercase tracking-wider text-muted-foreground">
                                        <th className="px-3 py-1.5">Bowler</th><th className="px-1 py-1.5 text-right">O</th>
                                        <th className="px-1 py-1.5 text-right">R</th><th className="px-3 py-1.5 text-right">W</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/40">
                                    {inn.bowlers.map((b) => (
                                        <tr key={b.key}>
                                            <td className="px-3 py-1.5 truncate">{b.name}</td>
                                            <td className="px-1 py-1.5 text-right num text-muted-foreground">{Math.floor(b.balls / 6)}.{b.balls % 6}</td>
                                            <td className="px-1 py-1.5 text-right num text-muted-foreground">{b.runs}</td>
                                            <td className="px-3 py-1.5 text-right num font-medium">{b.wickets}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </SectionCard>
                ))}
            </div>

            {done ? (
                <SectionCard className="mt-4" title="Fantasy points" bodyClassName="p-0">
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[560px] text-[12px]">
                            <thead>
                                <tr className="border-b border-border/60 text-left text-[9.5px] uppercase tracking-wider text-muted-foreground">
                                    <th className="px-3 py-1.5">Player</th><th className="px-2 py-1.5">Team</th>
                                    <th className="px-2 py-1.5 text-right">R</th><th className="px-2 py-1.5 text-right">W</th>
                                    <th className="px-3 py-1.5 text-right">Points</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/40">
                                {(data.performances || []).slice().sort((a, b) => b.fantasy_points - a.fantasy_points).map((p) => (
                                    <tr key={p.id} className={p.is_player_of_match ? "bg-accent/[0.06]" : ""}>
                                        <td className="px-3 py-1.5 truncate">{p.player_name}{p.is_player_of_match ? <span className="ml-1.5 rounded bg-accent/15 px-1 text-[9px] uppercase text-accent">POTM</span> : null}</td>
                                        <td className="px-2 py-1.5 text-muted-foreground">{p.team_name}</td>
                                        <td className="px-2 py-1.5 text-right num">{p.runs}</td>
                                        <td className="px-2 py-1.5 text-right num">{p.wickets}</td>
                                        <td className="px-3 py-1.5 text-right num font-semibold text-primary">{p.fantasy_points}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </SectionCard>
            ) : null}
        </div>
    );
}