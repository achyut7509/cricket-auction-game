import { createFileRoute, Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
    Activity, AlertTriangle, ArrowRight, Coins, Gavel, Loader2, Pause, Play, Square, Timer, Trophy, Users,
} from "lucide-react";
import {
    finalizeAuction, joinRoom, leaveRoom, nominatePlayer, pauseAuction, placeBid, resumeAuction, setBidderHold, settleLot, skipOrUnsoldPlayer, startAuction, submitSealedBid,
} from "@/lib/server-fns";
import { useCountdown, useRoomState } from "@/hooks/useRoomState";
import { PageHeader, SectionCard } from "@/components/common/Kit";
import { StatusPill } from "@/components/common/Badges";
import { PlayerLotCard } from "@/components/auction/PlayerLotCard";
import { BidConsole } from "@/components/auction/BidConsole";
import { TeamBoard } from "@/components/auction/TeamBoard";
import { QueuePanel } from "@/components/auction/QueuePanel";
import { EventLog, BidFeed } from "@/components/auction/EventLog";
import { LobbyPanel } from "@/components/auction/LobbyPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

function formatIndianCurrency(value) {
    const amount = Number.isSafeInteger(Number(value)) ? Number(value) : 0;
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
}

export const Route = createFileRoute("/_authed/room/$code")({
    head: () => ({ meta: [{ title: "Auction room — Cricket Auction Arena" }] }),
    component: RoomPage,
});

function RoomPage() {
    const { code } = Route.useParams();
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const { state, error, loading, refresh, serverOffset } = useRoomState(code);
    const [busy, setBusy] = useState("");

    useEffect(() => {
        if (!error || (!error.toLowerCase().includes("deleted") && !error.toLowerCase().includes("removed"))) return;
        toast.error(error);
        const timer = setTimeout(() => navigate({ to: "/dashboard", replace: true }), 2500);
        return () => clearTimeout(timer);
    }, [error, navigate]);

    const start = useServerFn(startAuction);
    const nominate = useServerFn(nominatePlayer);
    const bid = useServerFn(placeBid);
    const sealed = useServerFn(submitSealedBid);
    const pause = useServerFn(pauseAuction);
    const resume = useServerFn(resumeAuction);
    const finalize = useServerFn(finalizeAuction);
    const settle = useServerFn(settleLot);
    const hold = useServerFn(setBidderHold);
    const skipOrUnsold = useServerFn(skipOrUnsoldPlayer);
    const leave = useServerFn(leaveRoom);

    if (loading) {
        return <div className="space-y-3"><Skeleton className="h-14 rounded-xl" /><div className="grid gap-3 lg:grid-cols-3"><Skeleton className="h-80 rounded-xl" /><Skeleton className="h-80 rounded-xl lg:col-span-2" /></div></div>;
    }
    if (error && !state) {
        return <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-5 text-sm text-destructive">{error}</div>;
    }
    if (!state?.room) return null;
    if (pathname !== `/room/${code}`) return <Outlet />;

    const { room, participants, me, isHost, lot, queue, mySquad, events, poolStats, mySealedBid, nextMinBid, maxBid } = state;
    const isMember = state.isMember;

    const run = async (key, fn, success) => {
        setBusy(key);
        try {
            const res = await fn();
            if (res && res.ok === false) toast.error(res.error || "That did not work.");
            else if (success) toast.success(success);
            await refresh();
            return res;
        } catch (e) {
            toast.error(e.message || "Request failed.");
        } finally {
            setBusy("");
        }
    };

    return (
        <div>
            <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border/70 bg-card/50 px-4 py-3">
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="font-display text-lg font-semibold tracking-tight">{room.name}</h1>
                        <StatusPill status={room.status} />
                    </div>
                    <p className="mt-0.5 text-[11.5px] uppercase tracking-wider text-muted-foreground">
                        Generic cricket auction · {room.auction_type} bidding
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-[11.5px] text-muted-foreground">
                    <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {(room.bidder_count || participants.filter((p) => p.participant_role !== "spectator" && !p.is_spectator).length)}/{room.max_bidders} bidders · {(room.spectator_count || participants.filter((p) => p.participant_role === "spectator" || p.is_spectator).length)} spectators</span>
                    <span className="flex items-center gap-1"><Coins className="h-3.5 w-3.5" /> {room.purse_limit} credits</span>
                    <span className="flex items-center gap-1 font-mono tracking-widest">{room.room_code}</span>
                </div>
            </div>

            {!isMember ? (
                <JoinCard code={code} room={room} onJoined={refresh} />
            ) : ["WAITING", "READY"].includes(room.status) ? (
                <LobbyPanel
                    room={room}
                    participants={participants}
                    me={me}
                    isHost={isHost}
                    busy={busy === "start"}
                    onStart={() => run("start", () => start({ data: { roomCode: code } }), "Auction started")}
                    onLeave={() => run("leave", () => leave({ data: { roomCode: code } }), "Left the room")}
                />
            ) : ["AUCTION_LIVE", "AUCTION_PAUSED"].includes(room.status) ? (
                <AuctionView
                    room={room} participants={participants} me={me} isHost={isHost} lot={lot} queue={queue} mySquad={mySquad}
                    events={events} poolStats={poolStats} mySealedBid={mySealedBid} nextMinBid={nextMinBid} maxBid={maxBid}
                    serverOffset={serverOffset}
                    busy={busy} code={code}
                    onNominate={(key) => run("nominate", () => nominate({ data: { roomCode: code, playerKey: key } }))}
                    onBid={(amount, key, allIn = false, customBid = false) => run("bid", () => bid({ data: { roomCode: code, amount, idempotencyKey: key, allIn, customBid } }), `Bid ${amount} accepted`)}
                    onSealedBid={(amount) => run("sealed", () => sealed({ data: { roomCode: code, amount } }), "Sealed bid locked in")}
                    onPause={() => run("pause", () => pause({ data: { roomCode: code } }), "Auction paused")}
                    onResume={() => run("resume", () => resume({ data: { roomCode: code } }), "Auction resumed")}
                    onSettle={() => run("settle", () => settle({ data: { roomCode: code } }))}
                    onSkip={(markUnsold) => run("skip", () => skipOrUnsold({ data: { roomCode: code, markUnsold } }), markUnsold ? "Player marked unsold" : "Player skipped")}
                    onFinalize={() => run("finalize", () => finalize({ data: { roomCode: code } }), "Auction locked")}
                    onHold={(participantId, held) => run("hold", () => hold({ data: { roomCode: code, participantId, held, reason: held ? "Bidding held by Host" : "" } }), held ? "Bidder held" : "Bidder released")}
                />
            ) : (
                <CompletedView room={room} participants={participants} isHost={isHost} poolStats={poolStats} code={code} />
            )}
        </div>
    );
}

