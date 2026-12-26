import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Lock, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

function newKey() {
    return typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function formatInr(value) {
    const amount = Number.isSafeInteger(Number(value)) ? Number(value) : 0;
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
}

export function BidConsole({
    room, me, maxBid, nextMin, remaining, onBid, onSealedBid, mySealedBid, busy, isLive,
}) {
    const [amount, setAmount] = useState(nextMin || 0);
    const [localBusy, setLocalBusy] = useState(false);
    const [customOpen, setCustomOpen] = useState(false);
    const [customAmount, setCustomAmount] = useState(nextMin || 0);

    useEffect(() => {
        setAmount(nextMin || 0);
        setCustomAmount(nextMin || 0);
    }, [nextMin, room?.current_high_bid]);

    const increment = nextMin && room?.current_high_bid ? nextMin - room.current_high_bid : 5;
    const squadFull = me ? (me.players_count || 0) >= room.squad_size : false;
    const leading = me && room?.current_high_bidder_id === me.id;
    const isSpectator = me?.is_spectator || me?.participant_role === "spectator";
    const closed = !isLive || remaining <= 0;
    const disabled = !me || me.is_spectator || me.participant_role === "spectator" || squadFull || closed || busy || localBusy || nextMin > maxBid;

    const submitOpen = async () => {
        if (disabled) return;
        setLocalBusy(true);
        try { await onBid(Math.round(Number(amount)), newKey(), false); } finally { setLocalBusy(false); }
    };

    const submitSealed = async () => {
        if (disabled) return;
        setLocalBusy(true);
        try { await onSealedBid(Math.round(Number(amount))); } finally { setLocalBusy(false); }
    };

    if (room?.auction_type === "sealed") {
        return (
            <div className="border-t border-border/60 bg-background/40 px-4 py-3">
                <div className="flex items-center justify-between">
                    <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-violet-300">
                        <Lock className="h-3 w-3" /> Sealed bid
                    </p>
                    <p className="flex items-center gap-1 text-[11.5px] text-muted-foreground">
                        <Timer className="h-3 w-3" /> {Math.ceil(remaining / 1000)}s
                    </p>
                </div>
                {mySealedBid != null ? (
                    <div className="mt-2 flex items-center gap-2 rounded-lg border border-violet-400/40 bg-violet-400/10 px-3 py-2.5 text-[12.5px] text-violet-200">
                        <CheckCircle2 className="h-4 w-4" />
                        Bid locked in — hidden from everyone until the reveal.
                    </div>
                ) : isSpectator ? (
                    <p className="mt-2 text-[12.5px] text-muted-foreground">Spectator view — sealed bidding controls are disabled.</p>
                ) : (
                    <>
                        {!isSpectator ? (
                            <>
                                <div className="mt-2 flex gap-2">
                                    <Input
                                        type="number"
                                        value={amount}
                                        min={room.current_lot_base}
                                        max={maxBid}
                                        onChange={(e) => setAmount(e.target.value)}
                                        className="h-11 font-mono text-base"
                                    />
                                    <Button className="h-11 px-5" disabled={disabled} onClick={submitSealed}>
                                        {localBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Seal bid"}
                                    </Button>
                                </div>
                                <p className="mt-1.5 text-[11px] text-muted-foreground">
                                    One bid per player · base {room.current_lot_base} · your ceiling {maxBid}
                                </p>
                            </>
                        ) : null}
                    </>
                )}
            </div>
        );
    }

    return (
        <div className="border-t border-border/60 bg-background/40 px-4 py-3">
            <div className="flex items-center justify-between">
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {leading ? "You hold the highest bid" : `Next minimum ${formatInr(nextMin)}`}
                </p>
                <p className={cn("flex items-center gap-1 text-[11.5px]", remaining <= 5000 ? "text-destructive" : "text-muted-foreground")}>
                    <Timer className="h-3 w-3" /> {(remaining / 1000).toFixed(1)}s
                </p>
            </div>

            {!isSpectator ? (
                <div className="mt-2 flex gap-2">
                    <Input
                        type="number"
                        value={amount}
                        min={nextMin}
                        max={maxBid}
                        onChange={(e) => setAmount(e.target.value)}
                        className="h-11 font-mono text-base"
                    />
                    <Button className="h-11 px-5" disabled={disabled || leading} onClick={submitOpen}>
                        {localBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : leading ? "Leading" : "Bid"}
                    </Button>
                </div>
            ) : (
                <p className="mt-2 text-[11.5px] text-muted-foreground">Spectator view — bidding controls are disabled.</p>
            )}

            <div className="mt-2 flex flex-wrap gap-1.5">
                <p className="w-full text-[10px] uppercase tracking-wider text-muted-foreground">Suggested bids</p>
                {(room.allowed_bid_multipliers || [1, 2, 3, 5, 10]).map((multiplier) => {
                    const value = room.current_high_bid
                        ? room.current_high_bid + (room.base_bid_increment || increment) * Number(multiplier)
                        : room.current_lot_base;
                    if (!Number.isSafeInteger(Number(value)) || value < nextMin || value > maxBid) return null;
                    return isSpectator ? (
                        <span
                            key={multiplier}
                            className="rounded-md border border-border/70 bg-secondary/30 px-2.5 py-1.5 text-[11.5px] num text-muted-foreground"
                        >
                            +{multiplier}x — {formatInr(value)}
                        </span>
                    ) : (
                        <button
                            key={multiplier}
                            type="button"
                            disabled={disabled || leading}
                            onClick={() => onBid(Math.round(value), newKey(), false)}
                            className="rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-[11.5px] font-medium num text-primary disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            +{multiplier}x — {formatInr(value)}
                        </button>
                    );
                })}
                {!isSpectator && room.custom_bidding_enabled ? (
                    <button
                        type="button"
                        disabled={disabled}
                        onClick={() => setCustomOpen((open) => !open)}
                        className="rounded-md border border-border/70 bg-secondary/50 px-2.5 py-1.5 text-[11.5px] font-medium text-foreground"
                    >
                        CUSTOM BID
                    </button>
                ) : null}
                {!isSpectator && room.all_in_enabled && maxBid > 0 ? (
                    <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onBid(Math.round(maxBid), newKey(), true)}
                        className="rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1 text-[11.5px] font-semibold text-destructive"
                    >
                        ALL-IN — {formatInr(maxBid)}
                    </button>
                ) : null}
            </div>

            {!isSpectator && customOpen ? (
                <div className="mt-3 rounded-lg border border-border/70 bg-card p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>Minimum: <strong className="text-foreground">{formatInr(nextMin)}</strong></span>
                        <span>Maximum: <strong className="text-foreground">{formatInr(maxBid)}</strong></span>
                        <span>Remaining: <strong className="text-foreground">{formatInr(me?.purse_remaining || 0)}</strong></span>
                    </div>
                    <div className="mt-2 flex gap-2">
                        <Input
                            type="number"
                            min={nextMin}
                            max={maxBid}
                            step="1"
                            value={customAmount}
                            onChange={(e) => setCustomAmount(e.target.value)}
                        />
                        <Button
                            disabled={disabled || !Number.isSafeInteger(Number(customAmount)) || Number(customAmount) < nextMin || Number(customAmount) > maxBid}
                            onClick={() => onBid(Number(customAmount), newKey(), false, true)}
                        >
                            Submit custom
                        </Button>
                    </div>
                </div>
            ) : null}

            {squadFull ? <p className="mt-2 text-[11px] text-accent">Squad full — {room.squad_size} players bought.</p> : null}
            {!squadFull && nextMin > maxBid ? (
                <p className="mt-2 text-[11px] text-destructive">Not enough purse left to bid and still fill your squad.</p>
            ) : null}
            {!me ? <p className="mt-2 text-[11px] text-muted-foreground">Join the room to bid.</p> : null}
            {me?.is_spectator || me?.participant_role === "spectator" ? <p className="mt-2 text-[11px] text-muted-foreground">Spectator view — bidding is disabled.</p> : null}
        </div>
    );
}