import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { localClient } from "@/api/localClient";
import { deleteAuction, getAuctionDeletionHistory } from "@/lib/server-fns";
import { PageHeader, SectionCard } from "@/components/common/Kit";
import { StatusPill } from "@/components/common/Badges";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authed/admin/rooms")({
    head: () => ({ meta: [{ title: "Room management — Cricket Auction Arena" }] }),
    component: AdminRooms,
});

function AdminRooms() {
    const remove = useServerFn(deleteAuction);
    const loadHistory = useServerFn(getAuctionDeletionHistory);
    const [rooms, setRooms] = useState(null);
    const [history, setHistory] = useState([]);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("ALL");

    const refresh = () =>
        localClient.entities.AuctionRoom.list({ sort: "-created_date", limit: 100 })
            .then((page) => setRooms((page.items || page).filter((room) => room.deletion_status !== "deleted" && room.status !== "DELETED")))
            .catch(() => setRooms([]));

    useEffect(() => { refresh(); }, []);
    useEffect(() => {
        loadHistory().then((res) => setHistory(res.history || [])).catch(() => setHistory([]));
    }, [loadHistory]);

    const onDelete = async (room) => {
        const active = ["AUCTION_LIVE", "AUCTION_PAUSED"].includes(room.status);
        const warning = active ? "\n\nThis auction is currently active. Deleting it will stop the auction and prevent further bidding." : "";
        if (!confirm(`Delete Auction?\n\nAuction Name: ${room.name}\nCreated By: ${room.created_by_display_name || room.host_name || "Unknown"}${warning}`)) return;
        const reason = prompt("Deletion reason (optional):") || "";
        try {
            const res = await remove({ data: { roomCode: room.room_code, reason } });
            if (res.ok === false) { toast.error(res.error); return; }
            toast.success("Auction deleted.");
            await refresh();
            const updatedHistory = await loadHistory();
            setHistory(updatedHistory.history || []);
        } catch (e) { toast.error(e.message || "Could not cancel"); }
    };

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return (rooms || []).filter((room) =>
            (statusFilter === "ALL" || room.status === statusFilter)
            && (!q || [room.name, room.created_by_display_name, room.created_by_username, room.host_name]
                .some((value) => String(value || "").toLowerCase().includes(q))),
        );
    }, [rooms, search, statusFilter]);

    return (
        <div>
            <PageHeader eyebrow="Host-only" title="Auction Administration" description="View, search, filter and manage every auction." />
            <div className="mb-3 flex flex-wrap gap-2">
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search auction or creator" className="max-w-xs" />
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-md border border-border bg-background px-3 py-2 text-[12.5px]">
                    <option value="ALL">All statuses</option>
                    <option value="WAITING">Waiting</option>
                    <option value="READY">Ready</option>
                    <option value="AUCTION_LIVE">Active</option>
                    <option value="AUCTION_PAUSED">Paused</option>
                    <option value="AUCTION_COMPLETED">Completed</option>
                    <option value="CANCELLED">Cancelled</option>
                </select>
            </div>
            <SectionCard bodyClassName="p-0">
                {!rooms ? (
                    <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 rounded" />)}</div>
                ) : filtered.length === 0 ? (
                    <p className="px-4 py-10 text-center text-[12.5px] text-muted-foreground">No matching auctions.</p>
                ) : (
                    <ul className="divide-y divide-border/50">
                        {filtered.map((r) => (
                            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                        <Link to="/room/$code" params={{ code: r.room_code }} className="truncate text-[13px] font-medium hover:text-primary">{r.name}</Link>
                                        <StatusPill status={r.status} />
                                    </div>
                                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                                        Created by {r.created_by_display_name || r.host_name || "Unknown"} · {r.description || "Host-managed player pool"} · code {r.room_code} · {r.participant_count || 0}/{r.max_bidders} teams · {r.auction_type || "open"}
                                    </p>
                                </div>
                                <Button size="sm" variant="outline" className="gap-1 text-destructive" onClick={() => onDelete(r)}>
                                    <Trash2 className="h-3.5 w-3.5" /> Delete
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
            </SectionCard>

            <SectionCard title="Deletion history" className="mt-4" bodyClassName="p-0">
                {history.length === 0 ? (
                    <p className="px-4 py-8 text-center text-[12.5px] text-muted-foreground">No deletion records.</p>
                ) : (
                    <ul className="divide-y divide-border/50">
                        {history.map((record) => (
                            <li key={record.id} className="px-4 py-3">
                                <p className="text-[12.5px] font-medium">{record.auction_name}</p>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                    Deleted by {record.deleted_by_display_name || record.deleted_by_username} ({record.deleting_user_role}) · {record.previous_status} · {record.deleted_at ? new Date(record.deleted_at).toLocaleString() : ""}
                                </p>
                                {record.deletion_reason ? <p className="mt-1 text-[11.5px]">{record.deletion_reason}</p> : null}
                            </li>
                        ))}
                    </ul>
                )}
            </SectionCard>
        </div>
    );
}