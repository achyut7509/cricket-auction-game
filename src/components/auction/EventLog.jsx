import { ScrollText } from "lucide-react";

const TONE = {
    player_sold: "text-primary",
    player_unsold: "text-destructive",
    player_nominated: "text-accent",
    auction_started: "text-foreground",
    auction_paused: "text-accent",
    auction_resumed: "text-primary",
    auction_completed: "text-violet-300",
    participant_joined: "text-sky-300",
    participant_left: "text-muted-foreground",
    room_created: "text-muted-foreground",
    match_completed: "text-sky-300",
    base_price_override: "text-accent",
};

export function EventLog({ events }) {
    if (!events?.length) {
        return <p className="px-1 py-6 text-center text-[12px] text-muted-foreground">No events yet.</p>;
    }
    return (
        <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1 no-scrollbar">
            {events.map((e) => (
                <li key={e.id} className="flex gap-2 rounded-lg border border-border/50 bg-background/40 px-2.5 py-1.5">
                    <ScrollText className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground/60" />
                    <div className="min-w-0">
                        <p className={`text-[12px] leading-snug ${TONE[e.event_type] || "text-foreground/90"}`}>{e.message}</p>
                        <p className="text-[9.5px] uppercase tracking-wide text-muted-foreground/70">
                            {new Date(e.created_date).toLocaleTimeString("en-US", { timeZone: "Asia/Calcutta", hour: "2-digit", minute: "2-digit" })}
                        </p>
                    </div>
                </li>
            ))}
        </ul>
    );
}

export function BidFeed({ room }) {
    const bids = (room?.recent_bids || []).slice().reverse();
    if (!bids.length) return <p className="py-4 text-center text-[12px] text-muted-foreground">No bids yet.</p>;
    return (
        <ul className="space-y-1">
            {bids.map((b, i) => (
                <li key={`${b.team}-${b.amount}-${i}`} className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 px-2.5 py-1.5 text-[12px]">
                    <span className="truncate text-muted-foreground">{b.team}</span>
                    <span className={`num font-semibold ${i === 0 ? "text-accent" : "text-foreground/80"}`}>{b.amount}</span>
                </li>
            ))}
        </ul>
    );
}