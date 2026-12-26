import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";

const codeArg = z.object({ roomCode: z.string().min(4).max(12) });
const DEFAULTS = {
    bidTimerSeconds: 20,
    resetTimerSeconds: 10,
    sealedDurationSeconds: 30,
    minPlayerPrice: 20,
};
function nextMinBid(currentBid, basePrice) {
    if (currentBid > 0) {
        const increment = currentBid < 100 ? 5 : currentBid < 200 ? 10 : currentBid < 400 ? 20 : 25;
        return currentBid + increment;
    }
    return Number(basePrice || 0);
}
function roomCode(length = 8) {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = "";
    const bytes = new Uint32Array(length);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i += 1) out += alphabet[bytes[i] % alphabet.length];
    return out;
}
function priceTier(score) {
    if (score >= 90) return "Elite";
    if (score >= 75) return "Premium";
    if (score >= 60) return "Strong";
    if (score >= 40) return "Standard";
    return "Development";
}

async function loadRoom(db, roomCodeValue) {
    const rooms = await db.entities.AuctionRoom.filter({ room_code: String(roomCodeValue).toUpperCase() }, { limit: 1 });
    const room = rooms.items?.[0] || rooms[0];
    if (!room) return null;
    return room;
}

async function myParticipant(db, room, userId) {
    const rows = await db.entities.AuctionParticipant.filter({ room_id: room.id, user_id: userId }, { limit: 1 });
    return rows.items?.[0] || rows[0] || null;
}

function canControlRoom(room, user) {
    return user.role === "host"
        || room.host_user_id === user.id
        || room.created_by === user.id;
}

async function calculateMaximumBid(db, room, participant, currentPlayerKey = room.current_lot_key) {
    const remainingPurse = Math.max(0, Number(participant.purse_remaining || 0));
    const remainingSlots = Math.max(0, Number(room.squad_size || 0) - Number(participant.players_count || 0));
    if (remainingSlots <= 0) return { amount: 0, insufficientPool: false };

    const playerPage = await db.entities.AuctionPlayerPool.filter(
        { room_id: room.id, status: "available" },
        { sort: "base_price", limit: 500 },
    );
    const players = (playerPage.items || playerPage).filter((p) =>
        p.status !== "sold"
        && p.status !== "unsold"
        && p.status !== "skipped"
        && p.player_key !== currentPlayerKey
    );
    const reserveSlots = Math.max(0, remainingSlots - 1);
    const lowestBasePrices = players
        .map((p) => Number(p.base_price || room.min_player_price || 0))
        .filter((n) => n >= 0)
        .sort((a, b) => a - b)
        .slice(0, reserveSlots);

    if (reserveSlots > 0 && lowestBasePrices.length < reserveSlots) {
        return { amount: 0, insufficientPool: true };
    }
    const reserve = lowestBasePrices.reduce((sum, price) => sum + price, 0);
    return { amount: Math.max(0, remainingPurse - reserve), insufficientPool: false };
}

async function logEvent(db, roomId, event_type, message, actor_name = "") {
    const room = await db.entities.AuctionRoom.get(roomId);
    const sequence = Number(room?.event_sequence || room?.auction_version || 0) + 1;
    const version = Number(room?.auction_version || 0) + 1;
    await db.entities.AuctionRoom.update(roomId, {
        event_sequence: sequence,
        auction_version: version,
        last_event_at: Date.now(),
    });
    return db.entities.AuctionEvent.create({
        room_id: roomId,
        event_type,
        message,
        actor_name,
        event_id: crypto.randomUUID(),
        event_sequence: sequence,
        auction_version: version,
        server_timestamp: Date.now(),
    });
}

async function casRoom(db, room, patch) {
    const expectedSeq = room.lot_seq || 0;
    await db.entities.AuctionRoom.update(room.id, { ...patch, lot_seq: expectedSeq + 1 });
    const check = await db.entities.AuctionRoom.get(room.id);
    if ((check.lot_seq || 0) !== expectedSeq + 1) return null;
    if (patch.settle_token && check.settle_token !== patch.settle_token) return null;
    return check;
}

async function nextAvailableLot(db, room, excludeKey) {
    const rows = await db.entities.AuctionPlayerPool.filter(
        { room_id: room.id, status: "available" },
        { sort: "nomination_order", limit: 25 },
    );
    const items = rows.items || rows;
    return items.find((p) => p.player_key !== excludeKey) || null;
}

async function openLot(db, room, player) {
    const duration = room.auction_type === "sealed"
        ? (room.sealed_duration_seconds || DEFAULTS.sealedDurationSeconds) * 1000
        : (room.bid_timer_seconds || DEFAULTS.bidTimerSeconds) * 1000;
    const patch = {
        current_lot_key: player.player_key,
        current_lot_name: player.full_name,
        current_lot_base: player.base_price,
        current_lot_status: room.auction_type === "sealed" ? "sealed" : "live",
        current_high_bid: 0,
        current_high_bidder_id: "",
        current_high_bidder_name: "",
        bid_count: 0,
        sealed_bid_count: 0,
        recent_bids: [],
        settle_token: "",
        lot_ends_at: Date.now() + duration,
    };
    const updated = await casRoom(db, room, patch);
    if (updated) await db.entities.AuctionPlayerPool.update(player.id, { status: "nominated" });
    return updated;
}

