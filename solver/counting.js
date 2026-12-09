#!/usr/bin/env node
/*
 * Card counting, exact, for every rule set (1-3 decks).
 *
 * 1. Effect of removal (EOR): take one card of each rank out of the deck and
 *    recompute the exact edge with both sides on their solved charts. Every
 *    counting system is built from these numbers.
 * 2. How well tag systems track the EORs (correlation, weighted by how many
 *    cards of each rank there are).
 * 3. The site's count ("count A": A-4 +1, 5-9 0, 10-K -1): sample part-dealt
 *    decks (a quarter, under half and two thirds of the cards gone, as after
 *    one, two or three rounds of a home game), compute the exact edge of each,
 *    and relate it to the true count (running count per 52 cards left).
 *    Both sides keep their full-deck charts, so the gains are a floor: a
 *    counter who also changes plays does a little better.
 *
 * Usage: node solver/counting.js [--samples 70] [--jobs 4] [--in data/solution.json] [--out data/counting.json]
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../js/core.js');

const args = process.argv.slice(2);
const argVal = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const IN = argVal('--in', path.join(__dirname, '..', 'data', 'solution.json'));
const OUT = argVal('--out', path.join(__dirname, '..', 'data', 'counting.json'));
const SAMPLES = +argVal('--samples', 70); // per depth
const JOBS = +argVal('--jobs', os.cpus().length);
const ONLY = argVal('--only', null);

const ONE = [4, 4, 4, 4, 4, 4, 4, 4, 4, 16];
// Tags per rank A..10-K. Positive = seeing that card is good for the player.
const COUNT_A = [1, 1, 1, 1, 0, 0, 0, 0, 0, -1];
const SYSTEMS = {
  'Count A (A-4 +1, 5-9 0, 10-K -1)': COUNT_A,
  'Hi-Lo (blackjack)': [-1, 1, 1, 1, 1, 1, 0, 0, 0, -1],
  'A-5 +1, 6-8 0, 9-K -1': [1, 1, 1, 1, 1, 0, 0, 0, -1, -1],
  'A-4 +2, 5 0, 6-K -1': [2, 2, 2, 2, 0, -1, -1, -1, -1, -1],
};
const DEPTHS = [0.25, 0.45, 0.65]; // share of the cards already seen

const corr = (a, b, w) => {
  const W = w.reduce((x, y) => x + y, 0);
  const ma = a.reduce((x, y, i) => x + w[i] * y, 0) / W, mb = b.reduce((x, y, i) => x + w[i] * y, 0) / W;
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { ab += w[i] * (a[i] - ma) * (b[i] - mb); aa += w[i] * (a[i] - ma) ** 2; bb += w[i] * (b[i] - mb) ** 2; }
  return ab / Math.sqrt(aa * bb);
};

function analyse(id, v) {
  const S = require('./solve.js');
  const edge = (cnt) => {
    const T = S.buildTables(v.rules, cnt);
    return S.evaluatePair(T, S.sigmaFromPlayerChart(T, v.smart.pureChart, v.smart.surChart), S.sigmaFromDealerChart(T, v.smart.dealerChart)).ev;
  };
  const full = ONE.map((x) => x * v.rules.decks), N = full.reduce((a, b) => a + b, 0);
  const base = edge(full);
  const eor = full.map((_, r) => { const c = full.slice(); c[r]--; return edge(c) - base; });
  const systems = Object.fromEntries(Object.entries(SYSTEMS).map(([n, t]) => [n, +corr(t, eor, full).toFixed(3)]));

  const rand = C.rng(12345 + v.rules.decks * 7 + v.rules.fiveCardBustMult * 13 + (v.rules.surrender15 == null ? 0 : 29) + (v.rules.dragon21Bonus ? 0 : 31));
  const samples = []; // [true count, exact edge]
  for (const f of DEPTHS) {
    const k = Math.round(f * N);
    for (let i = 0; i < SAMPLES; i++) {
      const deck = []; full.forEach((c, r) => { for (let j = 0; j < c; j++) deck.push(r); });
      const cnt = full.slice(); let rc = 0;
      for (let j = 0; j < k; j++) { const r = deck.splice(Math.floor(rand() * deck.length), 1)[0]; cnt[r]--; rc += COUNT_A[r]; }
      samples.push([rc / ((N - k) / 52), edge(cnt)]);
    }
  }
  // least squares: edge = a + b * trueCount
  const n = samples.length, mx = samples.reduce((s, x) => s + x[0], 0) / n, my = samples.reduce((s, x) => s + x[1], 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of samples) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  const b = sxy / sxx, a = my - b * mx, r2 = sxy * sxy / (sxx * syy);
  const bins = [];
  for (let tc = -6; tc <= 8; tc++) {
    const xs = samples.filter((s) => Math.max(-6, Math.min(8, Math.round(s[0]))) === tc);
    if (xs.length) bins.push({ tc, n: xs.length, edge: +(xs.reduce((s, x) => s + x[1], 0) / xs.length).toFixed(5), ahead: +(xs.filter((x) => x[1] > 0).length / xs.length).toFixed(3) });
  }
  const r6 = (x) => +x.toFixed(6);
  return {
    base: r6(base), eor: eor.map(r6), systems,
    fit: { a: r6(a), b: r6(b), r2: +r2.toFixed(3), threshold: b > 0 ? +(-a / b).toFixed(2) : null },
    ahead: +(samples.filter((s) => s[1] > 0).length / n).toFixed(3), samples: n, bins,
  };
}

if (ONLY) {
  const sol = JSON.parse(fs.readFileSync(IN, 'utf8'));
  process.stdout.write(JSON.stringify(analyse(ONLY, sol.variants[ONLY])));
  return;
}

(async () => {
  const { execFile } = require('child_process');
  const sol = JSON.parse(fs.readFileSync(IN, 'utf8'));
  const ids = Object.keys(sol.variants), queue = ids.slice(), res = {};
  const run = (id) => new Promise((ok, no) => execFile(process.execPath, [__filename, '--only', id, '--in', IN, '--samples', String(SAMPLES)], { maxBuffer: 1 << 26 }, (e, so) => (e ? no(e) : ok(JSON.parse(so)))));
  await Promise.all(Array.from({ length: JOBS }, async () => {
    while (queue.length) {
      const id = queue.shift(), t0 = Date.now();
      res[id] = await run(id);
      const x = res[id];
      console.log(`${id.padEnd(18)} base ${(x.base * 100).toFixed(2).padStart(6)}%  +${(x.fit.b * 100).toFixed(3)}%/true count  bet big from TC ${x.fit.threshold}  R2 ${x.fit.r2}  count A corr ${x.systems['Count A (A-4 +1, 5-9 0, 10-K -1)']}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    }
  }));
  const out = { generated: new Date().toISOString(), tags: COUNT_A, depths: DEPTHS, variants: {} };
  for (const id of ids) out.variants[id] = res[id];
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log('wrote', OUT, (fs.statSync(OUT).size / 1024).toFixed(0) + ' KB');
})().catch((e) => { console.error(e); process.exit(1); });
