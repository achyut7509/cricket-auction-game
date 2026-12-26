// Ball-by-ball cricket simulation driven by the Host-managed player statistics.
// Deterministic per match seed so every client renders the same authoritative result.
// Server-only module.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const OVERS = { T10: 10, T20: 20, ODI: 50 };

function pick(rand, weights) {
    const total = weights.reduce((a, b) => a + b, 0);
    let r = rand() * total;
    for (let i = 0; i < weights.length; i += 1) {
        r -= weights[i];
        if (r <= 0) return i;
    }
    return weights.length - 1;
}

const ORDINARY = ["", "a sharp single", "worked into the gap for two", "squeezed away for three"];

function battingOrder(squad, pool) {
    const withScore = squad.map((s) => ({ ...s, pool: pool[s.player_key] || {} }));
    const explicit = withScore.every((s) => Number.isFinite(s.batting_order) && s.batting_order > 0);
    if (explicit) return withScore.sort((a, b) => a.batting_order - b.batting_order);
    return withScore.sort((a, b) => (b.pool.batting_score ?? b.performance_score ?? 0) - (a.pool.batting_score ?? a.performance_score ?? 0));
}

function bowlingAttack(squad, pool) {
    const withPool = squad.map((s) => ({ ...s, pool: pool[s.player_key] || {} }));
    const ranked = withPool
        .filter((s) => (s.pool.balls_bowled || 0) > 0 || s.playing_role === "Bowler" || s.playing_role === "All-rounder")
        .sort((a, b) => (b.pool.bowling_score ?? 0) - (a.pool.bowling_score ?? 0));
    const attack = ranked.slice(0, 6);
    if (attack.length >= 5) return attack;
    const extras = withPool
        .filter((s) => !attack.find((a) => a.player_key === s.player_key))
        .sort((a, b) => (b.performance_score ?? 0) - (a.performance_score ?? 0));
    return [...attack, ...extras].slice(0, 5);
}

/**
 * @param {object} input teamA/teamB {participant_id, team_name}, squadA/squadB arrays,
 *   pool map keyed by player_key, format, seed, fantasy rules.
 */