export const createRoom = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({
        name: z.string().min(2).max(60),
        description: z.string().max(500).optional().default(""),
        auctionType: z.enum(["open", "sealed"]),
        visibility: z.enum(["private", "public"]).default("private"),
        purseLimit: z.number().min(100).max(100000),
        squadSize: z.number().min(5).max(15),
        reservePlayers: z.number().min(0).max(200),
        maxBidders: z.number().min(2).max(10),
        bidTimerSeconds: z.number().min(5).max(120),
        resetTimerSeconds: z.number().min(3).max(120),
        sealedDurationSeconds: z.number().min(5).max(300),
        minPlayerPrice: z.number().min(1).max(500),
        autoNominate: z.boolean().default(true),
        teamName: z.string().min(2).max(40),
        playerSelection: z.enum(["all", "manual"]).default("all"),
        selectedPlayerIds: z.array(z.string()).default([]),
        baseBidIncrement: z.number().int().min(1).max(1000000).default(5),
        allowedBidMultipliers: z.array(z.number().positive()).default([1, 2, 3, 5, 10]),
        allInEnabled: z.boolean().default(true),
        countdownExtensionSeconds: z.number().min(0).max(60).default(5),
        customBiddingEnabled: z.boolean().default(true),
        flexibleCustomBidding: z.boolean().default(true),
        minimumCustomBidIncrement: z.number().int().min(1).max(1000000).default(1),
    }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const user = context.user;
        const { computePool, requiredPoolSize } = await import("@/lib/auction-engine.server");

        const masters = await db.entities.PlayerMaster.list({ limit: 5000 });
        const allMasters = masters.items || masters;
        const activeMasters = allMasters.filter((m) => m.is_archived !== true && m.is_active !== false);
        const selectedIds = new Set(data.selectedPlayerIds);
        const records = activeMasters
            .filter((m) => m.base_price != null)
            .filter((m) => data.playerSelection !== "manual" || selectedIds.has(m.id))
            .map((m) => ({
                player_key: m.player_key || m.id,
                player_id: m.player_id || m.id,
                full_name: m.full_name,
                base_price: Number(m.base_price),
                nationality: m.nationality || "",
                playing_role: m.playing_role || "",
                batting_style: m.batting_style || "",
                bowling_style: m.bowling_style || "",
                runs: m.runs ?? 0,
                highest_score: m.highest ?? 0,
                batting_average: m.batting_avg ?? 0,
                strike_rate: m.batting_sr ?? 0,
                fours: m.fours ?? 0,
                sixes: m.sixes ?? 0,
                fifties: m.fifties ?? 0,
                wickets: m.wickets ?? 0,
                economy_rate: m.economy ?? 0,
                bowling_average: m.bowling_avg ?? 0,
                bowling_strike_rate: m.bowling_sr ?? 0,
            }));

        if (!records.length) return { ok: false, error: "No available players found in the central player database. Import or select at least one player." };

        const required = requiredPoolSize(data.maxBidders, data.squadSize, data.reservePlayers);
        const scored = computePool(records).sort((a, b) => b.performance_score - a.performance_score);
        const poolRows = scored.slice(0, Math.min(scored.length, required + 40));

        const room = await db.entities.AuctionRoom.create({
            room_code: roomCode(8),
            name: data.name,
            description: data.description,
            host_user_id: user.id,
            host_name: user.full_name || user.email,
            created_by: user.id,
            created_by_username: user.email,
            created_by_display_name: user.full_name || user.email,
            created_at: new Date().toISOString(),
            deletion_status: "active",
            deleted_by: "",
            deleted_at: "",
            deletion_reason: "",
            auction_type: data.auctionType,
            visibility: data.visibility,
            status: "WAITING",
            max_bidders: data.maxBidders,
            purse_limit: data.purseLimit,
            squad_size: data.squadSize,
            reserve_players: data.reservePlayers,
            pool_size: poolRows.length,
            bid_timer_seconds: data.bidTimerSeconds,
            reset_timer_seconds: data.resetTimerSeconds,
            sealed_duration_seconds: data.sealedDurationSeconds,
            min_player_price: data.minPlayerPrice,
            auto_nominate: data.autoNominate,
            base_bid_increment: data.baseBidIncrement,
            allowed_bid_multipliers: data.allowedBidMultipliers,
            all_in_enabled: data.allInEnabled,
            countdown_extension_seconds: data.countdownExtensionSeconds,
            custom_bidding_enabled: data.customBiddingEnabled,
            flexible_custom_bidding: data.flexibleCustomBidding,
            minimum_custom_bid_increment: data.minimumCustomBidIncrement,
            participant_count: 0,
            bidder_count: 0,
            spectator_count: 0,
            current_lot_status: "idle",
            lot_seq: 0,
            sold_count: 0,
            unsold_count: 0,
            matches_played: 0,
            match_format: "T20",
            recent_bids: [],
        });

        const rows = poolRows.map((r, idx) => {
            return {
                room_id: room.id,
                player_key: r.player_key,
                player_id: r.player_id || r.player_key,
                full_name: r.full_name || r.player_key,
                nationality: r.nationality || "",
                playing_role: r.playing_role || "",
                batting_style: r.batting_style || "",
                bowling_style: r.bowling_style || "",
                base_price: r.base_price,
                performance_score: r.performance_score,
                price_tier: r.price_tier,
                batting_score: r.batting_score,
                bowling_score: r.bowling_score,
                fielding_score: r.fielding_score,
                experience_score: r.experience_score,
                recognition_score: r.recognition_score,
                matches: r.matches || 0,
                runs: r.runs || 0,
                highest_score: r.highest_score || 0,
                batting_average: r.batting_average || 0,
                strike_rate: r.strike_rate || 0,
                fours: r.fours || 0,
                sixes: r.sixes || 0,
                fifties: r.fifties || 0,
                hundreds: r.hundreds || 0,
                wickets: r.wickets || 0,
                economy_rate: r.economy_rate || 0,
                bowling_average: r.bowling_average || 0,
                bowling_strike_rate: r.bowling_strike_rate || 0,
                catches: r.catches || 0,
                stumpings: r.stumpings || 0,
                run_outs: r.run_outs || 0,
                player_of_match_awards: r.player_of_match_awards || 0,
                data_quality: r.data_quality,
                status: "available",
                nomination_order: idx + 1,
            };
        });
        for (let i = 0; i < rows.length; i += 100) {
            await db.entities.AuctionPlayerPool.bulkCreate(rows.slice(i, i + 100));
        }

        const participant = await db.entities.AuctionParticipant.create({
            room_id: room.id,
            room_code: room.room_code,
            user_id: user.id,
            user_email: user.email,
            display_name: user.full_name || user.email,
            team_name: data.teamName,
            avatar: "",
            accent: "emerald",
            is_host: true,
            participant_role: "bidder",
            is_spectator: false,
            purse_total: data.purseLimit,
            purse_spent: 0,
            purse_remaining: data.purseLimit,
            players_count: 0,
            highest_purchase: 0,
            lowest_purchase: 0,
            connection_status: "connected",
            last_seen: Date.now(),
            joined_at: new Date().toISOString(),
        });
        await db.entities.AuctionRoom.update(room.id, { participant_count: 1, bidder_count: 1, spectator_count: 0 });
        await logEvent(db, room.id, "room_created", `${data.teamName} opened the room`, data.teamName);

        return {
            ok: true,
            roomCode: room.room_code,
            roomId: room.id,
            participantId: participant.id,
            poolSize: rows.length,
            available: scored.length,
            required,
            shortfall: Math.max(0, required - rows.length),
        };
    });

export const joinRoom = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({
        roomCode: z.string().min(4).max(12),
        teamName: z.string().min(2).max(40),
        displayName: z.string().max(60).optional().default(""),
        role: z.enum(["bidder", "spectator"]).default("bidder"),
    }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const user = context.user;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "No room with that code." };
        if (room.status === "DELETED" || room.deletion_status === "deleted") return { ok: false, error: "This auction has been deleted." };
        if (!["WAITING", "READY"].includes(room.status) && data.role !== "spectator") return { ok: false, error: "This auction has already started." };

        const existing = await myParticipant(db, room, user.id);
        if (existing) {
            await db.entities.AuctionParticipant.update(existing.id, {
                connection_status: "connected",
                leave_status: "",
                participant_role: existing.is_spectator ? "spectator" : (data.role || "bidder"),
                is_spectator: existing.is_spectator,
                reconnected_at: Date.now(),
            });
            return { ok: true, roomCode: room.room_code, participantId: existing.id, rejoined: true };
        }

        if (data.role === "bidder" && (room.bidder_count || room.participant_count || 0) >= (room.max_bidders || 10)) {
            return { ok: false, error: "This room is full." };
        }
        const nextCount = (room.participant_count || 0) + 1;
        const nextBidderCount = (room.bidder_count || 0) + (data.role === "bidder" ? 1 : 0);
        const guard = await db.entities.AuctionRoom.update(room.id, {
            participant_count: nextCount,
            bidder_count: nextBidderCount,
            spectator_count: (room.spectator_count || 0) + (data.role === "spectator" ? 1 : 0),
            status: nextBidderCount >= 2 ? "READY" : room.status,
            lot_seq: (room.lot_seq || 0) + 1,
        });
        const fresh = await db.entities.AuctionRoom.get(room.id);
        if (data.role === "bidder" && (fresh.bidder_count || 0) > (room.max_bidders || 10)) {
            await db.entities.AuctionRoom.update(room.id, {
                participant_count: nextCount - 1,
                bidder_count: nextBidderCount - 1,
            });
            return { ok: false, error: "This room is full." };
        }

        const participant = await db.entities.AuctionParticipant.create({
            room_id: room.id,
            room_code: room.room_code,
            user_id: user.id,
            user_email: user.email,
            display_name: data.displayName || user.full_name || user.email,
            team_name: data.teamName,
            avatar: "",
            accent: "sky",
            is_host: false,
            participant_role: data.role,
            is_spectator: data.role === "spectator",
            purse_total: room.purse_limit,
            purse_spent: 0,
            purse_remaining: room.purse_limit,
            players_count: 0,
            highest_purchase: 0,
            lowest_purchase: 0,
            connection_status: "connected",
            last_seen: Date.now(),
            joined_at: new Date().toISOString(),
        });
        await logEvent(db, room.id, "participant_joined", `${data.teamName} joined the room`, data.teamName);
        return { ok: true, roomCode: room.room_code, participantId: participant.id };
    });

export const leaveRoom = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(codeArg)
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (room.status === "DELETED" || room.deletion_status === "deleted") return { ok: false, error: "This auction has been deleted." };
        const me = await myParticipant(db, room, context.user.id);
        if (!me) return { ok: true };
        if (me.is_host) return { ok: false, error: "The host cannot leave their own room." };
        await db.entities.AuctionParticipant.update(me.id, {
            connection_status: "disconnected",
            leave_status: "left",
            left_at: Date.now(),
        });
        if (["WAITING", "READY"].includes(room.status)) {
            const bidderCount = (room.bidder_count || room.participant_count || 1) - (me.is_spectator ? 0 : 1);
            await db.entities.AuctionRoom.update(room.id, {
                participant_count: Math.max(0, (room.participant_count || 1) - 1),
                bidder_count: Math.max(0, bidderCount),
                spectator_count: Math.max(0, (room.spectator_count || 0) - (me.is_spectator ? 1 : 0)),
                status: Math.max(0, bidderCount) < 2 ? "WAITING" : room.status,
            });
        }
        await logEvent(db, room.id, "participant_left", `${me.team_name} left the room`, me.team_name);
        return { ok: true };
    });

