import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getRoomState, settleLot } from "@/lib/server-fns";

/**
 * Server-authoritative room snapshot, polled so all ten bidders converge on the
 * same state. Lots are settled by whichever client the server reports as expired —
 * the settle call is idempotent, so duplicate triggers cannot double-allocate.
 *
 * The server returns the heavy parts (lot, queue, squad, log) only when the lot or
 * a squad actually changed; the client keeps the previous ones otherwise. That keeps
 * a live-lot tick down to two reads instead of ten, well inside the entity limits.
 */
export function useRoomState(code) {
    const fetchState = useServerFn(getRoomState);
    const settle = useServerFn(settleLot);
    const [state, setState] = useState(null);
    const [serverOffset, setServerOffset] = useState(0);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    const signature = useRef("");
    const settling = useRef(new Set());
    const offsetRef = useRef(0);

    const refresh = useCallback(async () => {
        try {
            const res = await fetchState({ data: { roomCode: code, since: signature.current } });
            if (!res.ok) { setError(res.error || "Room unavailable."); return; }
            offsetRef.current = (res.serverNow || Date.now()) - Date.now();
            setServerOffset(offsetRef.current);
            const previousSignature = signature.current;
            signature.current = res.signature || "";
            if (typeof BroadcastChannel !== "undefined" && previousSignature !== signature.current) {
                const channel = new BroadcastChannel(`arena-room-${code}`);
                channel.postMessage({ type: "room-updated" });
                channel.close();
            }
            setState((prev) => (prev && prev.room?.id === res.room?.id
                ? {
                    ...res,
                    lot: res.lot ?? prev.lot,
                    queue: res.queue ?? prev.queue,
                    mySquad: res.mySquad ?? prev.mySquad,
                    events: res.events ?? prev.events,
                }
                : res));
            setError("");
        } catch (e) {
            setError(e.message || "Connection issue — retrying.");
        } finally {
            setLoading(false);
        }
    }, [code, fetchState]);

    useEffect(() => { refresh(); }, [refresh]);
    useEffect(() => {
        if (typeof BroadcastChannel === "undefined") return undefined;
        const channel = new BroadcastChannel(`arena-room-${code}`);
        channel.onmessage = (event) => {
            if (event.data?.type === "room-updated") refresh();
        };
        return () => channel.close();
    }, [code, refresh]);

    useEffect(() => {
        const id = setInterval(refresh, 5000);
        return () => clearInterval(id);
    }, [refresh]);

    useEffect(() => {
        const reconcile = () => {
            if (document.visibilityState === "visible") refresh();
        };
        const onPageShow = () => refresh();
        document.addEventListener("visibilitychange", reconcile);
        window.addEventListener("pageshow", onPageShow);
        window.addEventListener("online", onPageShow);
        return () => {
            document.removeEventListener("visibilitychange", reconcile);
            window.removeEventListener("pageshow", onPageShow);
            window.removeEventListener("online", onPageShow);
        };
    }, [refresh]);

    useEffect(() => {
        const room = state?.room;
        if (!room || !state?.lotExpired) return;
        const key = `${room.id}:${room.current_lot_key}`;
        if (settling.current.has(key)) return;
        settling.current.add(key);
        settle({ data: { roomCode: code } })
            .then((res) => {
                if (!res || res.ok === false) settling.current.delete(key);
                return refresh();
            })
            .catch(() => settling.current.delete(key));
    }, [state, code, settle, refresh]);

    return { state, error, loading, refresh, serverOffset };
}

export function useCountdown(endsAt) {
    const [remaining, setRemaining] = useState(() => Math.max(0, (endsAt || 0) - Date.now()));
    useEffect(() => {
        const update = () => setRemaining(Math.max(0, (endsAt || 0) - Date.now()));
        update();
        const id = setInterval(update, 200);
        return () => clearInterval(id);
    }, [endsAt]);
    return remaining;
}