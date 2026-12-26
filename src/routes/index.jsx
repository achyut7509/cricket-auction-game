import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Coins, Gavel, Radio, ShieldCheck, Trophy, Users } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
    head: () => ({
        meta: [
            { title: "Cricket Auction Arena" },
            { name: "description", content: "A host-controlled cricket auction platform using a central imported player database." },
        ],
    }),
    component: LandingPage,
});

function LandingPage() {
    return (
        <div className="min-h-screen arena-bg">
            <header className="sticky top-0 z-40 border-b border-border/60 glass">
                <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
                    <Link to="/" className="flex items-center gap-2.5">
                        <Gavel className="h-5 w-5 text-primary" />
                        <span className="font-heading text-[15px] font-semibold">Cricket Auction <span className="gold-text">Arena</span></span>
                    </Link>
                    <div className="flex gap-2">
                        <Button asChild variant="ghost" size="sm"><Link to="/login">Sign in</Link></Button>
                        <Button asChild size="sm"><Link to="/dashboard">Enter arena <ArrowRight className="ml-1 h-3.5 w-3.5" /></Link></Button>
                    </div>
                </div>
            </header>
            <main className="mx-auto max-w-6xl px-5 py-16">
                <div className="max-w-3xl">
                    <p className="mb-4 text-[11px] uppercase tracking-[0.16em] text-primary">Host-controlled auctions</p>
                    <h1 className="font-display text-5xl font-semibold leading-tight">Build the squad. <span className="gold-text">Win the room.</span></h1>
                    <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
                        Import one central player database, create auction rooms, invite participants, and conduct open or secret bidding entirely from Host-managed records.
                    </p>
                    <div className="mt-8 flex flex-wrap gap-3">
                        <Button asChild size="lg"><Link to="/create-auction">Create an auction <ArrowRight className="ml-1.5 h-4 w-4" /></Link></Button>
                        <Button asChild size="lg" variant="outline"><Link to="/join">Join with a room code</Link></Button>
                    </div>
                </div>
                <div className="mt-14 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {[
                        [Gavel, "Open or secret bidding", "Run live escalating bids or hidden sealed bids."],
                        [Users, "Central player database", "Only Host-imported and Host-created players enter the pool."],
                        [Coins, "Server-validated budgets", "Purses, bid limits and squad sizes are enforced by the server."],
                        [ShieldCheck, "Host controls", "The Host manages players, rooms, bidding and results."],
                        [Radio, "Live synchronization", "Participants see current lots, bids and squads in real time."],
                        [Trophy, "Auction results", "Review sold players, unsold players and every squad."],
                    ].map(([Icon, title, body]) => (
                        <div key={title} className="rounded-xl border border-border/70 bg-card/50 p-5">
                            <Icon className="h-5 w-5 text-primary" />
                            <h2 className="mt-3 font-heading text-sm font-semibold">{title}</h2>
                            <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">{body}</p>
                        </div>
                    ))}
                </div>
            </main>
        </div>
    );
}