export const getRoomState = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({ roomCode: z.string().min(4).max(12), since: z.string().max(160).optional().default("") }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const user = context.user;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (room.status === "DELETED" || room.deletion_status === "deleted") {
            return {
                ok: false,
                deleted: true,
                error: context.user.role === "host"
                    ? "This auction has been removed by the Host."
                    : room.deleted_by_role === "host"
                        ? "This auction has been removed by the Host."
                        : "This auction has been deleted by its creator.",
                deletedByRole: room.deleted_by_role || "",
            };
        }

        const participantPage = await db.entities.AuctionParticipant.filter({ room_id: room.id }, { sort: "joined_at", limit: 20 });
        const participants = participantPage.items || participantPage;
        const me = participants.find((p) => p.user_id === user.id) || null;
        const isHost = canControlRoom(room, user);
        const isMember = !!me || isHost || user.role === "admin";

        // Presence is refreshed at most once every 45s — never on every poll.
        const now = Date.now();
        if (me && now - (me.last_seen || 0) > 45000) {
            db.entities.AuctionParticipant.update(me.id, { last_seen: now, connection_status: "connected" }).catch(() => { });
            me.last_seen = now;
        }
        participants.forEach((p) => {
            if (now - (p.last_seen || 0) > 60000) p.connection_status = "disconnected";
        });

        // Everything below only changes when the lot or a squad changes. The client
        // sends the signature it already holds, so a live-lot tick costs two reads.
        const signature = [
            room.status, room.current_lot_status, room.current_lot_key,
            room.sold_count || 0, room.unsold_count || 0, room.participant_count || 0,
            room.event_sequence || 0,
        ].join("|");
        const changed = data.since !== signature;

        let lot = null;
        let queue = null;
        let mySquad = null;
        let events = null;

        if (changed) {
            if (room.current_lot_key) {
                const lotPage = await db.entities.AuctionPlayerPool.filter(
                    { room_id: room.id, player_key: room.current_lot_key }, { limit: 1 },
                );
                lot = (lotPage.items || lotPage)[0] || null;
            }
            const squadPage = me
                ? await db.entities.TeamSquad.filter({ room_id: room.id, participant_id: me.id }, { sort: "batting_order", limit: 20 })
                : { items: [] };
            mySquad = squadPage.items || squadPage;
            const queuePage = await db.entities.AuctionPlayerPool.filter(
                { room_id: room.id, status: "available" },
                { sort: "nomination_order", limit: 8 },
            );
            queue = queuePage.items || queuePage;
            const eventPage = await db.entities.AuctionEvent.filter({ room_id: room.id }, { sort: "-created_date", limit: 15 });
            events = eventPage.items || eventPage;
        }

        const total = room.pool_size || 0;
        const sold = room.sold_count || 0;
        const unsold = room.unsold_count || 0;
        const poolStats = { available: Math.max(0, total - sold - unsold), sold, unsold, total };

        let mySealedBid = null;
        if (room.auction_type === "sealed" && room.current_lot_key && me) {
            const bidPage = await db.entities.AuctionBid.filter(
                { room_id: room.id, player_key: room.current_lot_key, bidder_id: me.id },
                { limit: 1 },
            );
            const b = (bidPage.items || bidPage)[0];
            if (b) mySealedBid = b.bid_amount;
        }
        let maxBid = me && !me.is_spectator ? 0 : null;
        if (me && !me.is_spectator && maxBid !== null) {
            const maximumCalculation = await calculateMaximumBid(db, room, me);
            maxBid = maximumCalculation.insufficientPool ? 0 : maximumCalculation.amount;
        }

        return {
            ok: true,
            serverNow: Date.now(),
            signature,
            eventSequence: room.event_sequence || 0,
            auctionVersion: room.auction_version || 0,
            lotExpired: room.status === "AUCTION_LIVE"
                && ["live", "sealed"].includes(room.current_lot_status)
                && (room.lot_ends_at || 0) <= Date.now(),
            room,
            participants,
            me,
            isHost,
            isMember,
            lot,
            queue,
            mySquad,
            events,
            poolStats,
            mySealedBid,
            nextMinBid: nextMinBid(room.current_high_bid || 0, room.current_lot_base || 0),
            maxBid,
        };
    });

export const getRoomEvents = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({
        roomCode: z.string().min(4).max(12),
        sinceSequence: z.number().int().min(0).default(0),
        limit: z.number().int().min(1).max(200).default(100),
    }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        const me = await myParticipant(db, room, context.user.id);
        const isHost = canControlRoom(room, context.user);
        if (!me && !isHost) return { ok: false, error: "You are not a member of this room." };
        const page = await db.entities.AuctionEvent.filter(
            { room_id: room.id, event_sequence: { $gt: data.sinceSequence } },
            { sort: "event_sequence", limit: data.limit },
        );
        return {
            ok: true,
            eventSequence: room.event_sequence || 0,
            auctionVersion: room.auction_version || 0,
            events: page.items || page,
        };
    });

export const startAuction = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(codeArg)
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (!canControlRoom(room, context.user)) return { ok: false, error: "Only the Host or Auction Creator can start the auction." };
        if (!["WAITING", "READY"].includes(room.status)) return { ok: false, error: "The auction already started." };
        const page = await db.entities.AuctionParticipant.filter({ room_id: room.id }, { limit: 20 });
        const bidders = (page.items || page).filter((p) => p.participant_role !== "spectator" && !p.is_spectator);
        if (bidders.length < 2) return { ok: false, error: "At least two bidders are needed." };

        const updated = await casRoom(db, room, { status: "AUCTION_LIVE" });
        if (!updated) return { ok: false, error: "Please try again." };
        await logEvent(db, room.id, "auction_started", "Auction started", context.user.full_name || "Host");

        if (room.auto_nominate) {
            const poolPage = await db.entities.AuctionPlayerPool.filter(
                { room_id: room.id, status: "available" },
                { limit: 500 },
            );
            const pool = poolPage.items || poolPage;
            for (let i = pool.length - 1; i > 0; i -= 1) {
                const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
                [pool[i], pool[j]] = [pool[j], pool[i]];
            }
            await db.entities.AuctionPlayerPool.bulkUpdate(pool.map((player, index) => ({
                id: player.id,
                nomination_order: index + 1,
                queue_status: "queued",
            })));
            const first = await nextAvailableLot(db, updated, "");
            if (first) await openLot(db, updated, first);
        }
        return { ok: true };
    });

export const nominatePlayer = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({ roomCode: z.string(), playerKey: z.string().optional().default("") }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (!canControlRoom(room, context.user)) return { ok: false, error: "Only the Host or Auction Creator can nominate players." };
        if (room.status !== "AUCTION_LIVE") return { ok: false, error: "The auction is not live." };
        if (["live", "sealed", "settling"].includes(room.current_lot_status)) {
            return { ok: false, error: "Finish the current lot first." };
        }

        let player;
        if (data.playerKey) {
            const page = await db.entities.AuctionPlayerPool.filter({ room_id: room.id, player_key: data.playerKey }, { limit: 1 });
            player = (page.items || page)[0];
            if (!player) return { ok: false, error: "Player is not in this pool." };
            if (player.status === "sold") return { ok: false, error: "That player has already been sold." };
            if (player.status === "nominated") return { ok: false, error: "That player is already nominated." };
        } else {
            player = await nextAvailableLot(db, room, "");
            if (!player) return { ok: false, error: "No players left in the pool." };
        }

        const updated = await openLot(db, room, player);
        if (!updated) return { ok: false, error: "Please try again." };
        await logEvent(db, room.id, "player_nominated", `${player.full_name} nominated at ${player.base_price}`, context.user.full_name || "Host");
        return { ok: true };
    });

export const skipOrUnsoldPlayer = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({ roomCode: z.string(), markUnsold: z.boolean().default(true) }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (!canControlRoom(room, context.user)) return { ok: false, error: "Only the Host or Auction Creator can control the player." };
        if (room.status !== "AUCTION_LIVE") return { ok: false, error: "Auction is not live." };
        if (!room.current_lot_key) return { ok: false, error: "No player is currently on the block." };
        const poolPage = await db.entities.AuctionPlayerPool.filter({ room_id: room.id, player_key: room.current_lot_key }, { limit: 1 });
        const poolPlayer = (poolPage.items || poolPage)[0];
        if (poolPlayer) await db.entities.AuctionPlayerPool.update(poolPlayer.id, { status: data.markUnsold ? "unsold" : "skipped" });
        await db.entities.AuctionRoom.update(room.id, {
            current_lot_status: "settled",
            current_lot_key: "",
            current_lot_name: "",
            current_lot_base: 0,
            current_high_bid: 0,
            current_high_bidder_id: "",
            current_high_bidder_name: "",
            lot_ends_at: 0,
            unsold_count: (room.unsold_count || 0) + (data.markUnsold ? 1 : 0),
            lot_seq: (room.lot_seq || 0) + 1,
        });
        await logEvent(db, room.id, data.markUnsold ? "player_unsold" : "player_skipped",
            data.markUnsold ? `${room.current_lot_name} marked unsold` : `${room.current_lot_name} skipped`,
            context.user.full_name || "Host");
        if (room.auto_nominate) {
            const fresh = await db.entities.AuctionRoom.get(room.id);
            const next = await nextAvailableLot(db, fresh, room.current_lot_key);
            if (next) await openLot(db, fresh, next);
        }
        return { ok: true };
    });

