import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";

async function requireAdmin(context) {
    if (context.user.role !== "admin") {
        throw Object.assign(new Error("Administrator access required"), { status: 403 });
    }
    return context.user;
}

async function requirePlayerManager(context) {
    if (context.user.role !== "admin" && context.user.role !== "host") {
        throw Object.assign(new Error("Player management access required"), { status: 403 });
    }
    return context.user;
}

export const deletePlayer = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({ playerKey: z.string() }))
    .handler(async ({ data, context }) => {
        await requirePlayerManager(context);
        const db = context.getDB().asServiceRole;
        const page = await db.entities.PlayerMaster.filter({ player_key: data.playerKey }, { limit: 1 });
        const player = (page.items || page)[0];
        if (!player) return { ok: false, error: "Player not found." };
        await db.entities.PlayerMaster.update(player.id, {
            is_archived: true, is_active: false, archived_at: new Date().toISOString(),
        });
        return { ok: true, archived: true };
    });

export const updatePlayerMeta = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({
        playerKey: z.string(),
        full_name: z.string().min(2).max(80),
        nationality: z.string().max(60).default(""),
        playing_role: z.string().max(40).default(""),
        batting_style: z.string().max(40).default(""),
        bowling_style: z.string().max(40).default(""),
        image_url: z.string().max(500).default(""),
    }))
    .handler(async ({ data, context }) => {
        await requireAdmin(context);
        const db = context.getDB().asServiceRole;
        const page = await db.entities.PlayerMaster.filter({ player_key: data.playerKey }, { limit: 1 });
        const row = (page.items || page)[0];
        if (!row) return { ok: false, error: "Player not found." };
        await db.entities.PlayerMaster.update(row.id, {
            full_name: data.full_name, nationality: data.nationality, playing_role: data.playing_role,
            batting_style: data.batting_style, bowling_style: data.bowling_style, image_url: data.image_url,
        });
        return { ok: true };
    });

export const saveConfig = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .validator(z.object({
        purse_limit: z.number().min(100).max(100000),
        squad_size: z.number().min(5).max(15),
        reserve_players: z.number().min(0).max(200),
        max_bidders: z.number().min(2).max(10),
        bid_timer_seconds: z.number().min(5).max(120),
        reset_timer_seconds: z.number().min(3).max(120),
        sealed_duration_seconds: z.number().min(5).max(300),
        min_player_price: z.number().min(1).max(500),
        min_base_price: z.number().min(1).max(1000),
        max_base_price: z.number().min(10).max(5000),
        points_win: z.number().min(0).max(10),
        points_tie: z.number().min(0).max(10),
        points_loss: z.number().min(0).max(10),
    }))
    .handler(async ({ data, context }) => {
        await requireAdmin(context);
        const db = context.getDB().asServiceRole;
        const { FANTASY_DEFAULTS } = await import("@/lib/auction-engine.server");
        const page = await db.entities.PlatformConfig.filter({ config_key: "defaults" }, { limit: 1 });
        const row = (page.items || page)[0];
        if (row) await db.entities.PlatformConfig.update(row.id, { ...data, fantasy_rules: FANTASY_DEFAULTS });
        else await db.entities.PlatformConfig.create({ config_key: "defaults", ...data, fantasy_rules: FANTASY_DEFAULTS });
        return { ok: true };
    });

export const getConfig = createServerFn({ method: "POST" })
    .middleware([requireUser])
    .handler(async ({ context }) => {
        const db = context.getDB().asServiceRole;
        const { DEFAULTS, FANTASY_DEFAULTS } = await import("@/lib/auction-engine.server");
        const page = await db.entities.PlatformConfig.filter({ config_key: "defaults" }, { limit: 1 });
        const row = (page.items || page)[0] || {};
        return {
            ok: true,
            config: {
                purse_limit: row.purse_limit ?? DEFAULTS.purseLimit,
                squad_size: row.squad_size ?? DEFAULTS.squadSize,
                reserve_players: row.reserve_players ?? DEFAULTS.reservePlayers,
                max_bidders: row.max_bidders ?? DEFAULTS.maxBidders,
                bid_timer_seconds: row.bid_timer_seconds ?? DEFAULTS.bidTimerSeconds,
                reset_timer_seconds: row.reset_timer_seconds ?? DEFAULTS.resetTimerSeconds,
                sealed_duration_seconds: row.sealed_duration_seconds ?? DEFAULTS.sealedDurationSeconds,
                min_player_price: row.min_player_price ?? DEFAULTS.minPlayerPrice,
                min_base_price: row.min_base_price ?? DEFAULTS.minBasePrice,
                max_base_price: row.max_base_price ?? DEFAULTS.maxBasePrice,
                points_win: row.points_win ?? 2,
                points_tie: row.points_tie ?? 1,
                points_loss: row.points_loss ?? 0,
                fantasy_rules: row.fantasy_rules || FANTASY_DEFAULTS,
            },
        };
    });