export function simulateMatch({ teamA, teamB, squadA, squadB, pool, format = "T20", seed, fantasy = {} }) {
    const oversLimit = OVERS[format] || 20;
    const rand = rng(seed || 1234567);
    const deliveries = [];
    const perfs = new Map();

    const side = (team, squad) => ({
        id: team.participant_id,
        name: team.team_name,
        batters: battingOrder(squad, pool).map((s) => ({
            key: s.player_key,
            name: s.player_name,
            role: s.playing_role,
            is_keeper: !!s.is_keeper,
            runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: "",
        })),
        attack: bowlingAttack(squad, pool).map((s) => ({
            key: s.player_key,
            name: s.player_name,
            balls: 0, runs: 0, wickets: 0, maidens: 0, bowledLbw: 0,
        })),
        fielders: squad.map((s) => ({ key: s.player_key, name: s.player_name, is_keeper: !!s.is_keeper })),
    });

    const A = side(teamA, squadA);
    const B = side(teamB, squadB);

    const perfFor = (playerKey, name, teamName, participantId) => {
        const id = `${participantId}:${playerKey}`;
        if (!perfs.has(id)) {
            perfs.set(id, {
                player_key: playerKey, player_name: name, team_name: teamName, participant_id: participantId,
                runs: 0, balls: 0, fours: 0, sixes: 0, is_out: false, wickets: 0, balls_bowled: 0,
                runs_conceded: 0, maidens: 0, catches: 0, stumpings: 0, run_outs: 0, bowled_lbw: 0,
            });
        }
        return perfs.get(id);
    };
    [...A.batters, ...B.batters].forEach((b) => {
        const team = A.batters.includes(b) ? A : B;
        perfFor(b.key, b.name, team.name, team.id);
    });

    const stats = (p) => pool[p.key] || {};

    function playInnings(batting, bowling, inningsNo, target) {
        let runs = 0;
        let wickets = 0;
        let legalBalls = 0;
        let striker = 0;
        let nonStriker = 1;
        let nextBatter = 2;
        let lastBowler = null;
        let overRuns = 0;
        let overWickets = 0;
        let overBowler = null;
        const oversArr = [];

        const currentOver = () => Math.floor(legalBalls / 6);
        const remainingBalls = () => oversLimit * 6 - legalBalls;
        const allOut = () => wickets >= 10 || nextBatter > 10;

        while (legalBalls < oversLimit * 6 && !allOut()) {
            if (target != null && runs >= target) break;

            // choose bowler for this over
            if (legalBalls % 6 === 0) {
                const eligible = bowling.attack.filter((b) => b.key !== lastBowler);
                const bowler = eligible.length
                    ? eligible[pick(rand, eligible.map((b) => 1 + (stats(b).wickets || 0) / 12))]
                    : bowling.attack[0];
                overBowler = bowler;
                lastBowler = bowler.key;
                overRuns = 0;
                overWickets = 0;
            }

            const batter = batting.batters[striker];
            const bStats = stats(batter);
            const wStats = stats(overBowler);
            const batterSkill = clamp((bStats.batting_average || 24) / 30, 0.45, 1.7);
            const bowlerSkill = clamp(26 / (wStats.bowling_average || 30), 0.45, 1.7);

            let aggression = clamp((bStats.strike_rate || 125) / 128, 0.6, 1.6);
            if (target != null) {
                const rrr = ((target - runs) / Math.max(remainingBalls(), 1)) * 6;
                aggression *= clamp(0.85 + (rrr - 8) / 16, 0.8, 1.85);
            }
            if (currentOver() >= oversLimit - 3) aggression *= 1.1;
            if (batter.balls < 3) aggression *= 0.92;

            const sequence = deliveries.length + 1;
            const ballInOver = (legalBalls % 6) + 1;
            const commentaryBase = {
                match_id: null, innings: inningsNo, sequence, over_number: currentOver() + 1, ball_in_over: ballInOver,
                batting_team: batting.name, batter_key: batter.key, batter_name: batter.name,
                bowler_key: overBowler.key, bowler_name: overBowler.name,
            };

            // extras first
            const extraRoll = rand();
            if (extraRoll < 0.022) {
                runs += 1; overRuns += 1; overBowler.runs += 1;
                const pf = perfFor(overBowler.key, overBowler.name, bowling.name, bowling.id);
                pf.runs_conceded += 1;
                deliveries.push({
                    ...commentaryBase, runs: 0, extras: 1, extra_type: "wide", is_legal: false, is_wicket: false,
                    commentary: `Wide down the leg side.`, score_runs: runs, score_wickets: wickets, score_balls: legalBalls
                });
                continue;
            }
            if (extraRoll < 0.030) {
                runs += 1; overRuns += 1; overBowler.runs += 1;
                const pf = perfFor(overBowler.key, overBowler.name, bowling.name, bowling.id);
                pf.runs_conceded += 1;
                deliveries.push({
                    ...commentaryBase, runs: 0, extras: 1, extra_type: "no-ball", is_legal: false, is_wicket: false,
                    commentary: `No ball, overstepped.`, score_runs: runs, score_wickets: wickets, score_balls: legalBalls
                });
                continue;
            }

            legalBalls += 1;
            batter.balls += 1;
            overBowler.balls += 1;
            const batPf = perfFor(batter.key, batter.name, batting.name, batting.id);
            const bowlPf = perfFor(overBowler.key, overBowler.name, bowling.name, bowling.id);
            batPf.balls += 1;
            bowlPf.balls_bowled += 1;

            const wicketChance = clamp((0.052 * bowlerSkill) / batterSkill * (0.85 + aggression * 0.3) * (batter.balls < 3 ? 1.3 : 1), 0.018, 0.2);
            const isWicket = rand() < wicketChance;

            if (isWicket) {
                wickets += 1;
                overWickets += 1;
                batter.out = true;
                batPf.is_out = true;
                overBowler.wickets += 1;
                bowlPf.wickets += 1;
                const roll = rand();
                let wicketType = "caught";
                let fielder = null;
                if (roll < 0.5) { wicketType = "caught"; fielder = bowling.fielders[Math.floor(rand() * bowling.fielders.length)]; }
                else if (roll < 0.68) wicketType = "bowled";
                else if (roll < 0.8) wicketType = "lbw";
                else if (roll < 0.88) { wicketType = "run out"; fielder = bowling.fielders[Math.floor(rand() * bowling.fielders.length)]; }
                else if (roll < 0.95) { wicketType = "stumped"; fielder = bowling.fielders.find((f) => f.is_keeper) || bowling.fielders[0]; }
                else { wicketType = "caught and bowled"; fielder = { key: overBowler.key, name: overBowler.name }; }

                if (wicketType === "bowled" || wicketType === "lbw") { overBowler.bowledLbw += 1; bowlPf.bowled_lbw += 1; }
                if (fielder && wicketType === "caught") { const fp = perfFor(fielder.key, fielder.name, bowling.name, bowling.id); fp.catches += 1; }
                if (fielder && wicketType === "stumped") { const fp = perfFor(fielder.key, fielder.name, bowling.name, bowling.id); fp.stumpings += 1; }
                if (fielder && wicketType === "run out") { const fp = perfFor(fielder.key, fielder.name, bowling.name, bowling.id); fp.run_outs += 1; }

                batter.dismissal = wicketType === "caught" && fielder ? `c ${fielder.name.split(" ").pop()} b ${overBowler.name.split(" ").pop()}` : wicketType === "run out" ? "run out" : wicketType;
                deliveries.push({
                    ...commentaryBase, runs: 0, extras: 0, extra_type: "", is_legal: true, is_wicket: true, wicket_type: wicketType,
                    dismissed_key: batter.key, dismissed_name: batter.name,
                    commentary: `OUT! ${batter.name} ${wicketType}.`, score_runs: runs, score_wickets: wickets, score_balls: legalBalls
                });

                if (allOut()) break;
                striker = nextBatter;
                nextBatter += 1;
                continue;
            }

            const aggr = aggression;
            const outcome = pick(rand, [
                40 / aggr, 27, 8.5, 1.2, 10 * aggr, 5 * aggr * aggr,
            ]);
            const runsOffBat = [0, 1, 2, 3, 4, 6][outcome];
            let extra = 0;
            let extraType = "";
            if (runsOffBat === 0 && rand() < 0.03) { extra = 1; extraType = rand() < 0.5 ? "bye" : "leg bye"; }

            const totalRuns = runsOffBat + extra;
            runs += totalRuns;
            overRuns += totalRuns;
            batter.runs += runsOffBat;
            if (runsOffBat === 4) { batter.fours += 1; batPf.fours += 1; }
            if (runsOffBat === 6) { batter.sixes += 1; batPf.sixes += 1; }
            batPf.runs += runsOffBat;
            overBowler.runs += runsOffBat + (extraType === "bye" || extraType === "leg bye" ? 0 : extra);
            bowlPf.runs_conceded += runsOffBat + (extraType === "bye" || extraType === "leg bye" ? 0 : extra);

            const commentary = isWicket ? "" : runsOffBat === 6
                ? `SIX! ${batter.name} launches it over long-on.`
                : runsOffBat === 4
                    ? `FOUR! Cracked through the covers.`
                    : runsOffBat === 0
                        ? `Dot ball, good length.`
                        : `${batter.name} takes ${ORDINARY[runsOffBat] || runsOffBat}`;

            deliveries.push({
                ...commentaryBase, runs: runsOffBat, extras: extra, extra_type: extraType, is_legal: true, is_wicket: false,
                commentary, score_runs: runs, score_wickets: wickets, score_balls: legalBalls
            });

            if (runsOffBat % 2 === 1) [striker, nonStriker] = [nonStriker, striker];

            if (legalBalls % 6 === 0) {
                if (overRuns === 0) { overBowler.maidens += 1; bowlPf.maidens += 1; }
                oversArr.push({ over: currentOver(), runs: overRuns, wickets: overWickets });
                [striker, nonStriker] = [nonStriker, striker];
            }
        }

        if (legalBalls % 6 !== 0 && overBowler) oversArr.push({ over: currentOver(), runs: overRuns, wickets: overWickets });

        return {
            participant_id: batting.id, team_name: batting.name, runs, wickets, balls: legalBalls,
            overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
            batting: batting.batters, bowling: bowling.attack, oversArr, allOut: allOut(),
        };
    }

    const first = playInnings(A, B, 1, null);
    const target = first.runs + 1;
    const second = playInnings(B, A, 2, target);

    let winnerId = null;
    let resultText = "";
    let isTie = false;
    if (second.runs >= target) {
        winnerId = B.id;
        resultText = `${B.name} won by ${10 - second.wickets} wicket${10 - second.wickets === 1 ? "" : "s"}`;
    } else if (second.runs === first.runs) {
        isTie = true;
        resultText = "Match tied";
    } else {
        winnerId = A.id;
        resultText = `${A.name} won by ${first.runs - second.runs} run${first.runs - second.runs === 1 ? "" : "s"}`;
    }

    const rules = {
        run: 1, four: 1, six: 2, fifty: 8, hundred: 16, duck: -2,
        wicket: 25, bowledLbw: 8, threeWicket: 4, fourWicket: 8, fiveWicket: 16, maiden: 12,
        catch: 8, stumping: 12, runOut: 12, playerOfMatch: 10,
        ...fantasy,
    };

    const performances = Array.from(perfs.values()).map((p) => {
        let points = p.runs * rules.run + p.fours * rules.four + p.sixes * rules.six;
        if (p.runs >= 100) points += rules.hundred; else if (p.runs >= 50) points += rules.fifty;
        if (p.is_out && p.runs === 0 && p.balls > 0) points += rules.duck;
        points += p.wickets * rules.wicket + p.bowled_lbw * rules.bowledLbw;
        if (p.wickets >= 5) points += rules.fiveWicket; else if (p.wickets >= 4) points += rules.fourWicket; else if (p.wickets >= 3) points += rules.threeWicket;
        points += p.maidens * rules.maiden;
        points += p.catches * rules.catch + p.stumpings * rules.stumping + p.run_outs * rules.runOut;
        return { ...p, fantasy_points: Math.round(points * 10) / 10, is_player_of_match: false };
    });

    const best = performances.reduce((acc, p) => (!acc || p.fantasy_points > acc.fantasy_points ? p : acc), null);
    if (best) {
        best.is_player_of_match = true;
        best.fantasy_points = Math.round((best.fantasy_points + rules.playerOfMatch) * 10) / 10;
    }

    return {
        deliveries: deliveries.map((d) => ({ ...d, match_id: null })),
        performances: performances.map(({ bowled_lbw, ...rest }) => rest),
        innings1: { ...first, batting: undefined, bowling: undefined },
        innings2: { ...second, batting: undefined, bowling: undefined },
        oversLimit,
        winnerId,
        winnerName: winnerId === A.id ? A.name : winnerId === B.id ? B.name : "",
        resultText,
        isTie,
        playerOfMatchKey: best?.player_key || "",
        playerOfMatchName: best?.player_name || "",
    };
}

/** Net run rate uses the full allotted overs when a side is bowled out. */
export function netRunRate(row, oversLimit) {
    const faced = row.all_out ? oversLimit * 6 : Math.max(row.balls_faced, 1);
    const bowled = row.all_out_against ? oversLimit * 6 : Math.max(row.balls_bowled, 1);
    const forRate = (row.runs_for / faced) * 6;
    const againstRate = (row.runs_against / bowled) * 6;
    return Math.round((forRate - againstRate) * 1000) / 1000;
}