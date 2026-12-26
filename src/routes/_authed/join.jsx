import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, LogIn } from "lucide-react";
import { joinRoom } from "@/lib/server-fns";
import { PageHeader, SectionCard } from "@/components/common/Kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authed/join")({
    head: () => ({ meta: [{ title: "Join auction — Cricket Auction Arena" }] }),
    component: JoinPage,
});

function JoinPage() {
    const navigate = useNavigate();
    const join = useServerFn(joinRoom);
    const [code, setCode] = useState("");
    const [teamName, setTeamName] = useState("");
    const [role, setRole] = useState("bidder");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const submit = async () => {
        setError("");
        if (code.trim().length < 4) { setError("Enter the room code."); return; }
        if (role === "bidder" && teamName.trim().length < 2) { setError("Enter a team name."); return; }
        setBusy(true);
        try {
            const res = await join({ data: { roomCode: code.trim().toUpperCase(), teamName: role === "bidder" ? teamName.trim() : "Spectator", role } });
            if (!res.ok) { setError(res.error || "Could not join."); return; }
            navigate({ to: "/room/$code", params: { code: res.roomCode } });
        } catch (e) {
            setError(e.message || "Could not join.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="mx-auto max-w-md">
            <PageHeader eyebrow="Invitation" title="Join an auction" description="Paste the room code your host shared with you." />
            <SectionCard>
                <div className="space-y-4">
                    <div className="space-y-1.5">
                        <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Room code</Label>
                        <Input
                            value={code}
                            onChange={(e) => setCode(e.target.value.toUpperCase())}
                            placeholder="AB12CD34"
                            className="h-12 text-center font-mono text-lg tracking-[0.3em]"
                            maxLength={10}
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Your team name</Label>
                        <Input value={teamName} disabled={role === "spectator"} onChange={(e) => setTeamName(e.target.value)} placeholder={role === "spectator" ? "Not required for spectators" : "Desert Kings"} />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Join as</Label>
                        <div className="grid grid-cols-2 gap-2">
                            {["bidder", "spectator"].map((option) => (
                                <button
                                    key={option}
                                    type="button"
                                    onClick={() => setRole(option)}
                                    className={`rounded-lg border px-3 py-2 text-[12.5px] font-medium capitalize ${role === option ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}
                                >
                                    {option}
                                </button>
                            ))}
                        </div>
                    </div>
                    {error ? <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive">{error}</p> : null}
                    <Button className="w-full gap-1.5" disabled={busy} onClick={submit}>
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                        {busy ? "Joining…" : "Join room"}
                    </Button>
                </div>
            </SectionCard>
        </div>
    );
}