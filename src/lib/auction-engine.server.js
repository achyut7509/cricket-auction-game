// Pure auction maths: performance percentiles, base prices, purse rules.
// Server-only module — never imported by client components.

export const ROLES = ["Batter", "Bowler", "All-rounder", "Wicketkeeper"];

export const DEFAULTS = {
    maxBidders: 10,
    squadSize: 11,
    reservePlayers: 30,
    purseLimit: 1000,
    bidTimerSeconds: 20,
    resetTimerSeconds: 10,
    sealedDurationSeconds: 30,
    minPlayerPrice: 20,
    minBasePrice: 20,
    maxBasePrice: 200,
};

export const FANTASY_DEFAULTS = {
    run: 1, four: 1, six: 2, fifty: 8, hundred: 16, duck: -2,
    wicket: 25, bowledLbw: 8, threeWicket: 4, fourWicket: 8, fiveWicket: 16, maiden: 12,
    catch: 8, stumping: 12, runOut: 12, playerOfMatch: 10,
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const round5 = (v) => Math.round(v / 5) * 5;

export function priceTier(score) {
    if (score >= 90) return "Elite";
    if (score >= 75) return "Premium";
    if (score >= 60) return "Strong";
    if (score >= 40) return "Standard";
    return "Development";
}

export function bidIncrement(current) {
    if (current < 100) return 5;
    if (current < 200) return 10;
    if (current < 400) return 20;
    return 25;
}

export function nextMinBid(currentBid, basePrice) {
    return currentBid > 0 ? currentBid + bidIncrement(currentBid) : basePrice;
}

/** Highest amount a team may spend and still afford to fill its remaining slots. */
export function maxBidAllowed({ purseRemaining, squadSize, playersCount, minPlayerPrice }) {
    const slotsAfter = Math.max(0, squadSize - playersCount - 1);
    return Math.max(0, Math.floor(purseRemaining - slotsAfter * minPlayerPrice));
}

export function roomCode(length = 8) {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = "";
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i += 1) out += alphabet[bytes[i] % alphabet.length];
    return out;
}

function percentileMap(records, get, lowerBetter = false) {
    const pairs = records
        .map((r) => [r.player_key, get(r)])
        .filter(([, v]) => v != null && Number.isFinite(v));
    const values = pairs.map(([, v]) => v);
    const map = new Map();
    if (!values.length) return map;
    for (const [key, v] of pairs) {
        let below = 0;
        let equal = 0;
        for (const x of values) {
            if (lowerBetter ? x > v : x < v) below += 1;
            else if (x === v) equal += 1;
        }
        map.set(key, ((below + equal * 0.5) / values.length) * 100);
    }
    return map;
}

const WEIGHTS = {
    batting: { runs: 0.28, batting_average: 0.18, strike_rate: 0.18, highest_score: 0.08, boundary_rate: 0.13, milestone_rate: 0.15 },
    bowling: { wickets: 0.3, bowling_average: 0.2, economy_rate: 0.2, bowling_strike_rate: 0.15, hauls: 0.1, maidens: 0.05 },
    fielding: { catch_rate: 0.45, stumping_rate: 0.3, runout_rate: 0.25 },
    experience: { matches: 0.7, seasons: 0.3 },
    recognition: { pom_rate: 0.7, pom_total: 0.3 },
};

const ROLE_WEIGHTS = {
    Batter: { batting: 0.55, bowling: 0.15, fielding: 0.1, experience: 0.1, recognition: 0.1 },
    Bowler: { batting: 0.15, bowling: 0.55, fielding: 0.1, experience: 0.1, recognition: 0.1 },
    "All-rounder": { batting: 0.35, bowling: 0.35, fielding: 0.1, experience: 0.1, recognition: 0.1 },
    Wicketkeeper: { batting: 0.4, bowling: 0.05, fielding: 0.25, experience: 0.15, recognition: 0.15 },
};

function weightedComponent(pcts, weights) {
    let total = 0;
    let used = 0;
    let missing = 0;
    for (const [metric, w] of Object.entries(weights)) {
        const p = pcts[metric];
        if (p == null) { missing += 1; continue; }
        total += p * w;
        used += w;
    }
    if (!used) return { score: 0, coverage: 0 };
    return { score: total / used, coverage: used };
}

/**
 * Returns rows ready to persist on the room's player pool.
 */
