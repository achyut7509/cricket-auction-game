import test from "node:test";
import assert from "node:assert/strict";
import {
    bidIncrement,
    maxBidAllowed,
    nextMinBid,
    computePool,
} from "../src/lib/auction-engine.server.js";

test("suggested bid increments remain exact whole-number amounts", () => {
    assert.equal(bidIncrement(95), 5);
    assert.equal(bidIncrement(100), 10);
    assert.equal(bidIncrement(200), 20);
    assert.equal(bidIncrement(400), 25);
    assert.equal(nextMinBid(500000, 200000), 500025);
});

test("maximum bid reserves one base price for each remaining slot after the current player", () => {
    const maximum = maxBidAllowed({
        purseRemaining: 6500000,
        squadSize: 11,
        playersCount: 7,
        minPlayerPrice: 200000,
    });
    assert.equal(maximum, 5900000);
});

test("maximum bid never exceeds zero when the mandatory reserve is larger", () => {
    const maximum = maxBidAllowed({
        purseRemaining: 100,
        squadSize: 11,
        playersCount: 7,
        minPlayerPrice: 500,
    });
    assert.equal(maximum, 0);
});

test("computePool safely handles missing optional statistics", () => {
    const pool = computePool([
        {
            player_key: "p1",
            full_name: "Player One",
            playing_role: "Batter",
            base_price: 100,
            runs: null,
            batting_average: null,
            strike_rate: null,
            highest_score: null,
        },
    ]);
    assert.equal(pool.length, 1);
    assert.equal(pool[0].base_price, 100);
    assert.equal(Number.isFinite(pool[0].performance_score), true);
    assert.equal(Number.isNaN(pool[0].performance_score), false);
});
