import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Gavel, Globe2, Lock, Plus, Trash2, Trophy } from "lucide-react";
import { browseRooms, deleteAuction } from "@/lib/server-fns";
import { PageHeader, SectionCard, EmptyState } from "@/components/common/Kit";
import { StatusPill } from "@/components/common/Badges";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/AuthContext";
import { toast } from "sonner";

export const Route = createFileRoute("/_authed/rooms")({
    head: () => ({ meta: [{ title: "Auctions — Cricket Auction Arena" }] }),
    component: RoomsPage,
});

const TABS = [
    { key: "mine", label: "My auctions", icon: Gavel },
    { key: "public", label: "Public rooms", icon: Globe2 },
    { key: "completed", label: "Completed", icon: Trophy },
];

function RoomsPage() {
    const load = useServerFn(browseRooms);
    const remove = useServerFn(deleteAuction);
    const { user } = useAuth();
    const [tab, setTab] = useState("mine");
    const [rooms, setRooms] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => {
        let alive = true;
        setRooms(null);
        setError("");
        load({ data: { scope: tab } })
            .then((res) => { if (alive) setRooms(res.rooms || []); })
            .catch((e) => { if (alive) setError(e.message || "Could not load rooms."); });
        return () => { alive = false; };
    }, [load, tab]);

    return (
        <div>
            <PageHeader
                eyebrow="Rooms"
                title="Auctions"
                description="Everything you host, everything you have joined, and the public rooms still filling up."
                actions={<Button asChild size="sm" className="gap-1.5"><Link to="/create-auction"><Plus className="h-3.5 w-3.5" /> Create auction</Link></Button>}
            />

            <div className="mb-4 flex flex-wrap gap-1.5 rounded-xl border border-border/70 bg-card/50 p-1.5">
                {TABS.map(({ key, label, icon: Icon }) => (
                    <button
                        key={key}
                        onClick={() => setTab(key)}
                        className={cn(
                            "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition",
                            tab === key ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        <Icon className="h-3.5 w-3.5" /> {label}
                    </button>
                ))}
            </div>

            {error ? <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive">{error}</p> : null}

            {!rooms ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
                </div>
            ) : rooms.length === 0 ? (
                <EmptyState
                    icon={tab === "public" ? Globe2 : Gavel}
                    title={tab === "public" ? "No public rooms open" : tab === "completed" ? "No completed auctions" : "No auctions yet"}
                    description={
                        tab === "public"
                            ? "Hosts can list a room publicly from the create screen."
                            : tab === "completed"
                                ? "Finished auctions and their match history will show up here."
                                : "Create a room and share the code with your friends."
                    }
                    action={tab !== "completed" ? <Button asChild size="sm"><Link to="/create-auction">Create an auction</Link></Button> : null}
                />
            ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {rooms.map((room) => (
                        <RoomCard
                            key={room.id}
                            room={room}
                            tab={tab}
                            canDelete={["host", "admin"].includes(user?.role) || (room.created_by || room.host_user_id) === user?.id}
                            onDelete={async () => {
                                const active = ["WAITING", "READY", "AUCTION_LIVE", "AUCTION_PAUSED"].includes(room.status);
                                const warning = active && ["AUCTION_LIVE", "AUCTION_PAUSED"].includes(room.status)
                                    ? "\n\nThis auction is currently active. Deleting it will stop the auction and prevent further bidding."
                                    : "";
                                if (!window.confirm(`Delete Auction?\n\nAuction Name: ${room.name}\nCreated By: ${room.created_by_display_name || room.host_name || "Unknown"}${warning}\n\nConfirm permanent removal?`)) return;
                                const reason = window.prompt("Deletion reason (optional):") || "";
                                try {
                                    const res = await remove({ data: { roomCode: room.room_code, reason } });
                                    if (!res.ok) { toast.error(res.error || "Could not delete auction."); return; }
                                    toast.success("Auction deleted.");
                                    setRooms((current) => (current || []).filter((item) => item.id !== room.id));
                                } catch (e) {
                                    toast.error(e.message || "Could not delete auction.");
                                }
                            }}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}

function RoomCard({ room, tab, canDelete, onDelete }) {
    return (
        <SectionCard className="transition hover:border-primary/40">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <p className="truncate font-heading text-sm font-semibold">{room.name}</p>
                    <p className="mt-0.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                        {room.description || "Host-managed player pool"}
                    </p>
                </div>
                <StatusPill status={room.status} />
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <Metric label="Teams" value={`${room.joined ?? room.participant_count ?? 0}/${room.max_bidders}`} />
                <Metric label="Purse" value={room.purse_limit} />
                <Metric label="Squad" value={room.squad_size} />
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1 font-mono text-[11.5px] tracking-widest text-muted-foreground">
                    {room.visibility === "private" ? <Lock className="h-3 w-3" /> : <Globe2 className="h-3 w-3" />}
                    {room.room_code}
                </span>
                <div className="flex gap-1.5">
                    {canDelete ? (
                        <Button size="sm" variant="outline" className="gap-1 text-destructive" onClick={onDelete}>
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                        </Button>
                    ) : null}
                    <Button asChild size="sm" variant={tab === "public" ? "default" : "outline"} className="gap-1">
                        <Link to="/room/$code" params={{ code: room.room_code }}>
                            {tab === "public" && !room.isMine ? "Open" : "Enter"} <ArrowRight className="h-3 w-3" />
                        </Link>
                    </Button>
                </div>
            </div>
        </SectionCard>
    );
}

function Metric({ label, value }) {
    return (
        <div className="rounded-lg border border-border/60 bg-secondary/30 py-1.5">
            <p className="text-[9.5px] uppercase tracking-wider text-muted-foreground">{label}</p>
            <p className="num text-[13px] font-semibold">{value}</p>
        </div>
    );
}