export const placeBid = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({
        roomCode: z.string(),
        amount: z.number().int().positive(),
        idempotencyKey: z.string().min(6).max(64),
        allIn: z.boolean().optional().default(false),
        customBid: z.boolean().optional().default(false),
    }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const user = context.user;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (room.status !== "AUCTION_LIVE" || room.current_lot_status !== "live") {
            return { ok: false, error: "Bidding is closed for this lot." };
        }
        const me = await myParticipant(db, room, user.id);
        if (!me) return { ok: false, error: "You are not bidding in this room." };
        if (me.is_spectator || me.participant_role === "spectator") {
            throw Object.assign(new Error("Spectators cannot place bids"), { status: 403, code: "SPECTATOR_BID_FORBIDDEN" });
        }
        if (me.bidder_held && Number(me.bidder_held_until || 0) > Date.now()) {
            return { ok: false, error: "Your bidding is currently held.", held: true, heldUntil: me.bidder_held_until };
        }
        if ((me.players_count || 0) >= room.squad_size) return { ok: false, error: "Your squad is full." };

        const now = Date.now();
        if (now >= (room.lot_ends_at || 0)) return { ok: false, error: "Time is up for this lot.", settle: true };
        if (room.current_high_bidder_id === me.id) return { ok: false, error: "You already hold the highest bid." };

        const maximumCalculation = await calculateMaximumBid(db, room, me);
        if (maximumCalculation.insufficientPool) return { ok: false, error: "There are not enough eligible players left to complete the mandatory squad.", insufficientPool: true };
        const cap = maximumCalculation.amount;
        if (!Number.isSafeInteger(data.amount) || data.amount < 0) {
            return { ok: false, error: "Bid amount must be a safe whole-number integer." };
        }
        if (data.amount > cap) return { ok: false, error: `You can bid at most ${cap} and still fill your squad.`, maximum: cap };

        const baseIncrement = Number(room.base_bid_increment || DEFAULTS.minPlayerPrice || 5);
        const multipliers = Array.isArray(room.allowed_bid_multipliers) ? room.allowed_bid_multipliers : [1, 2, 3, 5, 10];
        const currentBid = Number(room.current_high_bid || 0);
        if (data.allIn) {
            if (!room.all_in_enabled) return { ok: false, error: "All-In bidding is disabled for this auction." };
            if (data.amount !== cap) return { ok: false, error: `All-In must equal your maximum affordable bid of ${cap}.`, maximum: cap };
        } else if (currentBid <= 0) {
            if (data.amount < (room.current_lot_base || 0)) {
                return { ok: false, error: `Minimum bid is ${room.current_lot_base || 0}.`, minimum: room.current_lot_base || 0 };
            }
            if (data.customBid && !room.custom_bidding_enabled) {
                return { ok: false, error: "Custom bidding is disabled for this auction." };
            }
            if (data.customBid && !room.flexible_custom_bidding) {
                const validFirstBid = multipliers.some((multiplier) =>
                    data.amount === (room.current_lot_base || 0) + baseIncrement * Number(multiplier)
                );
                if (!validFirstBid) {
                    return { ok: false, error: "Custom bid must follow the configured increment and multipliers." };
                }
            }
        } else {
            const difference = data.amount - currentBid;
            const validDifference = multipliers.some((multiplier) => difference === baseIncrement * Number(multiplier));
            const minimumCustomDifference = Number(room.minimum_custom_bid_increment || 1);
            if (data.customBid) {
                if (!room.custom_bidding_enabled) return { ok: false, error: "Custom bidding is disabled for this auction." };
                if (difference < minimumCustomDifference) return { ok: false, error: `Custom bid must be at least ${minimumCustomDifference} above the current highest bid.`, minimum: currentBid + minimumCustomDifference };
                if (!room.flexible_custom_bidding && !validDifference) {
                    const options = [...new Set(multipliers.map((multiplier) => currentBid + baseIncrement * Number(multiplier)).filter((amount) => amount <= cap))];
                    return { ok: false, error: "Custom bid must follow the configured increment and multipliers.", minimum: currentBid + baseIncrement, options };
                }
            } else if (!validDifference) {
                const options = [...new Set(multipliers.map((multiplier) => currentBid + baseIncrement * Number(multiplier)).filter((amount) => amount <= cap))];
                return { ok: false, error: "Bid does not follow the configured increment.", minimum: currentBid + baseIncrement, options };
            }
        }
        const dupe = await db.entities.AuctionBid.filter({ room_id: room.id, idempotency_key: data.idempotencyKey }, { limit: 1 });
        if ((dupe.items || dupe).length) return { ok: true, duplicate: true };

        const remainingBeforeBid = (room.lot_ends_at || 0) - now;
        const endsAt = remainingBeforeBid <= 15000
            ? now + 15000
            : now + (room.reset_timer_seconds || DEFAULTS.resetTimerSeconds) * 1000;
        const recent = [...(room.recent_bids || []), { amount: data.amount, team: me.team_name, at: now }].slice(-12);
        const updated = await casRoom(db, room, {
            current_high_bid: data.amount,
            current_high_bidder_id: me.id,
            current_high_bidder_name: me.team_name,
            lot_ends_at: endsAt,
            bid_count: (room.bid_count || 0) + 1,
            recent_bids: recent,
        });
        if (!updated) return { ok: false, error: "Another bid landed first — try again." };

        // Only the bid that was leading can lose its status, so one targeted update
        // replaces a bulk write on every single bid.
        const prevPage = await db.entities.AuctionBid.filter(
            { room_id: room.id, player_key: room.current_lot_key, status: "winning" },
            { limit: 1 },
        );
        const prevBid = (prevPage.items || prevPage)[0];
        if (prevBid) await db.entities.AuctionBid.update(prevBid.id, { status: "outbid" });
        await db.entities.AuctionBid.create({
            room_id: room.id,
            player_key: room.current_lot_key,
            player_name: room.current_lot_name,
            bidder_id: me.id,
            bidder_user_id: user.id,
            bidder_name: me.display_name,
            team_name: me.team_name,
            bid_amount: data.amount,
            bid_sequence: (updated.lot_seq || 0),
            sealed: false,
            idempotency_key: data.idempotencyKey,
            status: "winning",
        });
        return { ok: true, minimum: nextMinBid(data.amount, room.current_lot_base || 0) };
    });

export const submitSealedBid = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({ roomCode: z.string(), amount: z.number().int().positive() }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const user = context.user;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (room.auction_type !== "sealed") return { ok: false, error: "This room uses open bidding." };
        if (room.status !== "AUCTION_LIVE" || room.current_lot_status !== "sealed") {
            return { ok: false, error: "The sealed window is closed." };
        }
        if (Date.now() > (room.lot_ends_at || 0)) return { ok: false, error: "The sealed window has closed.", settle: true };

        const me = await myParticipant(db, room, user.id);
        if (!me) return { ok: false, error: "You are not bidding in this room." };
        if (me.is_spectator || me.participant_role === "spectator") {
            throw Object.assign(new Error("Spectators cannot place bids"), { status: 403, code: "SPECTATOR_BID_FORBIDDEN" });
        }
        if (me.bidder_held && Number(me.bidder_held_until || 0) > Date.now()) {
            return { ok: false, error: "Your bidding is currently held.", held: true, heldUntil: me.bidder_held_until };
        }
        if ((me.players_count || 0) >= room.squad_size) return { ok: false, error: "Your squad is full." };

        const existing = await db.entities.AuctionBid.filter(
            { room_id: room.id, player_key: room.current_lot_key, bidder_id: me.id },
            { limit: 1 },
        );
        if ((existing.items || existing).length) return { ok: false, error: "You have already submitted a sealed bid for this player." };

        const minimum = room.current_lot_base || 0;
        if (data.amount < minimum) return { ok: false, error: `Bid must be at least the base price of ${minimum}.` };
        const maximumCalculation = await calculateMaximumBid(db, room, me);
        if (maximumCalculation.insufficientPool) return { ok: false, error: "There are not enough eligible players left to complete the mandatory squad.", insufficientPool: true };
        const cap = maximumCalculation.amount;
        if (data.amount > cap) return { ok: false, error: `You can bid at most ${cap}.`, maximum: cap };

        await db.entities.AuctionBid.create({
            room_id: room.id,
            player_key: room.current_lot_key,
            player_name: room.current_lot_name,
            bidder_id: me.id,
            bidder_user_id: user.id,
            bidder_name: me.display_name,
            team_name: me.team_name,
            bid_amount: data.amount,
            bid_sequence: 0,
            sealed: true,
            idempotency_key: `sealed_${room.id}_${room.current_lot_key}_${me.id}`,
            status: "active",
        });
        await db.entities.AuctionRoom.update(room.id, { sealed_bid_count: (room.sealed_bid_count || 0) + 1 });
        return { ok: true };
    });

