import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Activity, ArrowLeft, Loader2, Play, Trophy } from "lucide-react";
import { getRoomState, simulateRoomMatch } from "@/lib/server-fns";
import { PageHeader, SectionCard, EmptyState } from "@/components/common/Kit";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authed/room/$code/match")({
    head: () => ({ meta: [{ title: "Match simulation — Cricket Auction Arena" }] }),
    component: MatchHubPage,
});

function MatchHubPage() {
    const { code } = Route.useParams();
    const load = useServerFn(getRoomState);
    const simulate = useServerFn(simulateRoomMatch);
    const [state, setState] = useState(null);
    const [teamA, setTeamA] = useState("");
    const [teamB, setTeamB] = useState("");
    const [format, setFormat] = useState("T20");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const refresh = () => load({ data: { roomCode: code } }).then((res) => { if (res.ok) setState(res); });

    useEffect(() => {
        refresh().catch((e) => setError(e.message || "Could not load the room."));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [code]);

    const run = async () => {
        setError("");
        if (!teamA || !teamB) { setError("Pick both teams."); return; }
        setBusy(true);
        try {
            const res = await simulate({ data: { roomCode: code, teamAId: teamA, teamBId: teamB, format } });
            if (!res.ok) { setError(res.error); return; }
            toast.success(res.resultText);
            await refresh();
        } catch (e) {
            setError(e.message || "Simulation failed.");
        } finally {
            setBusy(false);
        }
    };

    if (!state) return <div className="space-y-3"><Skeleton className="h-12 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>;
    const { room, participants, matches, isHost } = state;
    const ready = ["AUCTION_COMPLETED", "MATCH_SIMULATION", "COMPLETED"].includes(room.status);
    const fullTeams = participants.filter((p) => (p.players_count || 0) === room.squad_size);

    return (
        <div>
            <Link to="/room/$code" params={{ code }} className="mb-3 inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-3.5 w-3.5" /> Back to room
            </Link>
            <PageHeader
                eyebrow="Simulation"
                title="Match centre"
                description="Every delivery is simulated on the server from the player statistics imported and maintained by the Host."
                actions={<Button asChild size="sm" variant="outline"><Link to="/room/$code/points" params={{ code }}><Trophy className="h-3.5 w-3.5" /> Points table</Link></Button>}
            />

            {!ready ? (
                <EmptyState icon={Activity} title="Finish the auction first" description="Matches can be simulated once every squad is complete and the auction is locked." action={<Button asChild size="sm"><Link to="/room/$code" params={{ code }}>Back to auction</Link></Button>} />
            ) : (
                <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
                    {isHost ? (
                        <SectionCard title="Simulate a match">
                            <div className="space-y-3">
                                <div className="grid gap-2 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Team A</p>
                                        <Select value={teamA} onValueChange={setTeamA}>
                                            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                                            <SelectContent>{fullTeams.map((p) => <SelectItem key={p.id} value={p.id}>{p.team_name}</SelectItem>)}</SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Team B</p>
                                        <Select value={teamB} onValueChange={setTeamB}>
                                            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                                            <SelectContent>{fullTeams.filter((p) => p.id !== teamA).map((p) => <SelectItem key={p.id} value={p.id}>{p.team_name}</SelectItem>)}</SelectContent>
                                        </Select>
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Format</p>
                                    <Select value={format} onValueChange={setFormat}>
                                        <SelectTrigger><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="T10">T10 — 10 overs</SelectItem>
                                            <SelectItem value="T20">T20 — 20 overs</SelectItem>
                                            <SelectItem value="ODI">ODI — 50 overs</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                {error ? <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">{error}</p> : null}
                                <Button className="w-full gap-1.5" disabled={busy} onClick={run}>
                                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                                    {busy ? "Simulating…" : "Start match simulation"}
                                </Button>
                                {fullTeams.length < 2 ? (
                                    <p className="text-[11.5px] text-accent">At least two complete squads are needed.</p>
                                ) : null}
                            </div>
                        </SectionCard>
                    ) : (
                        <SectionCard title="Waiting on the host">
                            <p className="py-6 text-center text-[12.5px] text-muted-foreground">Only the host can start a simulation.</p>
                        </SectionCard>
                    )}

                    <SectionCard title="Match history" subtitle={`${matches.length} simulated`} bodyClassName="p-0">
                        {matches.length === 0 ? (
                            <p className="px-4 py-10 text-center text-[12.5px] text-muted-foreground">No matches yet.</p>
                        ) : (
                            <ul className="divide-y divide-border/50">
                                {matches.map((m) => (
                                    <li key={m.id}>
                                        <Link to="/room/$code/match/$matchId" params={{ code, matchId: m.id }} className="block px-4 py-3 transition hover:bg-secondary/40">
                                            <div className="flex items-center justify-between gap-2">
                                                <p className="text-[12.5px] font-medium">Match {m.match_number} · {m.format}</p>
                                                <span className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{m.team_a_name} v {m.team_b_name}</span>
                                            </div>
                                            <p className="mt-1 text-[12px] text-primary">{m.result_text}</p>
                                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                                                {m.innings1_runs}/{m.innings1_wickets} vs {m.innings2_runs}/{m.innings2_wickets} · POTM {m.player_of_match_name || "—"}
                                            </p>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </SectionCard>
                </div>
            )}
        </div>
    );
}