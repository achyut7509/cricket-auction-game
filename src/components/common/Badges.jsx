import { cn } from "@/lib/utils";

const TIER_STYLES = {
    Elite: "border-accent/40 bg-accent/12 text-accent",
    Premium: "border-violet-400/40 bg-violet-400/12 text-violet-300",
    Strong: "border-sky-400/40 bg-sky-400/12 text-sky-300",
    Standard: "border-primary/40 bg-primary/12 text-primary",
    Development: "border-border bg-secondary/60 text-muted-foreground",
};

const STATUS_STYLES = {
    WAITING: "border-border bg-secondary/70 text-muted-foreground",
    READY: "border-sky-400/40 bg-sky-400/10 text-sky-300",
    AUCTION_LIVE: "border-primary/40 bg-primary/12 text-primary",
    AUCTION_PAUSED: "border-accent/40 bg-accent/12 text-accent",
    AUCTION_COMPLETED: "border-violet-400/40 bg-violet-400/12 text-violet-300",
    MATCH_SIMULATION: "border-sky-400/40 bg-sky-400/12 text-sky-300",
    COMPLETED: "border-primary/40 bg-primary/12 text-primary",
    CANCELLED: "border-destructive/40 bg-destructive/12 text-destructive",
};

const STATUS_LABEL = {
    WAITING: "Waiting",
    READY: "Ready",
    AUCTION_LIVE: "Auction live",
    AUCTION_PAUSED: "Paused",
    AUCTION_COMPLETED: "Auction complete",
    MATCH_SIMULATION: "Matches",
    COMPLETED: "Completed",
    CANCELLED: "Cancelled",
};

export function TierBadge({ tier, score, className }) {
    return (
        <span className={cn("inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10.5px] font-medium", TIER_STYLES[tier] || TIER_STYLES.Development, className)}>
            {tier}
            {score != null ? <span className="num opacity-80">{score}</span> : null}
        </span>
    );
}

export function StatusPill({ status, className }) {
    return (
        <span className={cn("inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10.5px] font-medium uppercase tracking-wide", STATUS_STYLES[status] || STATUS_STYLES.WAITING, className)}>
            {["AUCTION_LIVE", "MATCH_SIMULATION"].includes(status) ? (
                <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
                </span>
            ) : null}
            {STATUS_LABEL[status] || status}
        </span>
    );
}

export function RoleTag({ role, className }) {
    return (
        <span className={cn("rounded border border-border/80 bg-secondary/50 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground", className)}>
            {role || "Player"}
        </span>
    );
}

export function Credits({ value, className, unit = false }) {
    return (
        <span className={cn("num", className)}>
            {Number(value || 0).toLocaleString("en-US")}
            {unit ? <span className="ml-1 text-[0.7em] font-normal text-muted-foreground">cr</span> : null}
        </span>
    );
}