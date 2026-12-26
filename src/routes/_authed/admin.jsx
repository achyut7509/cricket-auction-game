import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { Database, Gavel, Settings2, Shield, Upload } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/admin")({
    head: () => ({ meta: [{ title: "Administrator — Cricket Auction Arena" }] }),
    component: AdminLayout,
});

const TABS = [
    { to: "/admin", label: "Overview", icon: Settings2 },
    { to: "/admin/import", label: "Import", icon: Upload },
    { to: "/admin/players", label: "Players", icon: Database },
    { to: "/admin/rooms", label: "Rooms", icon: Gavel },
];

function AdminLayout() {
    const { user, isLoadingAuth } = useAuth();
    const pathname = useRouterState({ select: (s) => s.location.pathname });
    const navigate = useNavigate();
    const isHost = user?.role === "host";

    useEffect(() => {
        if (isHost && (pathname === "/admin" || pathname === "/admin/")) {
            navigate({ to: "/admin/players", replace: true });
        }
    }, [isHost, navigate, pathname]);

    if (isLoadingAuth) return <div className="h-40 animate-pulse rounded-xl bg-card/50" />;
    if (user?.role !== "admin" && !isHost) {
        return (
            <div className="mx-auto max-w-md rounded-xl border border-border/70 bg-card/50 p-8 text-center">
                <Shield className="mx-auto h-6 w-6 text-muted-foreground/60" />
                <p className="mt-3 font-heading text-sm font-semibold">Administrator access required</p>
                <p className="mt-1.5 text-[12.5px] text-muted-foreground">
                    This area manages the player database, imports and every room. Ask the workspace owner to make your account an admin.
                </p>
            </div>
        );
    }

    if (isHost && !["/admin/players", "/admin/rooms"].includes(pathname)) {
        return <p className="text-center text-sm text-muted-foreground">Opening player management…</p>;
    }

    const tabs = isHost ? TABS.filter(({ to }) => ["/admin/players", "/admin/rooms"].includes(to)) : TABS;

    return (
        <div>
            <div className="mb-4 flex flex-wrap items-center gap-1.5 rounded-xl border border-border/70 bg-card/50 p-1.5">
                <span className="ml-1 mr-2 flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.16em] text-accent">
                    <Shield className="h-3 w-3" /> {isHost ? "Host" : "Admin"}
                </span>
                {tabs.map(({ to, label, icon: Icon }) => (
                    <Link
                        key={to}
                        to={to}
                        className={cn(
                            "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition",
                            pathname === to ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        <Icon className="h-3.5 w-3.5" /> {label}
                    </Link>
                ))}
            </div>
            <Outlet />
        </div>
    );
}