export function computePool(records, { minBasePrice = DEFAULTS.minBasePrice, maxBasePrice = DEFAULTS.maxBasePrice } = {}) {
    const prepared = records.map((r) => {
        const matches = num(r.matches) || 0;
        const per = Math.max(matches, 1);
        const ballsFaced = num(r.balls_faced) || 0;
        return {
            ...r,
            _matches: matches,
            boundary_rate: ballsFaced > 0
                ? ((num(r.fours) || 0) * 4 + (num(r.sixes) || 0) * 6) / ballsFaced * 100
                : null,
            milestone_rate: matches > 0 ? ((num(r.fifties) || 0) + (num(r.hundreds) || 0)) / per : null,
            hauls: (num(r.four_wicket_hauls) || 0) + (num(r.five_wicket_hauls) || 0),
            catch_rate: matches > 0 ? (num(r.catches) || 0) / per : null,
            stumping_rate: matches > 0 ? (num(r.stumpings) || 0) / per : null,
            runout_rate: matches > 0 ? (num(r.run_outs) || 0) / per : null,
            pom_rate: matches > 0 ? (num(r.player_of_match_awards) || 0) / per : null,
            pom_total: num(r.player_of_match_awards),
            seasons: num(r.seasons_played_count),
        };
    });

    const pct = {
        runs: percentileMap(prepared, (r) => num(r.runs)),
        batting_average: percentileMap(prepared, (r) => num(r.batting_average)),
        strike_rate: percentileMap(prepared, (r) => num(r.strike_rate)),
        highest_score: percentileMap(prepared, (r) => num(r.highest_score)),
        boundary_rate: percentileMap(prepared, (r) => num(r.boundary_rate)),
        milestone_rate: percentileMap(prepared, (r) => num(r.milestone_rate)),
        wickets: percentileMap(prepared, (r) => num(r.wickets)),
        bowling_average: percentileMap(prepared, (r) => num(r.bowling_average), true),
        economy_rate: percentileMap(prepared, (r) => num(r.economy_rate), true),
        bowling_strike_rate: percentileMap(prepared, (r) => num(r.bowling_strike_rate), true),
        hauls: percentileMap(prepared, (r) => num(r.hauls)),
        maidens: percentileMap(prepared, (r) => num(r.maidens)),
        catch_rate: percentileMap(prepared, (r) => num(r.catch_rate)),
        stumping_rate: percentileMap(prepared, (r) => num(r.stumping_rate)),
        runout_rate: percentileMap(prepared, (r) => num(r.runout_rate)),
        matches: percentileMap(prepared, (r) => num(r.matches)),
        seasons: percentileMap(prepared, (r) => num(r.seasons)),
        pom_rate: percentileMap(prepared, (r) => num(r.pom_rate)),
        pom_total: percentileMap(prepared, (r) => num(r.pom_total)),
    };

    const multiplier = (maxBasePrice - minBasePrice) / 100;

    return prepared.map((source) => {
        const { id: _recordId, ...r } = source;
        const pick = (group) => Object.fromEntries(Object.keys(WEIGHTS[group]).map((m) => [m, pct[m].get(r.player_key) ?? null]));
        const batting = weightedComponent(pick("batting"), WEIGHTS.batting);
        const bowling = weightedComponent(pick("bowling"), WEIGHTS.bowling);
        const fielding = weightedComponent(pick("fielding"), WEIGHTS.fielding);
        const experience = weightedComponent(pick("experience"), WEIGHTS.experience);
        const recognition = weightedComponent(pick("recognition"), WEIGHTS.recognition);

        const role = ROLE_WEIGHTS[r.playing_role] ? r.playing_role : "All-rounder";
        const rw = ROLE_WEIGHTS[role];
        const score =
            batting.score * rw.batting +
            bowling.score * rw.bowling +
            fielding.score * rw.fielding +
            experience.score * rw.experience +
            recognition.score * rw.recognition;

        const coverage = (batting.coverage + bowling.coverage + fielding.coverage + experience.coverage + recognition.coverage) / 5;
        const performance = Math.round(clamp(score, 0, 100) * 10) / 10;
        const basePrice = round5(minBasePrice + performance * multiplier);

        return {
            ...r,
            performance_score: performance,
            batting_score: Math.round(batting.score * 10) / 10,
            bowling_score: Math.round(bowling.score * 10) / 10,
            fielding_score: Math.round(fielding.score * 10) / 10,
            experience_score: Math.round(experience.score * 10) / 10,
            recognition_score: Math.round(recognition.score * 10) / 10,
            price_tier: priceTier(performance),
            // Respect an explicitly imported/host-managed base price. Only derive
            // a price for legacy statistics rows that do not carry one.
            base_price: r.base_price != null && Number.isFinite(Number(r.base_price))
                ? Number(r.base_price)
                : Math.max(minBasePrice, Math.min(maxBasePrice, basePrice)),
            data_quality: coverage >= 0.85 ? "complete" : coverage >= 0.6 ? "partial" : "sparse",
            role_used: role,
        };
    });
}

export function requiredPoolSize(bidders, squadSize, reserve) {
    return bidders * squadSize + reserve;
}

export function formatCredits(v) {
    const n = Number(v || 0);
    return n.toLocaleString("en-US");
}