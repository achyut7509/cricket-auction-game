import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Activity, ArrowRight, Coins, Gavel, Plus, Trophy, Users } from "lucide-react";
import { getMyDashboard } from "@/lib/server-fns";
import { PageHeader, StatTile, EmptyState, SectionCard } from "@/components/common/Kit";
import { StatusPill, Credits } from "@/components/common/Badges";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authed/dashboard")({
    head: () => ({ meta: [{ title: "Dashboard — Cricket Auction Arena" }] }),
    component: DashboardPage,
});

function DashboardPage() {
    const load = useServerFn(getMyDashboard);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => {
        let alive = true;
        load()
            .then((res) => { if (alive) setData(res); })
            .catch((e) => { if (alive) setError(e.message || "Could not load your dashboard."); });
        return () => { alive = false; };
    }, [load]);

    if (error) {
        return <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-5 text-sm text-destructive">{error}</div>;
    }

    const stats = data?.stats;
    const rooms = data?.rooms || [];

    return (
        <div>
            <PageHeader
                eyebrow="Your arena"
                title="Dashboard"
                description="Every room you host or bid in, with the squads and match record that came out of it."
                actions={
                    <>
                        <Button asChild variant="outline" size="sm"><Link to="/join">Join with code</Link></Button>
                        <Button asChild size="sm" className="gap-1.5"><Link to="/create-auction"><Plus className="h-3.5 w-3.5" /> Create auction</Link></Button>
                    </>
                }
            />

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                {stats ? (
                    <>
                        <StatTile label="Auctions" value={stats.auctions} icon={Gavel} />
                        <StatTile label="Active rooms" value={stats.active} icon={Activity} accent />
                        <StatTile label="Matches" value={stats.matches} icon={Trophy} />
                        <StatTile label="Won / lost" value={`${stats.wins} / ${stats.losses}`} icon={Trophy} />
                        <StatTile label="Purse spent" value={<Credits value={stats.purseSpent} />} icon={Coins} />
                    </>
                ) : (
                    Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-[86px] rounded-xl" />)
                )}
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
                <SectionCard title="Your auctions" subtitle="Hosted rooms and rooms you have joined" bodyClassName="p-0">
                    {!data ? (
                        <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-lg" />)}</div>
                    ) : rooms.length === 0 ? (
                        <div className="p-4">
                            <EmptyState
                                icon={Gavel}
                                title="No auctions yet"
                                description="Create a room, share the code, and the bidding starts whenever you are ready."
                                action={<Button asChild size="sm"><Link to="/create-auction">Create your first auction</Link></Button>}
                            />
                        </div>
                    ) : (
                        <ul className="divide-y divide-border/60">
                            {rooms.map((room) => (
                                <li key={room.id}>
                                    <Link to="/room/$code" params={{ code: room.room_code }} className="flex flex-wrap items-center gap-3 px-4 py-3 transition hover:bg-secondary/40">
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2">
                                                <p className="truncate font-heading text-sm font-semibold">{room.name}</p>
                                                <StatusPill status={room.status} />
                                            </div>
                                            <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                                {room.description || "Host-managed player pool"} · {room.auction_type === "sealed" ? "Sealed" : "Open"} bids · code {room.room_code}
                                            </p>
                                        </div>
                                        <div className="text-right">
                                            <p className="num text-[13px] font-medium">
                                                {room.me ? `${room.me.players_count || 0}/${room.squad_size}` : "Host"}
                                            </p>
                                            <p className="text-[10.5px] text-muted-foreground">
                                                {room.me ? `${room.me.purse_remaining} cr left` : `${room.participant_count || 0} teams`}
                                            </p>
                                        </div>
                                        <ArrowRight className="h-4 w-4 text-muted-foreground" />
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </SectionCard>

                <div className="space-y-4">
                    <SectionCard title="Squad book">
                        <dl className="space-y-2.5 text-[13px]">
                            <Row label="Players bought" value={stats?.squadsBuilt ?? "—"} />
                            <Row label="Highest purchase" value={stats ? <Credits value={stats.highestPurchase} /> : "—"} />
                            <Row label="Best team" value={stats?.bestTeam ?? "—"} />
                            <Row label="Most valuable buy" value={stats?.mostValuable ? `${stats.mostValuable.name}` : "—"} />
                        </dl>
                    </SectionCard>

                    <SectionCard title="Recent activity" bodyClassName="p-0">
                        {!data ? (
                            <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-9 rounded" />)}</div>
                        ) : (data.events || []).length === 0 ? (
                            <p className="px-4 py-6 text-center text-[12.5px] text-muted-foreground">Nothing has happened yet.</p>
                        ) : (
                            <ul className="divide-y divide-border/50">
                                {data.events.map((e) => (
                                    <li key={e.id} className="px-4 py-2.5">
                                        <p className="text-[12.5px] leading-snug">{e.message}</p>
                                        <p className="mt-0.5 text-[10.5px] uppercase tracking-wide text-muted-foreground">
                                            {new Date(e.created_date).toLocaleString("en-US", { timeZone: "Asia/Calcutta", dateStyle: "medium", timeStyle: "short" })}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </SectionCard>
                </div>
            </div>
        </div>
    );
}

function Row({ label, value }) {
    return (
        <div className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="truncate text-right font-medium">{value}</dd>
        </div>
    );
}