export const settleLot = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(codeArg)
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (room.status !== "AUCTION_LIVE") return { ok: false, reason: "not_live" };
        if (!["live", "sealed"].includes(room.current_lot_status)) return { ok: false, reason: "not_open" };
        if (Date.now() < (room.lot_ends_at || 0)) return { ok: false, reason: "still_open" };

        const token = `${context.user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const locked = await casRoom(db, room, { current_lot_status: "settling", settle_token: token });
        if (!locked) return { ok: false, reason: "race" };

        const playerKey = room.current_lot_key;
        let winner = null;
        let price = 0;

        if (room.auction_type === "sealed") {
            const bidPage = await db.entities.AuctionBid.filter(
                { room_id: room.id, player_key: playerKey, sealed: true },
                { sort: "created_date", limit: 30 },
            );
            const sealedBids = (bidPage.items || bidPage).slice();
            sealedBids.sort((a, b) => (b.bid_amount - a.bid_amount) || (new Date(a.created_date) - new Date(b.created_date)));
            const participantsPage = await db.entities.AuctionParticipant.filter({ room_id: room.id }, { limit: 20 });
            const byId = new Map((participantsPage.items || participantsPage).map((p) => [p.id, p]));
            for (const bid of sealedBids) {
                const p = byId.get(bid.bidder_id);
                if (!p) continue;
                if ((p.players_count || 0) >= room.squad_size) continue;
                if ((p.purse_remaining || 0) < bid.bid_amount) continue;
                winner = p;
                price = bid.bid_amount;
                break;
            }
            const reveal = sealedBids.map((b) => ({ id: b.id, amount: b.bid_amount, team: b.team_name, won: winner ? b.bidder_id === winner.id : false }));
            await db.entities.AuctionRoom.update(room.id, { recent_bids: reveal });
            for (const b of sealedBids) {
                await db.entities.AuctionBid.update(b.id, { status: winner && b.bidder_id === winner.id ? "winning" : "lost" });
            }
        } else if (room.current_high_bidder_id && (room.current_high_bid || 0) > 0) {
            const p = await db.entities.AuctionParticipant.get(room.current_high_bidder_id);
            if (p?.room_id === room.id && (p.players_count || 0) < room.squad_size && (p.purse_remaining || 0) >= room.current_high_bid) {
                winner = p;
                price = room.current_high_bid;
            }
        }

        const patch = {
            current_lot_status: "settled",
            settle_token: "",
            current_high_bidder_id: "",
            current_high_bidder_name: "",
        };

        if (winner) {
            const remaining = winner.purse_remaining - price;
            await db.entities.AuctionParticipant.update(winner.id, {
                purse_remaining: remaining,
                purse_spent: (winner.purse_spent || 0) + price,
                players_count: (winner.players_count || 0) + 1,
                highest_purchase: Math.max(winner.highest_purchase || 0, price),
                lowest_purchase: winner.lowest_purchase ? Math.min(winner.lowest_purchase, price) : price,
            });
            const poolPage = await db.entities.AuctionPlayerPool.filter({ room_id: room.id, player_key: playerKey }, { limit: 1 });
            const poolRow = (poolPage.items || poolPage)[0];
            await db.entities.TeamSquad.create({
                room_id: room.id,
                participant_id: winner.id,
                user_id: winner.user_id,
                team_name: winner.team_name,
                player_key: playerKey,
                player_name: room.current_lot_name,
                playing_role: poolRow?.playing_role || "",
                nationality: poolRow?.nationality || "",
                purchase_price: price,
                performance_score: 0,
                batting_order: (winner.players_count || 0) + 1,
                is_captain: false,
                is_keeper: false,
            });
            await db.entities.AuctionPlayerSnapshot.create({
                room_id: room.id,
                player_key: playerKey,
                player_name: room.current_lot_name,
                base_price: room.current_lot_base,
                sold_price: price,
                winning_participant_id: winner.id,
                winning_team_name: winner.team_name,
                snapshot: poolRow ? { ...poolRow } : {},
            });
            await db.entities.AuctionPurseTransaction.create({
                room_id: room.id,
                participant_id: winner.id,
                player_key: playerKey,
                transaction_type: "purchase",
                amount: price,
                purse_before: winner.purse_remaining,
                purse_after: remaining,
            });
            if (poolRow) {
                await db.entities.AuctionPlayerPool.update(poolRow.id, {
                    status: "sold", sold_to: winner.id, sold_to_team: winner.team_name, sold_price: price,
                });
            }
            Object.assign(patch, {
                last_sold_key: playerKey, last_sold_name: room.current_lot_name,
                last_sold_price: price, last_sold_to: winner.team_name,
                sold_count: (room.sold_count || 0) + 1,
            });
            await logEvent(db, room.id, "player_sold", `${room.current_lot_name} sold to ${winner.team_name} for ${price}`, winner.team_name);
        } else {
            const poolPage = await db.entities.AuctionPlayerPool.filter({ room_id: room.id, player_key: playerKey }, { limit: 1 });
            const poolRow = (poolPage.items || poolPage)[0];
            if (poolRow) await db.entities.AuctionPlayerPool.update(poolRow.id, { status: "unsold" });
            patch.unsold_count = (room.unsold_count || 0) + 1;
            await logEvent(db, room.id, "player_unsold", `${room.current_lot_name} went unsold`, "Auctioneer");
        }

        await db.entities.AuctionRoom.update(room.id, { ...patch, lot_seq: (locked.lot_seq || 0) + 1 });
        const settled = await db.entities.AuctionRoom.get(room.id);

        // auto-nominate the next lot while teams still need players
        if (settled.auto_nominate && settled.status === "AUCTION_LIVE") {
            const participantsPage = await db.entities.AuctionParticipant.filter({ room_id: room.id }, { limit: 20 });
            const teams = participantsPage.items || participantsPage;
            const stillBuying = teams.some((t) =>
                !t.is_spectator
                && t.participant_role !== "spectator"
                && (t.players_count || 0) < room.squad_size,
            );
            if (stillBuying) {
                const next = await nextAvailableLot(db, settled, playerKey);
                if (next) await openLot(db, settled, next);
            }
        }
        return { ok: true, soldTo: winner?.team_name || null, price };
    });

export const setBidderHold = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({
        roomCode: z.string(),
        participantId: z.string(),
        held: z.boolean(),
        reason: z.string().max(300).optional().default(""),
    }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (!canControlRoom(room, context.user)) return { ok: false, error: "Only the Host or Auction Creator can hold bidders." };
        const participant = await db.entities.AuctionParticipant.get(data.participantId);
        if (!participant || participant.room_id !== room.id) return { ok: false, error: "Participant not found." };
        if (participant.is_spectator || participant.participant_role === "spectator") {
            return { ok: false, error: "Spectators cannot be bidder-held." };
        }
        await db.entities.AuctionParticipant.update(participant.id, {
            bidder_held: data.held,
            hold_reason: data.held ? data.reason : "",
            hold_changed_at: Date.now(),
            bidder_held_until: data.held ? Date.now() + 15000 : 0,
        });
        await db.entities.AuctionRoom.update(room.id, {
            hold_count: data.held
                ? Number(room.hold_count || 0) + 1
                : Math.max(0, Number(room.hold_count || 0) - 1),
            auction_version: Number(room.auction_version || 0) + 1,
        });
        await logEvent(db, room.id, data.held ? "bidder_held" : "bidder_unheld",
            data.held ? `${participant.team_name} bidding held${data.reason ? `: ${data.reason}` : ""}` : `${participant.team_name} bidding resumed`,
            context.user.full_name || "Host");
        return { ok: true };
    });

export const pauseAuction = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(codeArg)
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (!canControlRoom(room, context.user)) return { ok: false, error: "Only the Host or Auction Creator can pause the auction." };
        if (room.status !== "AUCTION_LIVE") return { ok: false, error: "Auction is not live." };
        const remaining = Math.max(0, (room.lot_ends_at || 0) - Date.now());
        await db.entities.AuctionRoom.update(room.id, {
            status: "AUCTION_PAUSED", paused_at: Date.now(), lot_ends_at: 0,
            recent_bids: room.recent_bids, paused_remaining: remaining,
        });
        await logEvent(db, room.id, "auction_paused", "Auction paused", "Host");
        return { ok: true };
    });

export const resumeAuction = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(codeArg)
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (!canControlRoom(room, context.user)) return { ok: false, error: "Only the Host or Auction Creator can resume the auction." };
        if (room.status !== "AUCTION_PAUSED") return { ok: false, error: "Auction is not paused." };
        await db.entities.AuctionRoom.update(room.id, {
            status: "AUCTION_LIVE",
            lot_ends_at: Date.now() + (room.paused_remaining || 5000),
            paused_remaining: 0,
        });
        await logEvent(db, room.id, "auction_resumed", "Auction resumed", "Host");
        return { ok: true };
    });

export const overrideBasePrice = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({ roomCode: z.string(), playerKey: z.string(), basePrice: z.number().min(1).max(10000) }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (!canControlRoom(room, context.user)) return { ok: false, error: "Only the Host or Auction Creator can change base prices." };
        if (!["WAITING", "READY"].includes(room.status)) return { ok: false, error: "Prices are locked once the auction starts." };
        const page = await db.entities.AuctionPlayerPool.filter({ room_id: room.id, player_key: data.playerKey }, { limit: 1 });
        const row = (page.items || page)[0];
        if (!row) return { ok: false, error: "Player not in pool." };
        await db.entities.AuctionPlayerPool.update(row.id, { base_price: data.basePrice, is_override: true, price_tier: priceTier(row.performance_score) });
        await logEvent(db, room.id, "base_price_override", `${row.full_name} base price set to ${data.basePrice}`, context.user.full_name || "Host");
        return { ok: true };
    });

export const finalizeAuction = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(codeArg)
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (!canControlRoom(room, context.user)) return { ok: false, error: "Only the Host or Auction Creator can finalize the auction." };
        if (!["AUCTION_LIVE", "AUCTION_PAUSED"].includes(room.status)) return { ok: false, error: "Auction is not running." };
        const page = await db.entities.AuctionParticipant.filter({ room_id: room.id }, { limit: 20 });
        const teams = (page.items || page).filter((participant) =>
            !participant.is_spectator
            && participant.participant_role !== "spectator",
        );
        const short = teams.filter((t) => (t.players_count || 0) < room.squad_size);
        if (short.length) {
            return { ok: false, error: `${short.length} team(s) still need players: ${short.map((t) => t.team_name).join(", ")}`, short: short.map((t) => t.team_name) };
        }
        await db.entities.AuctionRoom.update(room.id, {
            status: "AUCTION_COMPLETED", current_lot_status: "idle", current_lot_key: "", lot_ends_at: 0,
        });
        const squadPage = await db.entities.TeamSquad.filter({ room_id: room.id }, { limit: 300 });
        const bidsPage = await db.entities.AuctionBid.filter({ room_id: room.id }, { limit: 500 });
        const totalSpent = teams.reduce((sum, team) => sum + Number(team.purse_spent || 0), 0);
        const totalRemaining = teams.reduce((sum, team) => sum + Number(team.purse_remaining || 0), 0);
        await db.entities.AuctionResult.create({
            room_id: room.id,
            room_code: room.room_code,
            auction_name: room.name,
            completed_at: new Date().toISOString(),
            participant_count: teams.length,
            spectator_count: (page.items || page).filter((participant) => participant.is_spectator || participant.participant_role === "spectator").length,
            total_sold: room.sold_count || 0,
            total_unsold: room.unsold_count || 0,
            total_spent: totalSpent,
            total_remaining_purse: totalRemaining,
            participants: teams.map((team) => ({
                participant_id: team.id,
                participant_name: team.display_name || team.team_name,
                starting_purse: team.purse_total,
                spent: team.purse_spent,
                remaining: team.purse_remaining,
                squad: (squadPage.items || squadPage).filter((player) => player.participant_id === team.id),
            })),
            bids: bidsPage.items || bidsPage,
        });
        await logEvent(db, room.id, "auction_completed", "All squads complete — auction locked", "Host");
        return { ok: true };
    });

export const setLineup = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({
        roomCode: z.string(),
        orderedKeys: z.array(z.string()).min(1).max(15),
        captainKey: z.string().optional().default(""),
        keeperKey: z.string().optional().default(""),
    }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        const me = await myParticipant(db, room, context.user.id);
        if (!me) return { ok: false, error: "You are not in this room." };
        const page = await db.entities.TeamSquad.filter({ room_id: room.id, participant_id: me.id }, { limit: 20 });
        const squad = page.items || page;
        const byKey = new Map(squad.map((s) => [s.player_key, s]));
        for (let i = 0; i < data.orderedKeys.length; i += 1) {
            const row = byKey.get(data.orderedKeys[i]);
            if (!row) continue;
            await db.entities.TeamSquad.update(row.id, {
                batting_order: i + 1,
                is_captain: row.player_key === data.captainKey,
                is_keeper: row.player_key === data.keeperKey,
            });
        }
        return { ok: true };
    });

export const simulateRoomMatch = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({
        roomCode: z.string(),
        teamAId: z.string(),
        teamBId: z.string(),
        format: z.enum(["T10", "T20", "ODI"]).default("T20"),
    }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (!canControlRoom(room, context.user)) return { ok: false, error: "Only the Host or Auction Creator can run the simulation." };
        if (!["AUCTION_COMPLETED", "MATCH_SIMULATION", "COMPLETED"].includes(room.status)) {
            return { ok: false, error: "Finish the auction before simulating matches." };
        }
        if (data.teamAId === data.teamBId) return { ok: false, error: "Pick two different teams." };

        const teamsPage = await db.entities.AuctionParticipant.filter({ room_id: room.id }, { limit: 20 });
        const teams = (teamsPage.items || teamsPage).filter((participant) =>
            !participant.is_spectator
            && participant.participant_role !== "spectator",
        );
        const teamA = teams.find((t) => t.id === data.teamAId);
        const teamB = teams.find((t) => t.id === data.teamBId);
        if (!teamA || !teamB) return { ok: false, error: "Team not found." };

        const squadPage = await db.entities.TeamSquad.filter({ room_id: room.id }, { limit: 200 });
        const allSquad = squadPage.items || squadPage;
        const squadA = allSquad.filter((s) => s.participant_id === teamA.id);
        const squadB = allSquad.filter((s) => s.participant_id === teamB.id);
        if (squadA.length !== room.squad_size || squadB.length !== room.squad_size) {
            return { ok: false, error: `Both teams need exactly ${room.squad_size} players.` };
        }

        const poolPage = await db.entities.AuctionPlayerPool.filter({ room_id: room.id }, { limit: 400 });
        const pool = {};
        (poolPage.items || poolPage).forEach((p) => { pool[p.player_key] = p; });
        const { simulateMatch } = await import("@/lib/match-sim.server");
        const { FANTASY_DEFAULTS } = await import("@/lib/auction-engine.server");

        const existing = await db.entities.Match.filter({ room_id: room.id }, { limit: 100 });
        const matchNumber = ((existing.items || existing).length || 0) + 1;
        const seed = Math.floor(Math.random() * 1_000_000_000);

        const result = simulateMatch({ teamA, teamB, squadA, squadB, pool, format: data.format, seed, fantasy: FANTASY_DEFAULTS });

        const match = await db.entities.Match.create({
            room_id: room.id,
            match_number: matchNumber,
            format: data.format,
            overs_limit: result.oversLimit,
            team_a_id: teamA.id, team_a_name: teamA.team_name,
            team_b_id: teamB.id, team_b_name: teamB.team_name,
            batting_first_id: result.innings1.participant_id,
            status: "completed",
            innings1_runs: result.innings1.runs,
            innings1_wickets: result.innings1.wickets,
            innings1_balls: result.innings1.balls,
            innings2_runs: result.innings2.runs,
            innings2_wickets: result.innings2.wickets,
            innings2_balls: result.innings2.balls,
            target: result.innings1.runs + 1,
            result_text: result.resultText,
            winner_id: result.winnerId,
            winner_name: result.winnerName,
            is_tie: result.isTie,
            is_no_result: false,
            player_of_match_key: result.playerOfMatchKey,
            player_of_match_name: result.playerOfMatchName,
            delivery_count: result.deliveries.length,
            seed,
        });

        const deliveryRows = result.deliveries.map((d) => ({ ...d, match_id: match.id, room_id: room.id }));
        for (let i = 0; i < deliveryRows.length; i += 100) {
            await db.entities.MatchDelivery.bulkCreate(deliveryRows.slice(i, i + 100));
        }
        const perfRows = result.performances.map((p) => ({ ...p, match_id: match.id, room_id: room.id }));
        for (let i = 0; i < perfRows.length; i += 100) {
            await db.entities.MatchPlayerPerformance.bulkCreate(perfRows.slice(i, i + 100));
        }

        // points table
        const pointsPage = await db.entities.PointsTable.filter({ room_id: room.id }, { limit: 20 });
        const table = pointsPage.items || pointsPage;
        const upsert = async (team, scored, conceded, ballsFaced, ballsBowled, isAllOut, opponentAllOut, outcome) => {
            const row = table.find((r) => r.participant_id === team.id) || {
                room_id: room.id, participant_id: team.id, team_name: team.team_name,
                played: 0, wins: 0, losses: 0, ties: 0, no_results: 0, points: 0,
                runs_for: 0, balls_faced: 0, runs_against: 0, balls_bowled: 0, net_run_rate: 0,
            };
            const next = {
                played: (row.played || 0) + 1,
                wins: (row.wins || 0) + (outcome === "win" ? 1 : 0),
                losses: (row.losses || 0) + (outcome === "loss" ? 1 : 0),
                ties: (row.ties || 0) + (outcome === "tie" ? 1 : 0),
                no_results: row.no_results || 0,
                points: (row.points || 0) + (outcome === "win" ? 2 : outcome === "tie" ? 1 : 0),
                runs_for: (row.runs_for || 0) + scored,
                balls_faced: (row.balls_faced || 0) + (isAllOut ? result.oversLimit * 6 : ballsFaced),
                runs_against: (row.runs_against || 0) + conceded,
                balls_bowled: (row.balls_bowled || 0) + (opponentAllOut ? result.oversLimit * 6 : ballsBowled),
            };
            next.net_run_rate = Math.round(
                (((next.runs_for / Math.max(next.balls_faced, 1)) - (next.runs_against / Math.max(next.balls_bowled, 1))) * 6) * 1000,
            ) / 1000;
            if (row.id) await db.entities.PointsTable.update(row.id, next);
            else await db.entities.PointsTable.create({ ...row, ...next });
        };

        const i1 = result.innings1;
        const i2 = result.innings2;
        const aBattingFirst = i1.participant_id === teamA.id;
        const outcomeA = result.isTie ? "tie" : result.winnerId === teamA.id ? "win" : "loss";
        const outcomeB = result.isTie ? "tie" : result.winnerId === teamB.id ? "win" : "loss";
        await upsert(teamA, aBattingFirst ? i1.runs : i2.runs, aBattingFirst ? i2.runs : i1.runs,
            aBattingFirst ? i1.balls : i2.balls, aBattingFirst ? i2.balls : i1.balls,
            aBattingFirst ? i1.allOut : i2.allOut, aBattingFirst ? i2.allOut : i1.allOut, outcomeA);
        await upsert(teamB, aBattingFirst ? i2.runs : i1.runs, aBattingFirst ? i1.runs : i2.runs,
            aBattingFirst ? i2.balls : i1.balls, aBattingFirst ? i1.balls : i2.balls,
            aBattingFirst ? i2.allOut : i1.allOut, aBattingFirst ? i1.allOut : i2.allOut, outcomeB);

        await db.entities.AuctionRoom.update(room.id, {
            status: "MATCH_SIMULATION",
            matches_played: (room.matches_played || 0) + 1,
            match_format: data.format,
        });
        await logEvent(db, room.id, "match_completed", `Match ${matchNumber}: ${result.resultText}`, "Simulation");
        return { ok: true, matchId: match.id, matchNumber, resultText: result.resultText };
    });

export const getMatch = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({ matchId: z.string() }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const match = await db.entities.Match.get(data.matchId).catch(() => null);
        if (!match) return { ok: false, error: "Match not found." };
        const room = await db.entities.AuctionRoom.get(match.room_id).catch(() => null);
        const me = room ? await myParticipant(db, room, context.user.id) : null;
        if (!room || (!me && room.host_user_id !== context.user.id && context.user.role !== "admin")) {
            return { ok: false, error: "You are not in this room." };
        }
        const deliveriesPage = await db.entities.MatchDelivery.filter({ match_id: match.id }, { sort: "sequence", limit: 700 });
        const perfPage = await db.entities.MatchPlayerPerformance.filter({ match_id: match.id }, { limit: 30 });
        return {
            ok: true,
            serverNow: Date.now(),
            match,
            room,
            deliveries: deliveriesPage.items || deliveriesPage,
            performances: perfPage.items || perfPage,
        };
    });

export const getRoomResults = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(codeArg)
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (room.status === "DELETED" || room.deletion_status === "deleted") return { ok: false, error: "This auction has been deleted." };
        const me = await myParticipant(db, room, context.user.id);
        if (!me && room.host_user_id !== context.user.id && context.user.role !== "admin") {
            return { ok: false, error: "You are not in this room." };
        }
        const teamsPage = await db.entities.AuctionParticipant.filter({ room_id: room.id }, { sort: "joined_at", limit: 20 });
        const squadPage = await db.entities.TeamSquad.filter({ room_id: room.id }, { limit: 200 });
        const poolPage = await db.entities.AuctionPlayerPool.filter({ room_id: room.id }, { limit: 400 });
        const bidPage = await db.entities.AuctionBid.filter({ room_id: room.id }, { sort: "-created_date", limit: 500 });
        const resultPage = await db.entities.AuctionResult.filter({ room_id: room.id }, { limit: 1 });
        return {
            ok: true,
            room,
            me,
            isHost: canControlRoom(room, context.user),
            participants: teamsPage.items || teamsPage,
            squads: squadPage.items || squadPage,
            pool: poolPage.items || poolPage,
            bids: bidPage.items || bidPage,
            auctionResult: (resultPage.items || resultPage)[0] || null,
        };
    });

export const getRoomPool = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({
        roomCode: z.string(),
        status: z.string().optional().default(""),
        search: z.string().optional().default(""),
        role: z.string().optional().default(""),
        limit: z.number().min(1).max(200).default(60),
    }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        const me = await myParticipant(db, room, context.user.id);
        if (!me && room.host_user_id !== context.user.id && context.user.role !== "admin") {
            return { ok: false, error: "You are not in this room." };
        }
        const query = { room_id: room.id };
        if (data.status) query.status = data.status;
        if (data.role) query.playing_role = data.role;
        if (data.search) query.full_name = { $regex: data.search };
        const page = await db.entities.AuctionPlayerPool.filter(query, { sort: "nomination_order", limit: data.limit });
        return { ok: true, items: page.items || page };
    });

export const cancelRoom = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(codeArg)
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Room not found." };
        if (!canControlRoom(room, context.user)) {
            throw Object.assign(new Error("Forbidden"), { status: 403, code: "FORBIDDEN" });
        }
        await db.entities.AuctionRoom.update(room.id, { status: "CANCELLED", current_lot_status: "idle", lot_ends_at: 0 });
        await logEvent(db, room.id, "room_cancelled", "Room cancelled", context.user.full_name || "Admin");
        return { ok: true };
    });

export const deleteAuction = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({
        roomCode: z.string().min(4).max(12),
        reason: z.string().trim().max(500).optional().default(""),
    }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const room = await loadRoom(db, data.roomCode);
        if (!room) return { ok: false, error: "Auction not found.", status: 404 };
        if (room.deletion_status === "deleted" || room.status === "DELETED") {
            return { ok: false, error: "This auction has already been deleted.", status: 409 };
        }

        const creatorId = room.created_by || room.host_user_id;
        const isHost = ["host", "admin"].includes(context.user.role);
        const isCreator = context.user.id === creatorId;
        if (!isCreator && !isHost) {
            throw Object.assign(new Error("Forbidden"), { status: 403, code: "FORBIDDEN" });
        }

        const previousStatus = room.status;
        const deletedAt = new Date().toISOString();
        await db.entities.AuctionRoom.update(room.id, {
            status: "DELETED",
            deletion_status: "deleted",
            deleted_by: context.user.id,
            deleted_by_username: context.user.email,
            deleted_by_display_name: context.user.full_name || context.user.email,
            deleted_by_role: context.user.role,
            deleted_at: deletedAt,
            deletion_reason: data.reason,
            previous_status: previousStatus,
            current_lot_status: "idle",
            lot_ends_at: 0,
            recent_bids: [],
        });

        await db.entities.AuctionDeletionAudit.create({
            auction_id: room.id,
            auction_name: room.name,
            room_code: room.room_code,
            original_creator_id: creatorId,
            original_creator_username: room.created_by_username || room.host_name || "",
            original_creator_display_name: room.created_by_display_name || room.host_name || "",
            deleted_by: context.user.id,
            deleted_by_username: context.user.email,
            deleted_by_display_name: context.user.full_name || context.user.email,
            deleting_user_role: context.user.role,
            deleted_at: deletedAt,
            deletion_reason: data.reason,
            previous_status: previousStatus,
        });

        await logEvent(db, room.id, "auction_deleted",
            isHost
                ? `Auction removed by Host: ${room.name}`
                : `Auction deleted by its creator: ${room.name}`,
            context.user.full_name || context.user.email);

        const participants = await db.entities.AuctionParticipant.filter({ room_id: room.id }, { limit: 30 });
        for (const participant of participants.items || participants) {
            await db.entities.AuctionParticipant.update(participant.id, {
                connection_status: "disconnected",
                last_seen: Date.now(),
            });
        }
        return {
            ok: true,
            auctionId: room.id,
            deletedByRole: context.user.role,
            deletedAt,
        };
    });

export const getOperationalMetrics = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .handler(async ({ context }) => {
        if (!["host", "admin"].includes(context.user.role)) {
            throw Object.assign(new Error("Host access required"), { status: 403, code: "FORBIDDEN" });
        }
        const db = context.getDB().asServiceRole;
        const started = Date.now();
        const roomsPage = await db.entities.AuctionRoom.list({ sort: "-created_date", limit: 500 });
        const rooms = (roomsPage.items || roomsPage).filter((room) => room.deletion_status !== "deleted" && room.status !== "DELETED");
        const activeRooms = rooms.filter((room) => ["AUCTION_LIVE", "AUCTION_PAUSED", "WAITING", "READY"].includes(room.status));
        const roomIds = activeRooms.map((room) => room.id);
        const participants = roomIds.length
            ? await db.entities.AuctionParticipant.filter({ room_id: { $in: roomIds } }, { limit: 10000 })
            : { items: [] };
        const rows = participants.items || participants;
        const now = Date.now();
        const connected = rows.filter((participant) =>
            participant.connection_status === "connected"
            && (!participant.last_seen || now - Number(participant.last_seen) < 90000),
        );
        const bidders = connected.filter((participant) => !participant.is_spectator && participant.participant_role !== "spectator");
        const spectators = connected.filter((participant) => participant.is_spectator || participant.participant_role === "spectator");
        const dbLatencyMs = Date.now() - started;
        return {
            ok: true,
            sampledAt: new Date().toISOString(),
            activeAuctionRooms: activeRooms.length,
            activeBidders: bidders.length,
            activeSpectators: spectators.length,
            connectedClients: connected.length,
            reconnectingClients: 0,
            dbLatencyMs,
            databaseConnectionPoolUsage: null,
            cpuUsagePercent: null,
            memoryUsagePercent: null,
            eventQueueDepth: 0,
            broadcastLatencyMs: null,
            bidAcceptanceLatencyMs: null,
            messageThroughputPerSecond: null,
            errorRatePercent: null,
            reconnectionRatePerMinute: null,
            limitations: "CPU, memory, WebSocket client counts and queue depth require a production observability adapter.",
        };
    });

export const getAuctionDeletionHistory = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .handler(async ({ context }) => {
        if (!["host", "admin"].includes(context.user.role)) {
            throw Object.assign(new Error("Host access required"), { status: 403, code: "FORBIDDEN" });
        }
        const db = context.getDB().asServiceRole;
        const page = await db.entities.AuctionDeletionAudit.list({ sort: "-created_date", limit: 500 });
        return { ok: true, history: page.items || page };
    });

export const previewPool = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({
        playerSelection: z.enum(["all", "manual"]).default("all"),
        selectedPlayerIds: z.array(z.string()).default([]),
    }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const page = await db.entities.PlayerMaster.list({ limit: 5000 });
        const selected = new Set(data.selectedPlayerIds);
        const records = (page.items || page).filter((player) =>
            player.is_archived !== true
            && player.is_active !== false
            && player.base_price != null
            && (data.playerSelection !== "manual" || selected.has(player.id)),
        );
        return { ok: true, count: records.length };
    });

export const getMyDashboard = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .handler(async ({ context }) => {
        const db = context.getDB().asServiceRole;
        const user = context.user;
        const minePage = await db.entities.AuctionParticipant.filter({ user_id: user.id }, { limit: 100 });
        const mine = minePage.items || minePage;
        const hostedPage = await db.entities.AuctionRoom.filter({ host_user_id: user.id }, { limit: 100 });
        const hosted = hostedPage.items || hostedPage;

        const roomIds = [...new Set([...mine.map((m) => m.room_id), ...hosted.map((r) => r.id)])];
        const rooms = (await Promise.all(roomIds.map((id) => db.entities.AuctionRoom.get(id).catch(() => null))))
            .filter((room) => room && room.deletion_status !== "deleted" && room.status !== "DELETED");
        const byRoom = new Map(mine.map((m) => [m.room_id, m]));

        const myParticipantIds = mine.map((m) => m.id);
        const points = myParticipantIds.length
            ? ((await db.entities.PointsTable.filter({ participant_id: { $in: myParticipantIds } }, { limit: 200 })).items || [])
            : [];
        const squads = myParticipantIds.length
            ? ((await db.entities.TeamSquad.filter({ participant_id: { $in: myParticipantIds } }, { limit: 400 })).items || [])
            : [];
        const events = roomIds.length
            ? ((await db.entities.AuctionEvent.filter({ room_id: { $in: roomIds } }, { sort: "-created_date", limit: 12 })).items || [])
            : [];

        const wins = points.reduce((a, p) => a + (p.wins || 0), 0);
        const losses = points.reduce((a, p) => a + (p.losses || 0), 0);
        const best = points.slice().sort((a, b) => (b.wins || 0) - (a.wins || 0))[0] || null;
        const priciest = squads.slice().sort((a, b) => (b.purchase_price || 0) - (a.purchase_price || 0))[0] || null;
        const purseSpent = mine.reduce((a, m) => a + (m.purse_spent || 0), 0);

        return {
            ok: true,
            rooms: rooms
                .map((r) => ({ ...r, me: byRoom.get(r.id) || null }))
                .sort((a, b) => new Date(b.created_date) - new Date(a.created_date)),
            stats: {
                auctions: rooms.length,
                active: rooms.filter((r) => ["WAITING", "READY", "AUCTION_LIVE", "AUCTION_PAUSED"].includes(r.status)).length,
                completed: rooms.filter((r) => ["AUCTION_COMPLETED", "MATCH_SIMULATION", "COMPLETED"].includes(r.status)).length,
                matches: rooms.reduce((a, r) => a + (r.matches_played || 0), 0),
                wins, losses,
                bestTeam: best?.team_name || "—",
                highestPurchase: mine.reduce((a, m) => Math.max(a, m.highest_purchase || 0), 0),
                mostValuable: priciest ? { name: priciest.player_name, price: priciest.purchase_price } : null,
                purseSpent,
                squadsBuilt: mine.reduce((a, m) => a + (m.players_count || 0), 0),
            },
            events,
        };
    });

export const browseRooms = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({ scope: z.enum(["mine", "public", "completed"]).default("public") }))
    .handler(async ({ data, context }) => {
        const db = context.getDB().asServiceRole;
        const user = context.user;
        if (data.scope === "public") {
            const page = await db.entities.AuctionRoom.filter(
                { visibility: "public", status: { $in: ["WAITING", "READY"] } },
                { sort: "-created_date", limit: 30 },
            );
            const rooms = (page.items || page).filter((room) => room.deletion_status !== "deleted" && room.status !== "DELETED");
            const ids = rooms.map((r) => r.id);
            const participants = ids.length
                ? ((await db.entities.AuctionParticipant.filter({ room_id: { $in: ids } }, { limit: 300 })).items || [])
                : [];
            return {
                ok: true,
                rooms: rooms.map((r) => ({
                    ...r,
                    joined: participants.filter((p) => p.room_id === r.id).length,
                    isMine: participants.some((p) => p.room_id === r.id && p.user_id === user.id),
                        canDelete: ["host", "admin"].includes(user.role) || (r.created_by || r.host_user_id) === user.id,
                })),
            };
        }
        const minePage = await db.entities.AuctionParticipant.filter({ user_id: user.id }, { limit: 100 });
        const mine = minePage.items || minePage;
        const hostedPage = await db.entities.AuctionRoom.filter({ host_user_id: user.id }, { limit: 100 });
        const hosted = hostedPage.items || hostedPage;
        const roomIds = [...new Set([...mine.map((m) => m.room_id), ...hosted.map((r) => r.id)])];
        const rooms = (await Promise.all(roomIds.map((id) => db.entities.AuctionRoom.get(id).catch(() => null)))).filter(Boolean);
        const byRoom = new Map(mine.map((m) => [m.room_id, m]));
        const wanted = data.scope === "completed"
            ? ["AUCTION_COMPLETED", "MATCH_SIMULATION", "COMPLETED"]
            : ["WAITING", "READY", "AUCTION_LIVE", "AUCTION_PAUSED"];
        return {
            ok: true,
            rooms: rooms
                .filter((r) => wanted.includes(r.status))
                .filter((r) => r.deletion_status !== "deleted" && r.status !== "DELETED")
                .map((r) => ({
                    ...r,
                    me: byRoom.get(r.id) || null,
                    canDelete: ["host", "admin"].includes(user.role) || (r.created_by || r.host_user_id) === user.id,
                }))
                .sort((a, b) => new Date(b.created_date) - new Date(a.created_date)),
        };
    });