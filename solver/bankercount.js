#!/usr/bin/env node
/*
 * What counting is worth to the banker, inside one round.
 *
 * The banker opens players one at a time. Every hand he opens shows him cards
 * before he decides whether to draw against the next player, even when the
 * deck is reshuffled every round. Two steps:
 *
 * 1. Banker indexes (exact). For each banker hand and player card count, the
 *    banker's average result if he opens now vs if he draws, on decks with
 *    some cards already seen (both sides on their solved charts). A straight
 *    line through those against the true count (count A, per 52 unseen cards)
 *    gives the true count where open/draw flips.
 * 2. Multi-player Monte Carlo. PLAYERS players play the chart. The banker
 *    goes round the table: he opens every player his chart (or index) says to
 *    open at his current hand, then draws if anyone is left he'd rather draw
 *    against, and repeats. The plain banker uses his heads-up chart; the
 *    counting banker updates the count after every hand he opens (and any
 *    Ban-Ban / Ban-Luck / surrendered hands shown earlier) and uses the
 *    indexes. A third, "steady" banker uses the indexes at a neutral count
 *    (true count 0): that isolates what the indexes gain just from being
 *    tuned to the published player chart, so counting's own value is
 *    counting minus steady. All three play the same shuffled decks, so the
 *    differences are measured precisely.
 *
 * Usage: node solver/bankercount.js [--rounds 400000] [--players 4] [--samples 160]
 * Merges its results into data/counting.json under "banker".
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const C = require('../js/core.js');

const TAG = [1, 1, 1, 1, 0, 0, 0, 0, 0, -1]; // count A, rank index 0 = Ace
const ONE = [4, 4, 4, 4, 4, 4, 4, 4, 4, 16];
const DATA = path.join(__dirname, '..', 'data');

// ---------------- Monte Carlo worker ----------------
function playRounds({ rules, pureChart, surChart, bankerChart, indexes, rounds, players, seed, through }) {
  const rand = C.rng(seed);
  const N = 52 * rules.decks, need = (players + 1) * 5;
  const deck = []; for (let k = 0; k < rules.decks; k++) for (let r = 1; r <= 10; r++) for (let i = 0; i < (r === 10 ? 16 : 4); i++) deck.push(r);
  const pPol = (cards) => pureChart[C.stateKey(cards)] === 1;
  const bChart = (cards, np) => ((bankerChart[np] || {})[C.stateKey(cards)] || 0) >= 0.5;
  const idx = new Map(Object.entries(indexes)); // "np|key" -> [a, b] : open - draw (banker's side) = a + b * tc
  const tagSum = (cards) => cards.reduce((a, c) => a + TAG[c - 1], 0);
  let sumPlain = 0, sumSteady = 0, sumCount = 0, sumSqDiff = 0, sumSqEx = 0, decisionsDiffer = 0, playerHands = 0;
  let top = N, rcCarry = 0, nCarry = 0; // cards dealt since the shuffle, and their count (dealt-through games)
  for (let n = 0; n < rounds; n++) {
    if (!through || N - top < need) {
      for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
      top = 0; rcCarry = 0; nCarry = 0;
    }
    const draw = () => deck[top++];
    const hands = Array.from({ length: players }, () => [draw()]);
    const banker = [draw()];
    for (const h of hands) h.push(draw());
    banker.push(draw());
    const bs = C.special2(banker);
    const live = [], seen = [];
    let fixed = 0; // banker's result from hands settled before he plays
    for (const h of hands) {
      const ps = C.special2(h);
      if (ps || bs) { fixed -= C.settleSpecials(ps, bs, rules); seen.push(...h); continue; }
      if (C.canSurrender(h, rules) && surChart[C.stateKey(h)] === 1) { fixed += rules.surrender15 || 0; seen.push(...h); continue; }
      let e = C.evaluate(h, rules);
      while (!e.terminal && (e.total < rules.playerMinStand || pPol(h))) { h.push(draw()); e = C.evaluate(h, rules); }
      live.push({ h, e });
    }
    playerHands += players;
    if (bs) {
      sumPlain += fixed; sumSteady += fixed; sumCount += fixed;
      rcCarry += tagSum(seen) + tagSum(banker); nCarry += seen.length + 2;
      continue;
    }
    const restTop = top;
    // mode 0: heads-up chart; 1: indexes at true count 0; 2: indexes at the live count
    const play = (mode) => {
      const counting = mode === 2;
      let t = restTop;
      const b = banker.slice(), open = new Array(live.length).fill(false);
      let rc = counting ? rcCarry + tagSum(seen) : 0, nSeen = nCarry + seen.length;
      let total = fixed, differ = 0;
      const settleOne = (i, be) => { total -= C.settle(live[i].e, be, rules); open[i] = true; if (counting) { rc += tagSum(live[i].h); nSeen += live[i].h.length; } };
      for (;;) {
        const be = C.evaluate(b, rules);
        if (be.terminal) { for (let i = 0; i < live.length; i++) if (!open[i]) settleOne(i, be); break; }
        if (be.total < rules.dealerMinStand) { b.push(deck[t++]); continue; }
        // open everyone he'd rather open now (re-checking after each, as the count moves)
        let wantDraw = false;
        for (let i = 0; i < live.length; i++) {
          if (open[i]) continue;
          const np = live[i].h.length;
          let drawVs = bChart(b, np);
          if (mode > 0) {
            const ab = idx.get(np + '|' + C.stateKey(b));
            if (ab) {
              // unseen cards: the deck minus what he has seen and his own hand
              const tc = counting ? rc / ((N - nSeen - b.length) / 52) : 0;
              const d = ab[0] + ab[1] * tc < 0;
              if (counting && d !== (ab[0] < 0)) differ++;
              drawVs = d;
            }
          }
          if (!drawVs) settleOne(i, be); else wantDraw = true;
        }
        if (!wantDraw || live.every((x, i) => open[i])) break;
        b.push(deck[t++]);
      }
      return { total, differ, b, t };
    };
    const a = play(0), m = play(1), c = play(2);
    sumPlain += a.total; sumSteady += m.total; sumCount += c.total;
    sumSqDiff += (c.total - m.total) ** 2; sumSqEx += (m.total - a.total) ** 2;
    if (c.differ) decisionsDiffer++;
    // dealt-through: the next round continues after the counting banker's cards; everything was turned over
    top = c.t;
    rcCarry += tagSum(seen) + live.reduce((x, l) => x + tagSum(l.h), 0) + tagSum(c.b);
    nCarry += seen.length + live.reduce((x, l) => x + l.h.length, 0) + c.b.length;
  }
  return { rounds, playerHands, sumPlain, sumSteady, sumCount, sumSqDiff, sumSqEx, decisionsDiffer };
}

if (!isMainThread) { parentPort.postMessage(playRounds(workerData)); return; }

// ---------------- Index computation (exact) ----------------
const args = process.argv.slice(2);
const argVal = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const ROUNDS = +argVal('--rounds', 400000);
const PLAYERS = +argVal('--players', 4);
const SAMPLES = +argVal('--samples', 160);
const IDS = argVal('--variants', 'bust2,bust2-sur,bust1,bust1-sur,2dk-bust2,3dk-bust2').split(',');
const ONLY = argVal('--only', null);
const sol = JSON.parse(fs.readFileSync(argVal('--in', path.join(DATA, 'solution.json')), 'utf8'));

function indexesFor(id) {
  const S = require('./solve.js');
  const v = sol.variants[id], full = ONE.map((x) => x * v.rules.decks), N = 52 * v.rules.decks;
  const rand = C.rng(777 + id.length * 31 + v.rules.decks);
  const pts = {}; // "np|key" -> [[tc, open - draw]]
  for (let s = 0; s < SAMPLES; s++) {
    // cards seen: from one opened hand up to two thirds of the shoe (dealt-through games)
    const k = Math.round(3 + rand() * (0.65 * N - 3));
    const pool = []; full.forEach((c, r) => { for (let j = 0; j < c; j++) pool.push(r); });
    const cnt = full.slice(); let rc = 0;
    for (let j = 0; j < k; j++) { const r = pool.splice(Math.floor(rand() * pool.length), 1)[0]; cnt[r]--; rc += TAG[r]; }
    const tc = rc / ((N - k) / 52);
    const T = S.buildTables(v.rules, cnt);
    const ev = S.dealerChartEV(T, S.sigmaFromPlayerChart(T, v.smart.pureChart, v.smart.surChart), S.sigmaFromDealerChart(T, v.smart.dealerChart));
    for (const [np, cells] of Object.entries(ev)) for (const [key, [o, d]] of Object.entries(cells)) (pts[np + '|' + key] || (pts[np + '|' + key] = [])).push([tc, o - d]);
  }
  const out = {};
  for (const [k, xs] of Object.entries(pts)) {
    if (xs.length < SAMPLES * 0.8) continue;
    const n = xs.length, mx = xs.reduce((a, x) => a + x[0], 0) / n, my = xs.reduce((a, x) => a + x[1], 0) / n;
    let sxy = 0, sxx = 0;
    for (const [x, y] of xs) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
    const b = sxy / sxx, a = my - b * mx;
    out[k] = [+a.toFixed(6), +b.toFixed(6)];
  }
  return out;
}

if (ONLY) { process.stdout.write(JSON.stringify(indexesFor(ONLY))); return; }

(async () => {
  const { execFile } = require('child_process');
  const t0 = Date.now();
  const idx = {};
  const queue = IDS.slice();
  await Promise.all(Array.from({ length: os.cpus().length }, async () => {
    while (queue.length) {
      const id = queue.shift();
      idx[id] = await new Promise((ok, no) => execFile(process.execPath, [__filename, '--only', id, '--samples', String(SAMPLES)], { maxBuffer: 1 << 26 }, (e, so) => (e ? no(e) : ok(JSON.parse(so)))));
      console.log(`indexes ${id}: ${Object.keys(idx[id]).length} cells (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    }
  }));
  const THREADS = os.cpus().length, res = {};
  for (const through of [false, true]) for (const id of IDS) {
    const v = sol.variants[id];
    const per = Math.ceil(ROUNDS / THREADS);
    const parts = await Promise.all(Array.from({ length: THREADS }, (_, i) => new Promise((ok, no) => {
      const w = new Worker(__filename, { workerData: { rules: v.rules, pureChart: v.smart.pureChart, surChart: v.smart.surChart || {}, bankerChart: v.smart.dealerChart, indexes: idx[id], rounds: per, players: PLAYERS, through, seed: 9000 + i * 17 + IDS.indexOf(id) * 101 + (through ? 5 : 0) } });
      w.on('message', ok); w.on('error', no);
    })));
    const sum = (f) => parts.reduce((a, p) => a + p[f], 0);
    const R = sum('rounds'), H = sum('playerHands');
    const plain = sum('sumPlain') / H, steady = sum('sumSteady') / H, counting = sum('sumCount') / H;
    // standard errors of the per-round paired differences, per player hand
    const pse = (a, b, sq) => { const md = (sum(a) - sum(b)) / R; return Math.sqrt((sum(sq) / R - md * md) / R) / PLAYERS; };
    const se = pse('sumCount', 'sumSteady', 'sumSqDiff'), seEx = pse('sumSteady', 'sumPlain', 'sumSqEx');
    // where the index differs most from the chart at a neutral deck: the cells that flip within +-4
    const flips = Object.entries(idx[id]).map(([k, [a, b]]) => ({ k, a, b, tc: b !== 0 ? -a / b : null }))
      .filter((x) => x.tc !== null && Math.abs(x.tc) <= 4 && Math.abs(x.b) > 1e-4)
      .sort((x, y) => Math.abs(x.tc) - Math.abs(y.tc)).slice(0, 8)
      .map((x) => { const [np, n, t, s] = x.k.split('|'); return { np: +np, key: `${n}|${t}|${s}`, tc: +x.tc.toFixed(1), drawAbove: x.b < 0 }; });
    const r6 = (x) => +x.toFixed(6);
    (res[through ? 'through' : 'fresh'] || (res[through ? 'through' : 'fresh'] = {}))[id] = { rules: v.rules, players: PLAYERS, rounds: R, plain: r6(plain), steady: r6(steady), counting: r6(counting), gain: r6(counting - steady), se: r6(se), exploit: r6(steady - plain), seExploit: r6(seEx), roundsChanged: +(sum('decisionsDiffer') / R).toFixed(4), flips };
    const x = res[through ? 'through' : 'fresh'][id];
    const p = (x) => (x * 100).toFixed(3) + '%';
    console.log(`${through ? 'dealt-through' : 'fresh deck   '} ${id.padEnd(12)} banker per player-hand: chart ${p(plain)}  steady ${p(steady)}  counting ${p(counting)}  | counting gain ${p(counting - steady)} ± ${p(se)}  exploit gain ${p(steady - plain)} ± ${p(seEx)}  rounds changed by the count ${(x.roundsChanged * 100).toFixed(1)}%`);
  }
  const f = path.join(DATA, 'counting.json');
  const out = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  out.banker = { generated: new Date().toISOString(), players: PLAYERS, ...res };
  fs.writeFileSync(f, JSON.stringify(out));
  console.log('merged into', f, `(${((Date.now() - t0) / 1000).toFixed(0)}s)`);
})().catch((e) => { console.error(e); process.exit(1); });
