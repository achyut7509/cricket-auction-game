// Client-safe reducer that turns the stored delivery list into a live scorecard.

export function summarize(deliveries, upto) {
    const shown = deliveries.slice(0, Math.max(0, Math.min(upto, deliveries.length)));
    const innings = new Map();

    const ensure = (n) => {
        if (!innings.has(n)) {
            innings.set(n, { number: n, runs: 0, wickets: 0, balls: 0, team: "", batters: new Map(), bowlers: new Map(), overs: new Map(), order: [] });
        }
        return innings.get(n);
    };

    shown.forEach((d) => {
        const inn = ensure(d.innings);
        inn.team = d.batting_team || inn.team;
        if (d.is_legal) inn.balls += 1;
        inn.runs += (d.runs || 0) + (d.extras || 0);
        if (d.is_wicket) inn.wickets += 1;

        if (!inn.batters.has(d.batter_key)) {
            inn.batters.set(d.batter_key, { key: d.batter_key, name: d.batter_name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, how: "" });
            inn.order.push(d.batter_key);
        }
        const bat = inn.batters.get(d.batter_key);
        if (d.is_legal) bat.balls += 1;
        bat.runs += d.runs || 0;
        if (d.runs === 4) bat.fours += 1;
        if (d.runs === 6) bat.sixes += 1;
        if (d.is_wicket && d.dismissed_key === d.batter_key) { bat.out = true; bat.how = d.wicket_type; }

        if (!inn.bowlers.has(d.bowler_key)) {
            inn.bowlers.set(d.bowler_key, { key: d.bowler_key, name: d.bowler_name, balls: 0, runs: 0, wickets: 0, maidens: 0 });
        }
        const bowl = inn.bowlers.get(d.bowler_key);
        if (d.is_legal) bowl.balls += 1;
        if (!["bye", "leg bye"].includes(d.extra_type)) bowl.runs += (d.runs || 0) + (d.extras || 0);
        else bowl.runs += d.runs || 0;
        if (d.is_wicket && d.wicket_type !== "run out") bowl.wickets += 1;

        if (!inn.overs.has(d.over_number)) inn.overs.set(d.over_number, { over: d.over_number, balls: [], runs: 0, wickets: 0, bowler: d.bowler_name });
        const over = inn.overs.get(d.over_number);
        over.runs += (d.runs || 0) + (d.extras || 0);
        if (d.is_wicket) over.wickets += 1;
        over.balls.push({
            label: d.is_wicket ? "W" : d.extras ? `${d.extras}${d.extra_type === "wide" ? "wd" : d.extra_type === "no-ball" ? "nb" : "b"}` : String(d.runs),
            wicket: d.is_wicket,
            boundary: d.runs === 4 || d.runs === 6,
            legal: d.is_legal,
        });
    });

    return {
        shown,
        last: shown[shown.length - 1] || null,
        innings: Array.from(innings.values())
            .sort((a, b) => a.number - b.number)
            .map((inn) => ({
                ...inn,
                batters: Array.from(inn.batters.values()),
                bowlers: Array.from(inn.bowlers.values()),
                overs: Array.from(inn.overs.values()).sort((a, b) => a.over - b.over),
                oversText: `${Math.floor(inn.balls / 6)}.${inn.balls % 6}`,
            })),
    };
}

export function runRate(runs, balls) {
    if (!balls) return "0.00";
    return ((runs / balls) * 6).toFixed(2);
}