import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Database, Download, Gavel, Loader2, Users } from "lucide-react";
import { localClient } from "@/api/localClient";
import { getConfig, saveConfig } from "@/lib/admin-fns";
import { getOperationalMetrics } from "@/lib/server-fns";
import { PageHeader, StatTile, SectionCard } from "@/components/common/Kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authed/admin/")({
    head: () => ({ meta: [{ title: "Admin overview — Cricket Auction Arena" }] }),
    component: AdminOverview,
});

function AdminOverview() {
    const loadConfig = useServerFn(getConfig);
    const save = useServerFn(saveConfig);
    const loadMetrics = useServerFn(getOperationalMetrics);

    const [counts, setCounts] = useState(null);
    const [config, setConfig] = useState(null);
    const [busy, setBusy] = useState("");
    const [metrics, setMetrics] = useState(null);

    const refresh = async () => {
        const [players, rooms] = await Promise.all([
            localClient.entities.PlayerMaster.count({}),
            localClient.entities.AuctionRoom.count({}),
        ]);
        setCounts({ players, rooms });
    };

    useEffect(() => {
        refresh().catch(() => { });
        loadConfig().then((res) => setConfig(res.config)).catch(() => { });
        const refreshMetrics = () => loadMetrics().then((res) => setMetrics(res)).catch(() => setMetrics(null));
        refreshMetrics();
        const timer = setInterval(refreshMetrics, 10000);
        // eslint-disable-next-line react-hooks/exhaustive-deps
        return () => clearInterval(timer);
    }, []);

    const set = (key, value) => setConfig((c) => ({ ...c, [key]: value }));

    const onSave = async () => {
        setBusy("save");
        try {
            const res = await save({
                data: {
                    purse_limit: Number(config.purse_limit), squad_size: Number(config.squad_size),
                    reserve_players: Number(config.reserve_players), max_bidders: Number(config.max_bidders),
                    bid_timer_seconds: Number(config.bid_timer_seconds), reset_timer_seconds: Number(config.reset_timer_seconds),
                    sealed_duration_seconds: Number(config.sealed_duration_seconds), min_player_price: Number(config.min_player_price),
                    min_base_price: Number(config.min_base_price), max_base_price: Number(config.max_base_price),
                    points_win: Number(config.points_win), points_tie: Number(config.points_tie), points_loss: Number(config.points_loss),
                }
            });
            if (res.ok) toast.success("Defaults saved");
        } catch (e) { toast.error(e.message || "Could not save"); } finally { setBusy(""); }
    };

    return (
        <div>
            <PageHeader
                eyebrow="Master administrator"
                title="Platform overview"
                description="The player database is the single source of truth for every auction, base price and match simulation."
                actions={
                    <>
                        <Button asChild size="sm" variant="outline"><Link to="/admin/players">Manage players</Link></Button>
                        <Button asChild size="sm" className="gap-1.5"><Link to="/create-auction"><Gavel className="h-3.5 w-3.5" /> Create auction</Link></Button>
                    </>
                }
            />

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile label="Players" value={counts?.players ?? "—"} icon={Users} />
                <StatTile label="Rooms" value={counts?.rooms ?? "—"} icon={Gavel} />
                <StatTile label="Player database" value="Central" hint="Host-managed" icon={Database} />
            </div>

            <SectionCard title="Live operations" className="mt-4" bodyClassName="p-4">
                <div className="grid grid-cols-2 gap-3 text-[12.5px] sm:grid-cols-3 lg:grid-cols-6">
                    <Metric label="Active rooms" value={metrics?.activeAuctionRooms ?? "—"} />
                    <Metric label="Connected bidders" value={metrics?.activeBidders ?? "—"} />
                    <Metric label="Connected spectators" value={metrics?.activeSpectators ?? "—"} />
                    <Metric label="Connected clients" value={metrics?.connectedClients ?? "—"} />
                    <Metric label="DB latency" value={metrics ? `${metrics.dbLatencyMs} ms` : "—"} />
                    <Metric label="Queue depth" value={metrics?.eventQueueDepth ?? "—"} />
                </div>
                {metrics?.limitations ? <p className="mt-3 text-[11.5px] text-muted-foreground">{metrics.limitations}</p> : null}
            </SectionCard>

            <div className="mt-4 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
                <SectionCard title="Auction defaults" subtitle="Used as the starting point for every new room" bodyClassName="p-4">
                    {!config ? <div className="h-40 animate-pulse rounded-lg bg-secondary/40" /> : (
                        <div className="grid gap-3 sm:grid-cols-2">
                            <NumField label="Purse" value={config.purse_limit} onChange={(v) => set("purse_limit", v)} />
                            <NumField label="Squad size" value={config.squad_size} onChange={(v) => set("squad_size", v)} />
                            <NumField label="Reserve players" value={config.reserve_players} onChange={(v) => set("reserve_players", v)} />
                            <NumField label="Max bidders" value={config.max_bidders} onChange={(v) => set("max_bidders", v)} />
                            <NumField label="Bid timer (s)" value={config.bid_timer_seconds} onChange={(v) => set("bid_timer_seconds", v)} />
                            <NumField label="Reset timer (s)" value={config.reset_timer_seconds} onChange={(v) => set("reset_timer_seconds", v)} />
                            <NumField label="Sealed window (s)" value={config.sealed_duration_seconds} onChange={(v) => set("sealed_duration_seconds", v)} />
                            <NumField label="Minimum player price" value={config.min_player_price} onChange={(v) => set("min_player_price", v)} />
                            <NumField label="Minimum base price" value={config.min_base_price} onChange={(v) => set("min_base_price", v)} />
                            <NumField label="Maximum base price" value={config.max_base_price} onChange={(v) => set("max_base_price", v)} />
                            <NumField label="Points — win" value={config.points_win} onChange={(v) => set("points_win", v)} />
                            <NumField label="Points — tie" value={config.points_tie} onChange={(v) => set("points_tie", v)} />
                            <Button className="sm:col-span-2" disabled={!!busy} onClick={onSave}>
                                {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save defaults"}
                            </Button>
                        </div>
                    )}
                </SectionCard>

                <div className="space-y-4">
                    <SectionCard title="Player database">
                        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                            All auction rooms use only active players imported or created by the Host. Automatic player generation is disabled.
                        </p>
                        <Button asChild variant="outline" size="sm" className="mt-3 gap-1.5"><Link to="/admin/players"><Download className="h-3.5 w-3.5" /> Import players</Link></Button>
                    </SectionCard>

                    <SectionCard title="Role access">
                        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                            Administrator tools are gated on the account's admin role and re-checked on every server call. Players, imports
                            and room controls are never reachable from a normal account.
                        </p>
                    </SectionCard>
                </div>
            </div>
        </div>
    );
}

function Metric({ label, value }) {
    return (
        <div className="rounded-lg border border-border/60 bg-secondary/30 p-3">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
            <p className="mt-1 num text-[15px] font-semibold">{value}</p>
        </div>
    );
}

function NumField({ label, value, onChange }) {
    return (
        <div className="space-y-1.5">
            <Label className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{label}</Label>
            <Input type="number" value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
        </div>
    );
}