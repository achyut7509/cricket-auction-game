import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

export const Route = createFileRoute("/_authed/admin/import")({
    component: ImportRedirect,
});

function ImportRedirect() {
    const navigate = useNavigate();
    useEffect(() => {
        navigate({ to: "/admin/players", replace: true });
    }, [navigate]);
    return <p className="py-10 text-center text-sm text-muted-foreground">Opening Player Management…</p>;
}