function AuctionView({
    room, participants, me, isHost, lot, queue, mySquad, events, poolStats, mySealedBid, nextMinBid, maxBid, busy, code,
    serverOffset, onNominate, onBid, onSealedBid, onPause, onResume, onSettle, onSkip, onFinalize, onHold,
}) {
    const remaining = useCountdown((room.lot_ends_at || 0) - (serverOffset || 0));
    const isLive = room.status === "AUCTION_LIVE";
    const openLot = ["live", "sealed"].includes(room.current_lot_status);
    const myTeam = me?.team_name || "Spectator";

    return (
        <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-[230px_1fr_280px]">
                <div className="order-2 space-y-3 lg:order-1">
                    <SectionCard title="Pool" bodyClassName="p-0">
                        <div className="grid grid-cols-3 divide-x divide-border/50 text-center">
                            <div className="py-2"><p className="num text-[15px] font-semibold">{poolStats?.available ?? 0}</p><p className="text-[9.5px] uppercase tracking-wider text-muted-foreground">Left</p></div>
                            <div className="py-2"><p className="num text-[15px] font-semibold text-primary">{poolStats?.sold ?? 0}</p><p className="text-[9.5px] uppercase tracking-wider text-muted-foreground">Sold</p></div>
                            <div className="py-2"><p className="num text-[15px] font-semibold text-destructive">{poolStats?.unsold ?? 0}</p><p className="text-[9.5px] uppercase tracking-wider text-muted-foreground">Unsold</p></div>
                        </div>
                    </SectionCard>
                    <div className="overflow-hidden rounded-xl border border-border/70 bg-card/50">
                        <QueuePanel queue={queue} isHost={isHost} busy={!!busy} onNominate={onNominate} currentKey={room.current_lot_key} />
                    </div>
                </div>

                <div className="order-1 space-y-3 lg:order-2">
                    {room.current_lot_status === "settled" && room.last_sold_name ? (
                        <div className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-[12.5px] ${room.last_sold_price ? "border-primary/40 bg-primary/10 text-primary" : "border-destructive/40 bg-destructive/10 text-destructive"}`}>
                            <Gavel className="h-4 w-4" />
                            {room.last_sold_price
                                ? `${room.last_sold_name} sold to ${room.last_sold_to} for ${room.last_sold_price}`
                                : `${room.last_sold_name} went unsold`}
                        </div>
                    ) : null}

                    <PlayerLotCard player={openLot || room.current_lot_status === "settled" ? lot : null}>
                        {openLot ? (
                            <BidConsole
                                room={room} me={me} maxBid={maxBid} nextMin={nextMinBid} remaining={remaining}
                                onBid={onBid} onSealedBid={onSealedBid} mySealedBid={mySealedBid}
                                busy={!!busy} isLive={isLive}
                            />
                        ) : null}
                    </PlayerLotCard>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <MiniStat label="Base" value={formatIndianCurrency(room.current_lot_base || lot?.base_price)} />
                        <MiniStat label="High bid" value={formatIndianCurrency(room.current_high_bid)} accent />
                        <MiniStat label="Bidder" value={room.current_high_bidder_name || "—"} />
                        <MiniStat label={room.auction_type === "sealed" ? "Sealed in" : "Bids"} value={room.auction_type === "sealed" ? room.sealed_bid_count || 0 : room.bid_count || 0} />
                    </div>
                    {me && me.participant_role !== "spectator" && !me.is_spectator ? (
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                            <MiniStat label="Starting purse" value={formatIndianCurrency(me.purse_total || room.purse_limit)} />
                            <MiniStat label="Spent" value={formatIndianCurrency(me.purse_spent || 0)} />
                            <MiniStat label="Remaining" value={formatIndianCurrency(me.purse_remaining || 0)} accent />
                            <MiniStat label="Maximum bid" value={formatIndianCurrency(maxBid || 0)} />
                            <MiniStat label="Slots left" value={Math.max(0, room.squad_size - (me.players_count || 0))} />
                        </div>
                    ) : null}

                    {isHost ? (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card/50 px-3 py-2">
                            <span className="text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">Host</span>
                            <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={() => onNominate("")}>
                                <Gavel className="h-3.5 w-3.5" /> Nominate next
                            </Button>
                            {isLive ? (
                                <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={onPause}>
                                    <Pause className="h-3.5 w-3.5" /> Pause
                                </Button>
                            ) : (
                                <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={onResume}>
                                    <Play className="h-3.5 w-3.5" /> Resume
                                </Button>
                            )}
                            {openLot && remaining <= 0 ? (
                                <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={onSettle}>
                                    <Timer className="h-3.5 w-3.5" /> Close lot
                                </Button>
                            ) : null}
                            {openLot ? (
                                <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={() => {
                                    if (confirm("Mark this player unsold and advance?")) onSkip(true);
                                }}>
                                    <Square className="h-3.5 w-3.5" /> Mark unsold
                                </Button>
                            ) : null}
                            <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={onFinalize}>
                                <Square className="h-3.5 w-3.5" /> Finalise auction
                            </Button>
                            <Button asChild size="sm" variant="ghost" className="ml-auto gap-1 text-[11.5px]">
                                <Link to="/room/$code/results" params={{ code }}>Results <ArrowRight className="h-3 w-3" /></Link>
                            </Button>
                        </div>
                    ) : (
                        <div className="flex items-center justify-between rounded-xl border border-border/70 bg-card/50 px-3 py-2 text-[11.5px] text-muted-foreground">
                            <span>Your team: <span className="text-foreground">{myTeam}</span></span>
                            <Link to="/room/$code/results" params={{ code }} className="flex items-center gap-1 text-primary">Results <ArrowRight className="h-3 w-3" /></Link>
                        </div>
                    )}
                </div>

                <div className="order-3 space-y-3">
                    <SectionCard title="Teams" bodyClassName="p-2">
                        <TeamBoard participants={participants} room={room} meId={me?.id} isHost={isHost} onHold={onHold} />
                    </SectionCard>
                    <SectionCard title={room.auction_type === "sealed" ? "Reveal" : "Bid feed"} bodyClassName="p-2">
                        <BidFeed room={room} />
                    </SectionCard>
                </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
                <SectionCard title="Auction log" bodyClassName="p-2">
                    <EventLog events={events} />
                </SectionCard>
                <SectionCard title="My squad" subtitle={`${mySquad?.length || 0} of ${room.squad_size} bought`} bodyClassName="p-0">
                    {(mySquad || []).length === 0 ? (
                        <p className="px-4 py-8 text-center text-[12.5px] text-muted-foreground">No players yet.</p>
                    ) : (
                        <ul className="divide-y divide-border/50">
                            {mySquad.map((s) => (
                                <li key={s.id} className="flex items-center justify-between px-4 py-2 text-[12.5px]">
                                    <span className="truncate">{s.player_name}</span>
                                    <span className="num text-muted-foreground">{s.purchase_price}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </SectionCard>
            </div>
        </div>
    );
}

function MiniStat({ label, value, accent }) {
    return (
        <div className="rounded-lg border border-border/70 bg-card/60 px-2.5 py-2">
            <p className="text-[9px] uppercase tracking-wider text-muted-foreground">{label}</p>
            <p className={`num truncate text-[13px] font-semibold ${accent ? "text-accent" : ""}`}>{value}</p>
        </div>
    );
}

function CompletedView({ room, participants, isHost, poolStats, code }) {
    return (
        <div className="space-y-4">
            <div className="rounded-xl border border-border/70 bg-gradient-to-br from-secondary/50 to-card p-6">
                <div className="flex items-center gap-2 text-primary"><Trophy className="h-5 w-5" /><p className="text-[11px] uppercase tracking-[0.16em]">Auction locked</p></div>
                <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight">{participants.length} squads · {poolStats?.sold || 0} players sold</h2>
                <p className="mt-1.5 text-[13px] text-muted-foreground">
                    {poolStats?.unsold || 0} players went unsold and stay in the reserve pool.
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                    <Button asChild className="gap-1.5"><Link to="/room/$code/results" params={{ code }}>Auction results <ArrowRight className="h-4 w-4" /></Link></Button>
                    <Button asChild variant="outline" className="gap-1.5"><Link to="/room/$code/match" params={{ code }}><Activity className="h-4 w-4" /> Match simulation</Link></Button>
                    <Button asChild variant="outline" className="gap-1.5"><Link to="/room/$code/points" params={{ code }}><Trophy className="h-4 w-4" /> Points table</Link></Button>
                </div>
            </div>
            <SectionCard title="Teams" bodyClassName="p-2">
                <TeamBoard participants={participants} room={room} meId={null} />
            </SectionCard>
        </div>
    );
}

function JoinCard({ code, room, onJoined }) {
    const join = useServerFn(joinRoom);
    const [teamName, setTeamName] = useState("");
    const [role, setRole] = useState("bidder");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const navigate = useNavigate();
    const full = (room.bidder_count || room.participant_count || 0) >= room.max_bidders;
    const started = !["WAITING", "READY"].includes(room.status);

    const submit = async () => {
        setError("");
        if (role === "bidder" && teamName.trim().length < 2) { setError("Enter a team name."); return; }
        setBusy(true);
        try {
            const res = await join({ data: { roomCode: code, teamName: role === "bidder" ? teamName.trim() : "Spectator", role } });
            if (!res.ok) { setError(res.error || "Could not join."); return; }
            await onJoined();
            navigate({ to: "/room/$code", params: { code: res.roomCode } });
        } catch (e) {
            setError(e.message || "Could not join.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="mx-auto max-w-md">
            <SectionCard title="Join this room">
                <div className="space-y-3">
                    {started || full ? (
                        <div className="flex gap-2 rounded-lg border border-accent/40 bg-accent/10 p-3 text-[12.5px] text-accent">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            {full ? "This room is full for bidders." : "This auction has already started."} Spectators can still join.
                        </div>
                    ) : null}
                    <div className="grid grid-cols-2 gap-2">
                        {["bidder", "spectator"].map((option) => (
                            <button key={option} type="button" onClick={() => setRole(option)} className={`rounded-lg border px-3 py-2 text-[12.5px] font-medium capitalize ${role === option ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>{option}</button>
                        ))}
                    </div>
                    {role === "bidder" ? <Input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Your team name" /> : null}
                    {error ? <p className="text-[12px] text-destructive">{error}</p> : null}
                    <Button className="w-full" disabled={busy || (role === "bidder" && (started || full))} onClick={submit}>
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Join room"}
                    </Button>
                </div>
            </SectionCard>
        </div>
    );
}