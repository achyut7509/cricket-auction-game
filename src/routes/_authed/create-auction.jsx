import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ArrowRight, CheckCircle2, Loader2, Users } from "lucide-react";
import { createRoom, previewPool } from "@/lib/server-fns";
import { PageHeader, SectionCard } from "@/components/common/Kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { localClient } from "@/api/localClient";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/create-auction")({
    head: () => ({ meta: [{ title: "Create auction — Cricket Auction Arena" }] }),
    component: CreateAuctionPage,
});

function CreateAuctionPage() {
    const navigate = useNavigate();
    const create = useServerFn(createRoom);
    const preview = useServerFn(previewPool);

    const [form, setForm] = useState({
        name: "", description: "", teamName: "",
        auctionType: "open", visibility: "private",
        purseLimit: 1000, squadSize: 11, reservePlayers: 30, maxBidders: 10,
        bidTimerSeconds: 20, resetTimerSeconds: 10, sealedDurationSeconds: 30,
        minPlayerPrice: 20, autoNominate: true,
        playerSelection: "all", selectedPlayerIds: [],
        baseBidIncrement: 5, allowedBidMultipliers: [1, 2, 3, 5, 10], allInEnabled: true, countdownExtensionSeconds: 5,
        customBiddingEnabled: true, flexibleCustomBidding: true, minimumCustomBidIncrement: 1,
    });
    const [players, setPlayers] = useState([]);
    const [available, setAvailable] = useState(null);
    const [checking, setChecking] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");

    const set = (patch) => setForm((f) => ({ ...f, ...patch }));
    const required = useMemo(
        () => form.maxBidders * form.squadSize + form.reservePlayers,
        [form.maxBidders, form.squadSize, form.reservePlayers],
    );

    useEffect(() => {
        localClient.entities.PlayerMaster.list({ sort: "full_name", limit: 5000 })
            .then((page) => setPlayers((page.items || page).filter((p) => p.is_archived !== true && p.is_active !== false)))
            .catch(() => setPlayers([]));
    }, []);

    useEffect(() => {
        let alive = true;
        setChecking(true);
        const t = setTimeout(() => {
            preview({
                data: {
                    playerSelection: form.playerSelection,
                    selectedPlayerIds: form.selectedPlayerIds,
                },
            })
                .then((res) => { if (alive) setAvailable(res.count); })
                .catch(() => { if (alive) setAvailable(null); })
                .finally(() => { if (alive) setChecking(false); });
        }, 350);
        return () => { alive = false; clearTimeout(t); };
    }, [preview, form.playerSelection, form.selectedPlayerIds]);

    const shortfall = available != null ? Math.max(0, required - available) : 0;

    const submit = async () => {
        setError("");
        if (!form.name.trim() || !form.teamName.trim()) {
            setError("Give the auction and your team a name.");
            return;
        }
        setSubmitting(true);
        try {
            const res = await create({
                data: {
                    ...form,
                    name: form.name.trim(),
                    description: form.description.trim(),
                    teamName: form.teamName.trim(),
                    purseLimit: Number(form.purseLimit),
                    squadSize: Number(form.squadSize),
                    reservePlayers: Number(form.reservePlayers),
                    maxBidders: Number(form.maxBidders),
                    bidTimerSeconds: Number(form.bidTimerSeconds),
                    resetTimerSeconds: Number(form.resetTimerSeconds),
                    sealedDurationSeconds: Number(form.sealedDurationSeconds),
                    minPlayerPrice: Number(form.minPlayerPrice),
                    baseBidIncrement: Number(form.baseBidIncrement),
                    allowedBidMultipliers: form.allowedBidMultipliers,
                    allInEnabled: form.allInEnabled,
                    countdownExtensionSeconds: Number(form.countdownExtensionSeconds),
                    customBiddingEnabled: form.customBiddingEnabled,
                    flexibleCustomBidding: form.flexibleCustomBidding,
                    minimumCustomBidIncrement: Number(form.minimumCustomBidIncrement),
                },
            });
            if (!res.ok) { setError(res.error || "Could not create the room."); return; }
            navigate({ to: "/room/$code", params: { code: res.roomCode } });
        } catch (e) {
            setError(e.message || "Could not create the room.");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="mx-auto max-w-5xl">
            <PageHeader
                eyebrow="New room"
                title="Create auction"
                description="Build the player pool exclusively from the central database managed by the Host."
            />

            <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
                <div className="space-y-4">
                    <SectionCard title="Room">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Auction name">
                                <Input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="Friday night auction" />
                            </Field>
                            <Field label="Your team name">
                                <Input value={form.teamName} onChange={(e) => set({ teamName: e.target.value })} placeholder="Coastal Titans" />
                            </Field>
                            <Field label="Room description">
                                <Input value={form.description} onChange={(e) => set({ description: e.target.value })} placeholder="Optional room details" />
                            </Field>
                            <Field label="Visibility">
                                <Select value={form.visibility} onValueChange={(v) => set({ visibility: v })}>
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="private">Private — code only</SelectItem>
                                        <SelectItem value="public">Public — listed in the browser</SelectItem>
                                    </SelectContent>
                                </Select>
                            </Field>
                            <Field label="Bidding mode">
                                <Select value={form.auctionType} onValueChange={(v) => set({ auctionType: v })}>
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="open">Open — live escalating bids</SelectItem>
                                        <SelectItem value="sealed">Sealed — hidden until reveal</SelectItem>
                                    </SelectContent>
                                </Select>
                            </Field>
                        </div>
                    </SectionCard>

                    <SectionCard title="Player pool">
                        <div className="flex gap-2">
                            {[
                                ["all", "All available players"],
                                ["manual", "Manually selected players"],
                            ].map(([value, label]) => (
                                <button
                                    key={value}
                                    type="button"
                                    onClick={() => set({ playerSelection: value })}
                                    className={cn(
                                        "flex-1 rounded-lg border px-3 py-2 text-[12.5px] font-medium transition",
                                        form.playerSelection === value ? "border-primary/50 bg-primary/12 text-primary" : "border-border bg-secondary/40 text-muted-foreground",
                                    )}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        {form.playerSelection === "manual" ? (
                            <div className="mt-3 max-h-64 overflow-auto rounded-lg border border-border/60">
                                {players.map((player) => {
                                    const selected = form.selectedPlayerIds.includes(player.id);
                                    return (
                                        <label key={player.id} className="flex items-center gap-2 border-b border-border/40 px-3 py-2 text-[12.5px]">
                                            <input
                                                type="checkbox"
                                                checked={selected}
                                                onChange={(e) => set({
                                                    selectedPlayerIds: e.target.checked
                                                        ? [...form.selectedPlayerIds, player.id]
                                                        : form.selectedPlayerIds.filter((id) => id !== player.id),
                                                })}
                                                className="h-4 w-4 accent-[hsl(var(--primary))]"
                                            />
                                            <span className="flex-1">{player.full_name}</span>
                                            <span className="num text-muted-foreground">{player.base_price ?? "—"}</span>
                                        </label>
                                    );
                                })}
                            </div>
                        ) : <p className="mt-3 text-[11.5px] text-muted-foreground">{players.length} available players in the central database.</p>}
                    </SectionCard>

                    <SectionCard title="Purse and squad">
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            <Field label="Purse per team"><Input type="number" value={form.purseLimit} onChange={(e) => set({ purseLimit: e.target.value })} /></Field>
                            <Field label="Squad size"><Input type="number" value={form.squadSize} onChange={(e) => set({ squadSize: e.target.value })} /></Field>
                            <Field label="Max bidders"><Input type="number" min={2} max={10} value={form.maxBidders} onChange={(e) => set({ maxBidders: e.target.value })} /></Field>
                            <Field label="Reserve players"><Input type="number" value={form.reservePlayers} onChange={(e) => set({ reservePlayers: e.target.value })} /></Field>
                            <Field label="Minimum player price"><Input type="number" value={form.minPlayerPrice} onChange={(e) => set({ minPlayerPrice: e.target.value })} /></Field>
                            <Field label="Bid timer (seconds)"><Input type="number" value={form.bidTimerSeconds} onChange={(e) => set({ bidTimerSeconds: e.target.value })} /></Field>
                            <Field label="Reset after bid (seconds)"><Input type="number" value={form.resetTimerSeconds} onChange={(e) => set({ resetTimerSeconds: e.target.value })} /></Field>
                            <Field label="Sealed window (seconds)"><Input type="number" value={form.sealedDurationSeconds} onChange={(e) => set({ sealedDurationSeconds: e.target.value })} /></Field>
                            <Field label="Base bid increment"><Input type="number" min={1} value={form.baseBidIncrement} onChange={(e) => set({ baseBidIncrement: e.target.value })} /></Field>
                            <Field label="Bid multipliers">
                                <Input value={form.allowedBidMultipliers.join(",")} onChange={(e) => set({ allowedBidMultipliers: e.target.value.split(",").map((v) => Number(v)).filter((v) => v > 0) })} placeholder="1,2,3,5,10" />
                            </Field>
                            <Field label="Countdown extension (seconds)"><Input type="number" min={0} max={60} value={form.countdownExtensionSeconds} onChange={(e) => set({ countdownExtensionSeconds: e.target.value })} /></Field>
                            <Field label="Minimum custom bid increment"><Input type="number" min={1} value={form.minimumCustomBidIncrement} onChange={(e) => set({ minimumCustomBidIncrement: e.target.value })} /></Field>
                            <div className="flex items-end">
                                <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-muted-foreground">
                                    <input type="checkbox" checked={form.autoNominate} onChange={(e) => set({ autoNominate: e.target.checked })} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                                    Auto-nominate next player
                                </label>
                            </div>
                            <div className="flex items-end">
                                <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-muted-foreground">
                                    <input type="checkbox" checked={form.allInEnabled} onChange={(e) => set({ allInEnabled: e.target.checked })} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                                    Enable All-In bidding
                                </label>
                            </div>
                            <div className="flex items-end">
                                <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-muted-foreground">
                                    <input type="checkbox" checked={form.customBiddingEnabled} onChange={(e) => set({ customBiddingEnabled: e.target.checked })} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                                    Enable custom bidding
                                </label>
                            </div>
                            <div className="flex items-end">
                                <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-muted-foreground">
                                    <input type="checkbox" checked={form.flexibleCustomBidding} onChange={(e) => set({ flexibleCustomBidding: e.target.checked })} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                                    Allow flexible custom amounts
                                </label>
                            </div>
                        </div>
                    </SectionCard>
                </div>

                <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
                    <SectionCard title="Pool check">
                        <div className="space-y-3 text-[13px]">
                            <div className="flex items-center justify-between">
                                <span className="text-muted-foreground">Required pool</span>
                                <span className="num font-semibold">{required}</span>
                            </div>
                            <p className="rounded-lg border border-border/60 bg-secondary/40 px-2.5 py-2 text-[11.5px] leading-relaxed text-muted-foreground">
                                {form.maxBidders} bidders × {form.squadSize} players = {form.maxBidders * form.squadSize}
                                {form.reservePlayers > 0 ? ` + ${form.reservePlayers} reserve` : ""}
                            </p>
                            <div className="flex items-center justify-between">
                                <span className="text-muted-foreground">Eligible players</span>
                                <span className="num font-semibold">
                                    {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : available ?? "—"}
                                </span>
                            </div>
                            {shortfall > 0 && !checking && (
                                <div className="flex gap-2 rounded-lg border border-accent/40 bg-accent/10 p-2.5 text-[11.5px] text-accent">
                                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                    <span>{shortfall} short. Lower the bidder count, squad size or filters — no players are invented to fill the gap.</span>
                                </div>
                            )}
                            {shortfall === 0 && available != null && !checking && (
                                <div className="flex gap-2 rounded-lg border border-primary/40 bg-primary/10 p-2.5 text-[11.5px] text-primary">
                                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                    <span>Enough players for a full auction plus the reserve buffer.</span>
                                </div>
                            )}
                            <div className="flex items-center gap-2 border-t border-border/60 pt-3 text-[11.5px] text-muted-foreground">
                                <Users className="h-3.5 w-3.5" /> {form.maxBidders} teams · {form.purseLimit} cr each
                            </div>
                        </div>
                    </SectionCard>

                    {error ? <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive">{error}</p> : null}

                    <Button className="w-full gap-1.5" size="lg" disabled={submitting} onClick={submit}>
                        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                        {submitting ? "Creating room…" : "Create room"}
                    </Button>
                    <p className="text-center text-[11px] text-muted-foreground">Each room stores a snapshot of the Host-managed player pool and Base Prices.</p>
                </div>
            </div>
        </div>
    );
}

function Field({ label, children }) {
    return (
        <div className="space-y-1.5">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</Label>
            {children}
        </div>
    );
}