#!/usr/bin/env node
/*
 * Card counting groundwork: effect of removal (EOR).
 *
 * For each rank, take one card of it out of the deck before the deal and
 * recompute the exact edge with both sides still playing their solved charts.
 * The change is that rank's effect of removal, the number every counting
 * system is built from. A good count tags each rank in proportion to its EOR.
 *
 * Also reports, for each banker decision that matters most in practice
 * (two-card hard 16 and 17), how much a seen card moves his chance of busting
 * if he draws.
 *
 * Then it scores some tag systems by how well they track the EORs
 * (correlation, the "betting correlation" of blackjack literature).
 *
 * Usage: node solver/counting.js [--in data/solution.json] [--out data/counting.json]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const S = require('./solve.js');

const args = process.argv.slice(2);
const argVal = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const IN = argVal('--in', path.join(__dirname, '..', 'data', 'solution.json'));
const OUT = argVal('--out', path.join(__dirname, '..', 'data', 'counting.json'));
const sol = JSON.parse(fs.readFileSync(IN, 'utf8'));

const FULL = [4, 4, 4, 4, 4, 4, 4, 4, 4, 16];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T'];

function edgeWithDeck(v, cnt) {
  S.setDeck(cnt);
  const T = S.buildTables(v.rules);
  const sp = S.sigmaFromPlayerChart(T, v.smart.pureChart, v.smart.surChart);
  const sd = S.sigmaFromDealerChart(T, v.smart.dealerChart);
  return S.evaluatePair(T, sp, sd).ev;
}

// Tag systems: tag per rank A..T. Positive tag = seeing that card is good for the player.
const SYSTEMS = {
  'Hi-Lo (A,T high -1; 2-6 low +1; 7-9 neutral)': [-1, 1, 1, 1, 1, 1, 0, 0, 0, -1],
  'KO (adds 7 as low)': [-1, 1, 1, 1, 1, 1, 1, 0, 0, -1],
  'Hi-Opt I (Aces and 2s neutral)': [0, 0, 1, 1, 1, 1, 0, 0, 0, -1],
  'Aces only': [-1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Banluck count (A-4 +1; 5 0; 6-K -1)': [1, 1, 1, 1, 1, 0, -1, -1, -1, -1],
  'Banluck level 2 (A-4 +2; 5 0; 6-9 -1; 10-K -2)': [2, 2, 2, 2, 2, 0, -1, -1, -1, -2],
};

const corr = (a, b, w) => {
  const W = w.reduce((x, y) => x + y, 0);
  const ma = a.reduce((x, y, i) => x + w[i] * y, 0) / W, mb = b.reduce((x, y, i) => x + w[i] * y, 0) / W;
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { ab += w[i] * (a[i] - ma) * (b[i] - mb); aa += w[i] * (a[i] - ma) ** 2; bb += w[i] * (b[i] - mb) ** 2; }
  return ab / Math.sqrt(aa * bb);
};

const out = { generated: new Date().toISOString(), variants: {} };
for (const id of argVal('--variants', 'bust2,bust1,bust2-sur,bust2-d2').split(',')) {
  const v = sol.variants[id];
  if (!v) continue;
  const base = edgeWithDeck(v, FULL);
  const eor = RANKS.map((_, r) => { const c = FULL.slice(); c[r]--; return edgeWithDeck(v, c) - base; });
  S.setDeck(FULL);
  // Best linear tags: EOR scaled so a ten-value card is -1 (or +1).
  const scale = Math.abs(eor[9]) || 1;
  const ideal = eor.map((x) => +(x / scale).toFixed(2));
  const systems = {};
  for (const [name, tags] of Object.entries(SYSTEMS)) systems[name] = +corr(tags, eor, FULL).toFixed(3);
  out.variants[id] = { rules: v.rules, base, eor, ideal, systems };
  console.log(`\n${id}  base edge ${(base * 100).toFixed(3)}%`);
  console.log('  rank   EOR (player, % per card removed)   ideal tag');
  RANKS.forEach((r, i) => console.log(`  ${r.padEnd(5)}  ${(eor[i] * 100).toFixed(3).padStart(8)}%                           ${ideal[i].toFixed(2).padStart(6)}`));
  for (const [n, c] of Object.entries(systems)) console.log(`  correlation with ${n}: ${c}`);
}

// Banker draw risk: two-card hard 16 or 17, chance the next card busts him,
// full deck vs after seeing k extra low (2-6) or high (T) cards.
const bust = (total, cnt) => { const n = cnt.reduce((a, b) => a + b, 0); let b = 0; for (let r = 0; r < 10; r++) { const val = r === 0 ? 1 : r + 1; if (total + val > 21) b += cnt[r]; } return b / n; };
out.bankerBust = {};
for (const total of [16, 17]) {
  const rows = [];
  // banker's own two cards removed: 16 = T+6, 17 = T+7
  const own = FULL.slice(); own[9]--; own[total - 11]--;
  for (const [label, seen] of [['nothing seen', []], ['8 low cards seen (2-6)', [1, 2, 3, 4, 5, 1, 2, 3]], ['8 ten-value cards seen', [9, 9, 9, 9, 9, 9, 9, 9]]]) {
    const c = own.slice(); for (const r of seen) c[r]--;
    rows.push({ label, bust: bust(total, c) });
  }
  out.bankerBust[total] = rows;
  console.log(`\nBanker on two-card hard ${total} (T + ${total - 10}): chance the next card busts him`);
  for (const r of rows) console.log(`  ${r.label.padEnd(26)} ${(r.bust * 100).toFixed(1)}%`);
}
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log('\nwrote', OUT);
