import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { localClient } from "@/api/localClient";
import { PageHeader, SectionCard } from "@/components/common/Kit";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/players")({
    head: () => ({ meta: [{ title: "Players — Cricket Auction Arena" }] }),
    component: PlayersPage,
});

function PlayersPage() {
    const [players, setPlayers] = useState(null);
    const [search, setSearch] = useState("");
    useEffect(() => {
        localClient.entities.PlayerMaster.list({ sort: "full_name", limit: 5000 })
            .then((page) => setPlayers((page.items || page).filter((p) => p.is_archived !== true)))
            .catch(() => setPlayers([]));
    }, []);
    const filtered = useMemo(() => {
        const q = search.toLowerCase();
        return (players || []).filter((p) => !q || String(p.full_name || "").toLowerCase().includes(q));
    }, [players, search]);
    return (
        <div>
            <PageHeader eyebrow="Central database" title="Players" description="Players available for Host-created auction rooms." />
            <SectionCard>
                <div className="mb-3 flex items-center gap-2">
                    <Search className="h-4 w-4 text-muted-foreground" />
                    <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search players" />
                </div>
                {!players ? <p className="py-8 text-center text-sm text-muted-foreground">Loading players…</p> : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-[12.5px]">
                            <thead><tr className="border-b text-left text-[10px] uppercase text-muted-foreground"><th className="py-2">Player</th><th>Runs</th><th>Highest</th><th>Wickets</th><th>Base price</th></tr></thead>
                            <tbody>
                                {filtered.map((p) => (
                                    <tr key={p.id} className="border-b border-border/40">
                                        <td className="py-2"><Link className="font-medium hover:text-primary" to="/players/$playerKey" params={{ playerKey: p.player_key || p.id }}>{p.full_name}</Link></td>
                                        <td>{p.runs ?? "—"}</td><td>{p.highest ?? "—"}</td><td>{p.wickets ?? "—"}</td><td className="num">{p.base_price ?? "—"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </SectionCard>
        </div>
    );
}
