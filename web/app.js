/* Banluck Strategy Lab: page logic. Needs BanluckCore, BL_DATA and CORE_SRC globals. */
(function () {
  'use strict';
  const C = window.BanluckCore, D = window.BL_DATA;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const fmt = (x, d = 3) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d);
  const pct = (x, d = 2) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x * 100).toFixed(d) + '%';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------------- settings ----------------
  // Three independent rule switches; together they pick one solved variant.
  //   bust: '1' | '2'                 what a five-card bust costs the player
  //   sur:  'off' | 'push'            surrender a two-card 15: not allowed / allowed, bet returned
  //   d21:  '3' | '2'                 五龙 21 pays 3× or the plain 五龙 2×
  //   decks: '1' | '2' | '3'
  const S = { decks: '1', bust: '2', sur: 'off', d21: '3', coach: true, variant: 'bust2' };
  const idOf = (sw) => (sw.decks !== '1' ? sw.decks + 'dk-' : '') + 'bust' + sw.bust + (sw.sur === 'push' ? '-sur' : sw.sur === 'half' ? '-surh' : '') + (sw.d21 === '2' ? '-d2' : '');
  const syncVariant = () => { S.variant = idOf(S); if (!(S.variant in D.variants)) { Object.assign(S, { decks: '1', bust: '2', sur: 'off', d21: '3' }); S.variant = 'bust2'; } };
  try {
    const saved = JSON.parse(localStorage.getItem('banluck-lab') || '{}');
    if (saved.variant === 'bust1') S.bust = '1'; // older saves stored only the bust rule
    for (const k of ['decks', 'bust', 'sur', 'd21']) if (typeof saved[k] === 'string') S[k] = saved[k];
    if (S.sur !== 'push') S.sur = 'off'; // the old 'lose half' option is gone
    if (typeof saved.coach === 'boolean') S.coach = saved.coach;
  } catch (e) { /* storage unavailable */ }
  syncVariant();
  const save = () => { try { localStorage.setItem('banluck-lab', JSON.stringify(S)); } catch (e) { /* ignore */ } };

  const V = () => D.variants[S.variant];
  const rules = () => V().rules;
  // Both sides play the solved equilibrium: the player follows the chart, the banker his chart.
  const playerChart = () => V().pureChart;
  const chartInfo = () => V().chart;
  const surInfo = () => V().surrender || {};
  const surChart = () => V().surChart || {};
  const dealerPolicy = () => C.dealerChartPolicy(V().bankerChart);
  const SUR_NAME = { off: 'no surrender', push: 'surrender on 15' };
  const ruleParts = (r) => [
    r.decks > 1 ? `${r.decks} decks` : null,
    `five-card bust loses ${r.fiveCardBustMult}×`,
    r.surrender15 == null ? null : 'surrender on 15',
    r.dragon21Bonus === false ? '五龙 21 pays 2×' : null,
  ].filter(Boolean);
  const bustLabel = () => ruleParts(rules()).join(' · ');
  const shortRules = (r) => [`${r.decks} deck${r.decks > 1 ? 's' : ''}`, `bust ${r.fiveCardBustMult}×`, r.surrender15 == null ? 'no surrender' : 'surrender on 15', `五龙 21 ${r.dragon21Bonus === false ? '2×' : '3×'}`].join(' · ');

  // The header switches and the Settings option cards set the same choices.
  function bindSegs() {
    $$('[data-k][data-v]').forEach((b) => b.addEventListener('click', () => {
      S[b.dataset.k] = b.dataset.v;
      syncVariant(); save(); refreshAll();
    }));
    const pick = (e) => {
      const tr = e.target.closest('tr[data-vid]');
      if (!tr || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
      if (e.type === 'keydown') e.preventDefault();
      const r = D.variants[tr.dataset.vid].rules;
      S.decks = String(r.decks); S.bust = String(r.fiveCardBustMult); S.sur = r.surrender15 == null ? 'off' : r.surrender15 === 0 ? 'push' : 'half'; S.d21 = r.dragon21Bonus === false ? '2' : '3';
      syncVariant(); save(); refreshAll();
    };
    $('#combos').addEventListener('click', pick);
    $('#combos').addEventListener('keydown', pick);
  }
  function syncSegs() {
    $$('[data-k][data-v]').forEach((b) => b.setAttribute('aria-pressed', String(S[b.dataset.k] === b.dataset.v)));
    // option cards: the edge you would get by flipping just that switch
    $$('[data-k][data-v] [data-edge]').forEach((el) => {
      const b = el.closest('[data-k]'), v = D.variants[idOf(Object.assign({}, S, { [b.dataset.k]: b.dataset.v }))];
      if (!v) return;
      el.textContent = Math.abs(v.chartEV * 100).toFixed(2) + '% ' + (v.chartEV >= 0 ? 'player' : 'banker');
      el.classList.toggle('neg', v.chartEV < 0); el.classList.toggle('pos', v.chartEV >= 0);
    });
  }

  // ---------------- tabs ----------------
  const TABS = ['play', 'chart', 'rules', 'why', 'count', 'settings', 'friends'];
  function showTab(id, focus) {
    if (!TABS.includes(id)) id = 'play';
    TABS.forEach((t) => {
      $('#' + t).hidden = t !== id;
      $('#t-' + t).setAttribute('aria-selected', String(t === id));
      $('#t-' + t).tabIndex = t === id ? 0 : -1;
    });
    if (focus) $('#t-' + id).focus();
    if (location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id);
  }
  function bindTabs() {
    TABS.forEach((t, i) => {
      const b = $('#t-' + t);
      b.addEventListener('click', () => showTab(t));
      b.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          const n = (i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length;
          showTab(TABS[n], true);
        }
      });
    });
    window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));
    showTab(location.hash.slice(1) || 'play');
  }

  // ---------------- describing hands ----------------
  function describeState(ranks) {
    const e = C.evaluate(ranks, rules());
    const hasAce = ranks.includes(1);
    let how = '';
    if (hasAce && !e.bust) {
      if (e.n === 2) how = 'Ace counted as 11';
      else if (e.n === 3) how = e.soft ? 'Ace counted as 10' : 'Ace counted as 1';
      else how = 'Ace counted as 1';
    }
    return { e, how };
  }
  function cellName(key) {
    const [n, t, s] = key.split('|');
    return `${n} cards, ${s === 's' ? (n === '2' ? 'Ace (11) + ' + (t - 11) : 'Ace counted as 10, total ' + t) : 'total ' + t}`;
  }

  // ---------------- illustrated cards (inline SVG) ----------------
  const SUIT_SHAPES = {
    '♥': '<path d="M5 9.4C2.2 7.2 0 5.4 0 3.1 0 1.4 1.3 0 2.9 0 3.8 0 4.6.5 5 1.3 5.4.5 6.2 0 7.1 0 8.7 0 10 1.4 10 3.1 10 5.4 7.8 7.2 5 9.4Z"/>',
    '♦': '<path d="M5 0 9 5 5 10 1 5Z"/>',
    '♠': '<path d="M5 0C7.9 2.3 10 4.1 10 6 10 7.5 8.9 8.6 7.5 8.6 6.7 8.6 6 8.2 5.6 7.6L6.3 10H3.7L4.4 7.6C4 8.2 3.3 8.6 2.5 8.6 1.1 8.6 0 7.5 0 6 0 4.1 2.1 2.3 5 0Z"/>',
    '♣': '<circle cx="5" cy="2.7" r="2.4"/><circle cx="2.5" cy="6.1" r="2.4"/><circle cx="7.5" cy="6.1" r="2.4"/><path d="M4.5 6 3.7 10h2.6L5.5 6Z"/>',
  };
  const PIPS = {
    2: [[30, 18], [30, 66]],
    3: [[30, 18], [30, 42], [30, 66]],
    4: [[20, 18], [40, 18], [20, 66], [40, 66]],
    5: [[20, 18], [40, 18], [30, 42], [20, 66], [40, 66]],
    6: [[20, 18], [40, 18], [20, 42], [40, 42], [20, 66], [40, 66]],
    7: [[20, 18], [40, 18], [30, 30], [20, 42], [40, 42], [20, 66], [40, 66]],
    8: [[20, 18], [40, 18], [30, 30], [20, 42], [40, 42], [30, 54], [20, 66], [40, 66]],
    9: [[20, 18], [40, 18], [20, 34], [40, 34], [30, 42], [20, 50], [40, 50], [20, 66], [40, 66]],
    10: [[20, 18], [40, 18], [30, 26], [20, 34], [40, 34], [20, 50], [40, 50], [30, 58], [20, 66], [40, 66]],
  };
  const suitG = (st, cx, cy, size, flip) =>
    `<g transform="translate(${cx} ${cy})${flip ? ' rotate(180)' : ''} scale(${size / 10}) translate(-5 -5)" fill="currentColor">${SUIT_SHAPES[st]}</g>`;
  /** One playing card as an SVG string. label: A,2..10,J,Q,K · st: suit glyph · '?' blank · null back. */
  function cardSvg(label, st, aria) {
    const open = (cls) => `<svg class="pc${cls}" viewBox="0 0 60 84" ${aria ? `role="img" aria-label="${aria}"` : 'aria-hidden="true"'}><rect class="bg" x=".5" y=".5" width="59" height="83" rx="5"/>`;
    if (label === null) {
      return open('') + '<rect class="back" x="4" y="4" width="52" height="76" rx="3"/><rect class="lattice" x="7" y="7" width="46" height="70" rx="2"/>' +
        '<path class="lattice" d="M30 14 50 42 30 70 10 42Z M30 22 44 42 30 62 16 42Z"/><text class="fu" x="30" y="47.5" font-size="14" text-anchor="middle">福</text></svg>';
    }
    if (label === '?') return open(' blank') + '<text class="q" x="30" y="51" font-size="26" text-anchor="middle">?</text></svg>';
    const red = st === '♥' || st === '♦';
    const fs = label === '10' ? 9 : 11;
    const corner = `<text x="7.5" y="13" font-size="${fs}" text-anchor="middle">${label}</text>${suitG(st, 7.5, 19.5, 6)}`;
    let body = '';
    if (label === 'A') body = suitG(st, 30, 42, 22);
    else if (label === 'J' || label === 'Q' || label === 'K') {
      body = `<rect class="face" x="14" y="12" width="32" height="60" rx="3"/>${suitG(st, 30, 21, 7)}${suitG(st, 30, 63, 7, true)}` +
        `<text x="30" y="50" font-size="22" text-anchor="middle">${label}</text>`;
    } else body = PIPS[+label].map(([x, y]) => suitG(st, x, y, 9.5, y > 44)).join('');
    return open(red ? ' red' : '') + corner + `<g transform="rotate(180 30 42)">${corner}</g>` + body + '</svg>';
  }
  // A cute 五龙 dragon, used beside Five Dragons hands.
  const DRAGON_SVG = '<svg viewBox="-8 2 146 96" class="dragon" aria-hidden="true" focusable="false"><path d="M34 56C44 86 70 88 80 66S104 40 114 60" fill="none" stroke="#5b1d12" stroke-width="22" stroke-linecap="round"/><path d="M34 56C44 86 70 88 80 66S104 40 114 60" fill="none" stroke="#d9452f" stroke-width="17" stroke-linecap="round"/><path d="M38 64C48 84 68 84 77 66S102 46 110 60" fill="none" stroke="#f6cf6a" stroke-width="4" stroke-linecap="round" stroke-dasharray="3 4" opacity=".9"/><path d="M112 62c2-9 9-14 17-12-4 2-5 4-5 6 4-2 8-1 10 2-4 0-6 2-6 4 3 0 5 2 5 5-6-2-12-1-17 2-3-1-4-4-4-7z" fill="#f3c24f" stroke="#5b1d12" stroke-width="2" stroke-linejoin="round"/><g fill="#f3c24f" stroke="#5b1d12" stroke-width="1.6" stroke-linejoin="round"><path d="M86 52l2-9 5 7z"/><path d="M96 45l4-8 3 9z"/><path d="M106 46l6-6 1 9z"/></g><g fill="#d9452f" stroke="#5b1d12" stroke-width="2" stroke-linejoin="round"><path d="M54 82c-2 6 0 9 4 9h6c1-3-1-5-4-5l-1-5z"/><path d="M90 68c1 7 4 9 8 8l4-2c0-3-2-4-5-3l-2-5z"/></g><path d="M44 22c8-2 12 4 10 9 5 0 8 5 5 10 4 2 4 8-1 10l-12-6z" fill="#f3c24f" stroke="#5b1d12" stroke-width="2" stroke-linejoin="round"/><g fill="#f6cf6a" stroke="#5b1d12" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M27 22c-2-6-5-9-9-11 4 0 6 1 8 3 0-3 1-5 3-7 0 4 1 8 3 12z"/><path d="M38 21c1-6 4-10 8-12-2 3-2 5-2 7 2-2 4-3 7-3-3 3-6 6-8 10z"/></g><circle cx="34" cy="38" r="19" fill="#d9452f" stroke="#5b1d12" stroke-width="2.4"/><ellipse cx="17" cy="46" rx="13" ry="10" fill="#ec6a4e" stroke="#5b1d12" stroke-width="2.4"/><circle cx="10" cy="43" r="1.8" fill="#5b1d12"/><circle cx="16" cy="42" r="1.8" fill="#5b1d12"/><path d="M9 50c4 4 10 4 14 0" fill="none" stroke="#5b1d12" stroke-width="2" stroke-linecap="round"/><g fill="none" stroke="#f3c24f" stroke-width="2" stroke-linecap="round"><path d="M6 46C-2 46-3 56 3 58"/><path d="M22 52c2 8-4 12-8 10"/></g><ellipse cx="28" cy="32" rx="6" ry="7" fill="#fffaf0" stroke="#5b1d12" stroke-width="1.8"/><ellipse cx="41" cy="32" rx="6" ry="7" fill="#fffaf0" stroke="#5b1d12" stroke-width="1.8"/><circle cx="27" cy="33" r="4" fill="#22140f"/><circle cx="40" cy="33" r="4" fill="#22140f"/><circle cx="25.6" cy="31.4" r="1.5" fill="#fff"/><circle cx="38.6" cy="31.4" r="1.5" fill="#fff"/><ellipse cx="44" cy="44" rx="4" ry="2.4" fill="#ff9a8a" opacity=".85"/><circle cx="6" cy="20" r="5.5" fill="#fff4d0" stroke="#c99a2e" stroke-width="1.6"/><path d="M4 18.5a2 2 0 0 1 2-1.5" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/></svg>';
  function hydrateDragons(root) {
    (root || document).querySelectorAll('.dragon-art:empty').forEach((el) => { el.innerHTML = DRAGON_SVG; });
  }
  /** Fill every <span class="hand-art" data-hand="A♠{11} 6♥ XX ??"> with drawn cards. */
  function hydrateHands(root) {
    (root || document).querySelectorAll('.hand-art[data-hand]').forEach((el) => {
      const toks = el.dataset.hand.trim().split(/\s+/);
      const fan = el.classList.contains('fan'), n = toks.length;
      const names = [];
      el.innerHTML = toks.map((t, i) => {
        let svg, tag = '';
        if (t === 'XX') { svg = cardSvg(null); names.push('face-down card'); }
        else if (t === '??') { svg = cardSvg('?'); names.push('any card'); }
        else {
          const m = /^(10|[2-9AJQK])([♠♥♦♣])(?:\{([^}]*)\})?$/.exec(t);
          if (!m) return '';
          svg = cardSvg(m[1], m[2]); names.push(m[1] + m[2]);
          if (m[3] !== undefined) tag = `<span class="tag">${esc(m[3])}</span>`;
        }
        const rot = fan ? ((i - (n - 1) / 2) * 5).toFixed(1) : 0;
        return `<span class="slot${tag ? ' hl' : ''}" style="--rot:${rot}deg">${tag}${svg}</span>`;
      }).join('');
      if (!el.hasAttribute('aria-label')) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', names.join(', ')); }
    });
  }

  // ---------------- the game ----------------
  const SUITS = ['♠', '♥', '♦', '♣'];
  const LABELS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const G = { deck: [], p: [], d: [], phase: 'idle', reveal: false, timer: null, decisions: [], stats: null };
  const freshStats = () => ({ hands: 0, net: 0, decisions: 0, matches: 0, cost: 0 });
  G.stats = freshStats();

  function newDeck() {
    const deck = [];
    for (let k = 0; k < rules().decks; k++) for (const s of SUITS) LABELS.forEach((l, i) => deck.push({ label: l, suit: s, r: Math.min(10, i + 1) }));
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    return deck;
  }
  const ranks = (h) => h.map((c) => c.r);

  function cardEl(c, faceDown) {
    const tmp = document.createElement('span');
    tmp.innerHTML = faceDown ? cardSvg(null, null, 'face-down card') : cardSvg(c.label, c.suit, c.label + c.suit);
    return tmp.firstChild;
  }
  function renderHands() {
    const ph = $('#p-hand'), dh = $('#d-hand');
    ph.replaceChildren(...G.p.map((c) => cardEl(c, false)));
    dh.replaceChildren(...G.d.map((c) => cardEl(c, !G.reveal)));
    if (G.p.length) {
      const { e, how } = describeState(ranks(G.p));
      const sp = C.special2(ranks(G.p));
      $('#p-total').textContent = sp ? (sp === 'banBan' ? 'Ban-Ban' : 'Ban-Luck')
        : e.tier > 0 || e.bust ? `${e.label} (${e.total})` : `${e.total}${how ? ' · ' + how : ''}`;
    } else $('#p-total').textContent = '';
    if (G.d.length) {
      if (G.reveal) {
        const sp = C.special2(ranks(G.d));
        const e = C.evaluate(ranks(G.d), rules());
        $('#d-total').textContent = sp ? (sp === 'banBan' ? 'Ban-Ban' : 'Ban-Luck') : e.tier > 0 || e.bust ? `${e.label} (${e.total})` : String(e.total);
      } else $('#d-total').textContent = `${G.d.length} cards, face down`;
    } else $('#d-total').textContent = '';
    const playing = G.phase === 'player';
    const e = G.p.length ? C.evaluate(ranks(G.p), rules()) : null;
    $('#b-hit').disabled = !playing;
    $('#b-stand').disabled = !playing || (e && e.total < rules().playerMinStand);
    const sb = $('#b-surrender');
    sb.hidden = rules().surrender15 == null;
    sb.disabled = !playing || !C.canSurrender(ranks(G.p), rules());
    $('#b-deal').disabled = G.phase === 'player' || G.phase === 'dealer';
    renderCoach();
  }
  function setMsg(html) { $('#msg').innerHTML = html; }

  function deal() {
    clearTimeout(G.timer);
    G.deck = newDeck();
    G.p = [G.deck.pop(), G.deck.pop()];
    G.d = [G.deck.pop(), G.deck.pop()];
    G.reveal = false; G.decisions = [];
    const ps = C.special2(ranks(G.p)), ds = C.special2(ranks(G.d));
    const sp = C.settleSpecials(ps, ds, rules());
    if (sp !== null) {
      G.reveal = true;
      const name = (x) => (x === 'banBan' ? 'Ban-Ban' : 'Ban-Luck');
      let text;
      if (sp === 0) text = `Both sides have ${name(ps)}. Push.`;
      else if (sp > 0) text = `You have ${name(ps)}${ds ? ', which beats the banker\'s ' + name(ds) : ''}! Paid straight away.`;
      else text = `The banker turns over ${name(ds)}${ps ? ', which beats your ' + name(ps) : ''}. Settled straight away.`;
      finish(sp, text);
      return;
    }
    G.phase = 'player';
    setMsg('Your move. The banker has no Ban-Ban or Ban-Luck.');
    renderHands();
  }

  function recordDecision(action) {
    if (C.canSurrender(ranks(G.p), rules())) {
      // the only choice on a two-card 15 is surrender or hit
      const key = C.stateKey(ranks(G.p)), info = surInfo()[key];
      if (!info) return;
      const ok = (surChart()[key] === 1) === (action === 'surrender');
      G.stats.decisions++;
      if (ok) G.stats.matches++; else G.stats.cost += Math.abs(info.margin);
      G.decisions.push({ key, action, ok, margin: info.margin, mixed: false });
      return;
    }
    const e = C.evaluate(ranks(G.p), rules());
    if (e.terminal || e.total < rules().playerMinStand) return;
    const key = C.stateKey(ranks(G.p));
    const info = chartInfo()[key];
    const rec = playerChart()[key];
    if (!info) return;
    const mixed = info.hit > 0.1 && info.hit < 0.9;
    const ok = mixed || (rec === 1) === (action === 'hit');
    G.stats.decisions++;
    if (ok) G.stats.matches++;
    else G.stats.cost += Math.abs(info.margin);
    G.decisions.push({ key, action, ok, margin: info.margin, mixed });
  }

  function hit() {
    recordDecision('hit');
    G.p.push(G.deck.pop());
    const e = C.evaluate(ranks(G.p), rules());
    if (e.terminal) { dealerTurn(e.bust ? 'You bust. Your cards stay face down while the banker plays.' : e.n === 5 ? 'Five cards. Your hand is finished.' : '777!'); return; }
    renderHands();
  }
  function stand() { recordDecision('stand'); dealerTurn('You stand.'); }
  function surrender() {
    recordDecision('surrender');
    const loss = rules().surrender15 || 0;
    G.reveal = true;
    finish(loss ? -loss : 0, loss ? 'You surrender your 15 and lose half your bet.' : 'You surrender your 15 and take your bet back.');
  }

  function dealerTurn(lead) {
    G.phase = 'dealer';
    renderHands();
    const np = G.p.length;
    const policy = dealerPolicy();
    const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 60 : 520;
    let drew = 0;
    const step = () => {
      const r = ranks(G.d), e = C.evaluate(r, rules());
      let draw = false;
      if (!e.terminal) {
        if (e.total < rules().dealerMinStand) draw = true;
        else { const h = policy(r, np); draw = h >= 1 || (h > 0 && Math.random() < h); }
      }
      if (draw) {
        G.d.push(G.deck.pop()); drew++;
        setMsg(`${lead} The banker draws (${G.d.length} cards)…`);
        renderHands();
        G.timer = setTimeout(step, delay);
      } else {
        G.reveal = true;
        const pe = C.evaluate(ranks(G.p), rules()), de = C.evaluate(ranks(G.d), rules());
        finish(C.settle(pe, de, rules()), resultText(pe, de, drew));
      }
    };
    setMsg(`${lead} The banker is thinking…`);
    G.timer = setTimeout(step, delay);
  }

  function handName(e) {
    if (e.bust) return e.n === 5 ? `five-card bust (${e.total})` : `bust (${e.total})`;
    if (e.tier > 0) return e.label;
    return String(e.total);
  }
  function resultText(pe, de, drew) {
    const dn = `The banker ${drew ? 'drew ' + drew + ' and ' : ''}shows ${handName(de)}`;
    if (pe.bust && de.bust) return `${dn}. You both bust, so it's a push.`;
    if (pe.bust) return `${dn}. You went ${handName(pe)}${pe.mult > 1 ? ', which costs double' : ''}.`;
    if (de.bust) return `${dn}. You win with ${handName(pe)}.`;
    return `${dn} against your ${handName(pe)}.`;
  }

  function finish(result, text) {
    G.phase = 'done';
    G.stats.hands++; G.stats.net += result;
    const badge = result > 0 ? `<span class="badge win">+${result}</span>` : result < 0 ? `<span class="badge loss">−${-result}</span>` : '<span class="badge">push</span>';
    const pe = G.p.length === 5 ? C.evaluate(ranks(G.p), rules()) : null;
    const dragon = pe && !pe.bust ? `<span class="dragon-art msg">${DRAGON_SVG}</span>` : '';
    setMsg(`${badge}${dragon}<span>${esc(text)}</span>`);
    const wrong = G.decisions.filter((d) => !d.ok);
    $('#s-last').textContent = !G.decisions.length ? 'No real choices that hand: every move was forced.'
      : wrong.length ? `Off-chart that hand: ${wrong.map((d) => `${d.action} on ${d.key.startsWith('2|15|') ? 'two-card 15' : cellName(d.key)} (costs ${Math.abs(d.margin).toFixed(3)})`).join('; ')}.`
        : 'Every decision that hand matched the chart.';
    renderHands();
    renderStats();
  }
  function renderStats() {
    const s = G.stats;
    $('#s-hands').textContent = s.hands;
    const net = $('#s-net');
    net.textContent = (s.net > 0 ? '+' : '') + s.net;
    net.className = 'v ' + (s.net > 0 ? 'pos' : s.net < 0 ? 'neg' : '');
    $('#s-acc').textContent = s.decisions ? Math.round(100 * s.matches / s.decisions) + '%' : '–';
    $('#s-cost').textContent = s.cost.toFixed(2);
  }
  function renderCoach() {
    const rec = $('#coach-rec'), why = $('#coach-why');
    if (G.phase !== 'player') {
      rec.innerHTML = '<span class="pill forced">Waiting</span><span>' + (G.phase === 'dealer' ? 'Banker is playing.' : 'Deal a hand.') + '</span>';
      why.textContent = `Advice follows the strategy chart with ${bustLabel()}.`;
      $('#b-hit').classList.remove('suggest'); $('#b-stand').classList.remove('suggest');
      return;
    }
    const r = ranks(G.p), e = C.evaluate(r, rules());
    let pill, line, detail, sug = null;
    if (C.canSurrender(r, rules()) && surInfo()[C.stateKey(r)]) {
      const key = C.stateKey(r), info = surInfo()[key], give = surChart()[key] === 1;
      sug = give ? 'surrender' : 'hit';
      pill = `<span class="pill ${give ? 'stand' : 'hit'}">${give ? 'Surrender' : 'Hit'}</span>`;
      line = `Two-card ${e.soft ? 'A-4 (15)' : 'hard 15'}: you may surrender.`;
      detail = `Surrendering is worth ${fmt(info.surEV)} units; hitting averages ${fmt(info.hitEV)}.`;
    } else if (e.terminal || !chartInfo()[C.stateKey(r)] && e.total >= rules().playerMinStand) {
      pill = '<span class="pill forced">Done</span>'; line = 'Your hand is finished.'; detail = ''; sug = null;
    } else if (e.total < rules().playerMinStand) {
      pill = '<span class="pill forced">Must hit</span>'; line = `${e.total} is under 16.`;
      detail = 'You cannot stand below 16. No decision to make.'; sug = 'hit';
    } else {
      const key = C.stateKey(r), info = chartInfo()[key], hitIt = playerChart()[key] === 1;
      const mixed = info.hit > 0.1 && info.hit < 0.9;
      sug = hitIt ? 'hit' : 'stand';
      if (mixed) {
        pill = `<span class="pill mix">Either</span>`; line = `Close call on ${cellName(key)}.`;
        detail = `The solver hits ${Math.round(info.hit * 100)}% of the time here, so the banker can't read you. The difference is ${Math.abs(info.margin).toFixed(3)} units.`;
      } else {
        pill = `<span class="pill ${sug}">${sug}</span>`; line = `${cellName(key)}.`;
        detail = `Hitting here averages ${fmt(info.margin)} units compared with standing.`;
      }
    }
    if (!S.coach) { rec.innerHTML = '<span class="pill forced">Hidden</span><span>Advice is off.</span>'; why.textContent = 'Turn advice back on below, or check the session panel after the hand.'; sug = null; }
    else { rec.innerHTML = pill + `<span>${esc(line)}</span>`; why.textContent = detail; }
    $('#b-hit').classList.toggle('suggest', sug === 'hit');
    $('#b-stand').classList.toggle('suggest', sug === 'stand');
    $('#b-surrender').classList.toggle('suggest', sug === 'surrender');
  }

  function bindGame() {
    $('#b-deal').addEventListener('click', deal);
    $('#b-hit').addEventListener('click', hit);
    $('#b-stand').addEventListener('click', stand);
    $('#b-surrender').addEventListener('click', surrender);
    $('#b-reset').addEventListener('click', () => { G.stats = freshStats(); renderStats(); $('#s-last').textContent = 'Stats reset.'; });
    const co = $('#coach-on');
    co.checked = S.coach;
    co.addEventListener('change', () => { S.coach = co.checked; save(); renderCoach(); });
    document.addEventListener('keydown', (e) => {
      if ($('#play').hidden || e.target.closest('input,select,textarea')) return;
      if (e.key === 'h' && !$('#b-hit').disabled) hit();
      else if (e.key === 's' && !$('#b-stand').disabled) stand();
      else if (e.key === 'r' && !$('#b-surrender').disabled && !$('#b-surrender').hidden) surrender();
      else if ((e.key === 'd' || e.key === 'Enter') && !$('#b-deal').disabled && document.activeElement.tagName !== 'BUTTON') deal();
    });
  }

  // ---------------- Monte Carlo (web worker) ----------------
  const WORKER_SRC = `${window.CORE_SRC}
  onmessage = function (e) {
    var C = self.BanluckCore, m = e.data;
    var shoe = new C.Shoe(C.rng(m.seed), m.rules.decks);
    var pp = C.chartPolicy(m.playerChart, m.surChart);
    var dp = C.dealerChartPolicy(m.dealerChart);
    var sum = 0, sq = 0, w = 0, l = 0, pu = 0, t = {}, i = 0;
    var chunk = Math.max(5000, Math.floor(m.hands / 120));
    function bump(k) { t[k] = (t[k] || 0) + 1; }
    while (i < m.hands) {
      var end = Math.min(m.hands, i + chunk);
      for (; i < end; i++) {
        var h = C.playHand(shoe, m.rules, pp, dp), r = h.result;
        sum += r; sq += r * r;
        if (r > 0) w++; else if (r < 0) l++; else pu++;
        if (h.surrendered) bump('You: surrendered 15');
        if (h.pSpec) bump('You: ' + (h.pSpec === 'banBan' ? 'Ban-Ban' : 'Ban-Luck'));
        if (h.dSpec) bump('Banker: ' + (h.dSpec === 'banBan' ? 'Ban-Ban' : 'Ban-Luck'));
        if (h.pEval) {
          if (h.pEval.tier > 0) bump('You: ' + h.pEval.label);
          if (h.dEval.tier > 0) bump('Banker: ' + h.dEval.label);
          if (h.pEval.bust) bump(h.pEval.n === 5 ? 'You: five-card bust' : 'You: bust');
          if (h.dEval.bust) bump('Banker: bust');
          if (h.pEval.bust && h.dEval.bust) bump('Both bust (push)');
        }
      }
      var mean = sum / i, v = sq / i - mean * mean;
      postMessage({ type: 'progress', done: i, mean: mean, se: Math.sqrt(v / i) });
    }
    postMessage({ type: 'done', done: i, mean: sum / i, se: Math.sqrt((sq / i - (sum / i) * (sum / i)) / i), win: w / i, loss: l / i, push: pu / i, tally: t });
  };`;
  let worker = null, workerUrl = null;
  const MC = { points: [], exact: 0, total: 0 };

  function strategyChart(id) {
    return id === 'chart' ? V().pureChart : V().baselineCharts[id];
  }
  function exactFor(id) {
    return id === 'chart' ? V().chartEV : V().baselines[id].evVsEq;
  }
  function refreshMcLabels() {
    $('#mc-against').textContent = `The banker plays his optimal chart · ${bustLabel()}. Change the rule at the top.`;
    MC.exact = exactFor($('#mc-strategy').value);
    $('#mc-exact').textContent = fmt(MC.exact, 4) + ` (${pct(MC.exact)})`;
  }
  function stopMc() {
    if (worker) { worker.terminate(); worker = null; }
    $('#mc-run').disabled = false; $('#mc-stop').disabled = true;
  }
  function runMc() {
    stopMc();
    refreshMcLabels();
    const hands = +$('#mc-hands').value, id = $('#mc-strategy').value;
    if (!workerUrl) workerUrl = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    try { worker = new Worker(workerUrl); } catch (e) { $('#mc-status').textContent = 'This browser blocked the background worker, so the simulation cannot run here.'; return; }
    MC.points = []; MC.total = hands;
    $('#mc-run').disabled = true; $('#mc-stop').disabled = false;
    $('#mc-status').textContent = 'Dealing…';
    $('#mc-breakdown').innerHTML = '';
    const t0 = performance.now();
    worker.onmessage = (ev) => {
      const m = ev.data;
      MC.points.push({ n: m.done, mean: m.mean, se: m.se });
      $('#mc-bar').style.width = (100 * m.done / hands).toFixed(1) + '%';
      $('#mc-mean').textContent = fmt(m.mean, 4);
      $('#mc-ci').textContent = `per hand after ${m.done.toLocaleString()} hands · 95% range ${fmt(m.mean - 1.96 * m.se, 4)} to ${fmt(m.mean + 1.96 * m.se, 4)}`;
      drawMcChart();
      if (m.type === 'done') {
        const secs = (performance.now() - t0) / 1000;
        const z = (m.mean - MC.exact) / m.se;
        $('#mc-status').textContent = `The simulation landed ${Math.abs(z).toFixed(2)} standard errors from the exact answer${Math.abs(z) < 2 ? ', so they agree' : ''}. ${Math.round(m.done / secs).toLocaleString()} hands per second.`;
        renderBreakdown(m);
        stopMc();
      }
    };
    worker.postMessage({ rules: rules(), playerChart: strategyChart(id), surChart: surChart(), dealerChart: V().bankerChart, hands, seed: (Math.random() * 2 ** 31) | 0 });
  }
  function renderBreakdown(m) {
    const rows = [['Hands won', m.win], ['Hands lost', m.loss], ['Pushes', m.push]];
    const t = Object.entries(m.tally).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v / m.done]);
    $('#mc-breakdown').innerHTML = '<thead><tr><th>Outcome</th><th class="n">How often</th><th class="n">About 1 in</th></tr></thead><tbody>' +
      rows.concat(t).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${(v * 100).toFixed(2)}%</td><td class="n">${v > 0 ? Math.round(1 / v).toLocaleString() : '–'}</td></tr>`).join('') + '</tbody>';
  }

  function drawMcChart() {
    const svg = $('#mc-chart'), W = 560, H = 220, L = 56, R = 70, T = 14, B = 30;
    const pts = MC.points, ex = MC.exact;
    if (!pts.length) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="var(--muted)" font-size="13">Run a simulation to watch the average converge.</text>`; return; }
    const first = pts[Math.min(2, pts.length - 1)];
    const spread = Math.max(4 * first.se, 0.004);
    let lo = ex - spread, hi = ex + spread;
    pts.forEach((p) => { lo = Math.min(lo, p.mean); hi = Math.max(hi, p.mean); });
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const x = (n) => L + (W - L - R) * (n / MC.total);
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    // nice y ticks
    const step = niceStep((hi - lo) / 4);
    let ticks = '';
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-12; v += step) {
      ticks += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="1"/>` +
        `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)" font-family="var(--font-mono)">${fmt(v, step < 0.001 ? 4 : 3)}</text>`;
    }
    let xt = '';
    [0, 0.5, 1].forEach((f) => {
      const n = MC.total * f;
      xt += `<text x="${x(n)}" y="${H - 8}" text-anchor="${f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}" font-size="11" fill="var(--muted)" font-family="var(--font-mono)">${abbrev(n)}</text>`;
    });
    // 95% funnel around the exact value, using the per-hand spread
    const sd = pts[pts.length - 1].se * Math.sqrt(pts[pts.length - 1].n);
    let up = '', dn = '';
    const steps = 60;
    for (let i = 1; i <= steps; i++) {
      const n = Math.max(pts[0].n, MC.total * i / steps), w = 1.96 * sd / Math.sqrt(n);
      up += `${i === 1 ? 'M' : 'L'}${x(n).toFixed(1)},${y(Math.min(hi, ex + w)).toFixed(1)}`;
      dn = `L${x(n).toFixed(1)},${y(Math.max(lo, ex - w)).toFixed(1)}` + dn;
    }
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.n).toFixed(1)},${y(p.mean).toFixed(1)}`).join('');
    const last = pts[pts.length - 1];
    svg.innerHTML = ticks + xt +
      `<path d="${up}${dn}Z" fill="var(--stand)" fill-opacity="0.12" stroke="none"/>` +
      `<line x1="${L}" x2="${W - R}" y1="${y(ex)}" y2="${y(ex)}" stroke="var(--stand)" stroke-width="1.5" stroke-dasharray="5 4"/>` +
      `<text x="${W - R + 6}" y="${y(ex) + 4}" font-size="11" fill="var(--ink)">Exact</text>` +
      `<path d="${line}" fill="none" stroke="var(--cinnabar)" stroke-width="2" stroke-linejoin="round"/>` +
      `<circle cx="${x(last.n)}" cy="${y(last.mean)}" r="4" fill="var(--cinnabar)" stroke="var(--surface)" stroke-width="2"/>` +
      `<text x="${L}" y="${T - 2}" font-size="11" fill="var(--muted)">Running average, units per hand · shaded band: 95% range around exact</text>` +
      `<line id="mc-cross" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="var(--muted)" stroke-width="1" visibility="hidden"/>` +
      `<rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent" id="mc-hit"/>`;
    const hitR = svg.querySelector('#mc-hit'), cross = svg.querySelector('#mc-cross'), tip = $('#mc-tip');
    const move = (ev) => {
      const r = svg.getBoundingClientRect(), sx = (ev.clientX - r.left) * W / r.width;
      const n = (sx - L) / (W - L - R) * MC.total;
      let best = pts[0];
      for (const p of pts) if (Math.abs(p.n - n) < Math.abs(best.n - n)) best = p;
      cross.setAttribute('x1', x(best.n)); cross.setAttribute('x2', x(best.n)); cross.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.style.left = (x(best.n) * r.width / W) + 'px';
      tip.style.top = (y(best.mean) * r.height / H) + 'px';
      tip.textContent = `${best.n.toLocaleString()} hands: ${fmt(best.mean, 4)}`;
    };
    hitR.addEventListener('pointermove', move);
    hitR.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
  }
  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
  }
  function abbrev(n) { return n >= 1e6 ? (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(Math.round(n)); }

  function renderOffline() {
    const mc = D.mc;
    if (!mc) { $('#mc-offline').innerHTML = '<tbody><tr><td>No offline results bundled.</td></tr></tbody>'; return; }
    let html = '<thead><tr><th>Rules</th><th>Matchup</th><th class="n">Hands</th><th class="n">Simulated</th><th class="n">Exact</th><th class="n">z</th></tr></thead><tbody>';
    for (const [vid, runs] of Object.entries(mc.variants)) for (const r of runs) {
      html += `<tr${vid === S.variant ? ' class="cur"' : ''}><td>${esc(shortRules(D.variants[vid].rules))}</td><td>${esc(r.label)}</td><td class="n">${(r.hands / 1e6).toFixed(0)}M</td>` +
        `<td class="n">${fmt(r.mean, 4)} ± ${r.se.toFixed(4)}</td><td class="n">${fmt(r.exact, 4)}</td><td class="n">${r.z.toFixed(2)}</td></tr>`;
    }
    $('#mc-offline').innerHTML = html + '</tbody>';
  }

  // ---------------- strategy chart tab ----------------
  function cellHtml(info, rec, n, t, s) {
    if (!info) return '<td><div class="cell na" title="This hand cannot happen">—</div></td>';
    const H = rec === 1, mixed = info.hit > 0.1 && info.hit < 0.9;
    const strong = Math.abs(info.margin) >= 0.1;
    const name = cellName(`${n}|${t}|${s}`);
    const title = `${name}: ${H ? 'hit' : 'stand'}. Hit ${fmt(info.hitEV)}, stand ${fmt(info.standEV)} units per hand.` + (mixed ? ` The solver hits ${Math.round(info.hit * 100)}% of the time.` : '');
    const label = mixed ? (H ? 'Hit*' : 'Stand*') : H ? 'Hit' : 'Stand';
    const hb = info.hitEV >= info.standEV;
    const evs = `<span class="evs"><span${hb ? ' class="b"' : ''}>H ${fmt(info.hitEV, 2)}</span><span${hb ? '' : ' class="b"'}>S ${fmt(info.standEV, 2)}</span></span>`;
    return `<td><div class="cell ${H ? 'H' : 'S'}${strong ? ' strong' : ''}${mixed ? ' mixed' : ''}${M.key === `${n}|${t}|${s}` ? ' sel' : ''}" data-key="${n}|${t}|${s}" role="button" tabindex="0" title="${esc(title + ' Tap for the math.')}">${label}${evs}</div></td>`;
  }
  function renderChart() {
    const v = V(), info = chartInfo(), pure = playerChart();
    $('#chart-title').textContent = `Basic strategy (${bustLabel()})`;

    let html = '<thead><tr><th></th><th>2 cards</th><th>3 cards</th><th>4 cards</th></tr></thead><tbody>';
    const sur = surInfo(), surP = surChart(), mustHit = '<td><div class="cell forced">Must hit</div></td>';
    const surCell = (k) => {
      const x = sur[k];
      if (!x) return mustHit;
      const give = surP[k] === 1, strong = Math.abs(x.margin) >= 0.1;
      const title = `Two-card ${k.endsWith('s') ? 'A-4' : 'hard 15'}: ${give ? 'surrender' : 'hit'}. Surrender ${fmt(x.surEV)}, hit ${fmt(x.hitEV)} units per hand.`;
      return `<td><div class="cell ${give ? 'S' : 'H'}${strong ? ' strong' : ''}" title="${esc(title)}">${give ? 'Surrender' : 'Hit'}<span class="evs"><span${give ? ' class="b"' : ''}>R ${fmt(x.surEV, 2)}</span><span${give ? '' : ' class="b"'}>H ${fmt(x.hitEV, 2)}</span></span></div></td>`;
    };
    html += '<tr class="group"><th colspan="4">Hard hands: no Ace, or every Ace counted as 1</th></tr>';
    if (sur['2|15|h']) {
      html += `<tr><th class="rowh">15<small>may surrender on two cards</small></th>${surCell('2|15|h')}${mustHit}${mustHit}</tr>`;
      html += `<tr><th class="rowh">14 or less</th>${mustHit}${mustHit}${mustHit}</tr>`;
    } else html += `<tr><th class="rowh">15 or less</th>${mustHit}${mustHit}${mustHit}</tr>`;
    for (let t = 16; t <= 21; t++) {
      html += `<tr><th class="rowh">${t}</th>`;
      for (const n of [2, 3, 4]) { const k = `${n}|${t}|h`; html += cellHtml(info[k], pure[k], n, t, 'h'); }
      html += '</tr>';
    }
    html += '<tr class="group"><th colspan="4">Ace counted high: 11 on two cards, 10 on three</th></tr>';
    if (sur['2|15|s']) html += `<tr><th class="rowh">15<small>A + 4 on two cards</small></th>${surCell('2|15|s')}${mustHit}<td><div class="cell na">—</div></td></tr>`;
    for (let t = 16; t <= 21; t++) {
      const sub = t <= 20 ? `A + ${t - 11} on two cards` : 'three cards only';
      html += `<tr><th class="rowh">${t}<small>${sub}</small></th>`;
      for (const n of [2, 3]) { const k = `${n}|${t}|s`; html += cellHtml(info[k], pure[k], n, t, 's'); }
      html += '<td><div class="cell na" title="On four cards an Ace is always 1">—</div></td></tr>';
    }
    html += '<tr class="group"><th colspan="4">Five cards: your hand stops automatically</th></tr></tbody>';
    $('#strat').innerHTML = html;

    // banker chart: when to open each player (equilibrium banker strategy)
    const dc = v.bankerChart, dev = v.bankerEV || {};
    $('#banker-note').textContent = `For each of his hands, open or keep drawing depending on how many cards the player holds (${bustLabel()}). This is also how the banker plays in the Play tab.`;
    const NAMES = { 2: 'Two cards', 3: 'Three cards', 4: 'Four cards' };
    let bh = '';
    for (const n of [2, 3, 4]) {
      const rows = [];
      for (const s of ['h', 's']) {
        const ks = [];
        for (let t = 16; t <= 21; t++) { const k = `${n}|${t}|${s}`; if ([2, 3, 4, 5].some((np) => dc[np][k] !== undefined)) ks.push(k); }
        if (ks.length) rows.push({ head: s === 'h' ? 'Hard' : 'Ace counted high' }, ...ks.map((k) => ({ k })));
      }
      bh += `<div class="box"><div class="eyebrow">Banker holds ${NAMES[n].toLowerCase()}</div><div class="scroll"><table class="bank"><thead><tr><th></th><th colspan="4">Player holds</th></tr><tr><th></th><th>2 cards</th><th>3 cards</th><th>4 cards</th><th>5 cards</th></tr></thead><tbody>`;
      for (const r of rows) {
        if (r.head) { bh += `<tr class="group"><th colspan="5">${r.head}</th></tr>`; continue; }
        const [, t, s] = r.k.split('|');
        bh += `<tr><th class="rowh">${s === 's' ? 'A·' : ''}${t}</th>`;
        for (const np of [2, 3, 4, 5]) {
          const p = dc[np][r.k], ev = dev[np] && dev[np][r.k];
          if (p === undefined) { bh += '<td><div class="cell na">·</div></td>'; continue; }
          const draw = p >= 0.5, mixed = p > 0.1 && p < 0.9;
          const strong = ev ? Math.abs(ev[0] - ev[1]) >= 0.1 : !mixed;
          const lab = mixed ? (draw ? `Draw ${Math.round(p * 100)}%` : `Open ${Math.round((1 - p) * 100)}%`) : draw ? 'Draw' : 'Open';
          const evs = ev ? `<span class="evs"><span${ev[0] >= ev[1] ? ' class="b"' : ''}>O ${fmt(ev[0], 2)}</span><span${ev[1] > ev[0] ? ' class="b"' : ''}>D ${fmt(ev[1], 2)}</span></span>` : '';
          const title = `Banker ${n}-card ${s === 's' ? 'Ace-high ' : ''}${t} vs a player holding ${np} cards: ` +
            (mixed ? `draw ${Math.round(p * 100)}% of the time, open otherwise.` : draw ? 'keep drawing.' : 'open them now.') +
            (ev ? ` Banker's average: open ${fmt(ev[0], 3)}, draw ${fmt(ev[1], 3)}.` : '');
          bh += `<td><div class="cell ${draw ? 'H' : 'S'}${strong && !mixed ? ' strong' : ''}${mixed ? ' mixed' : ''}" title="${esc(title)}">${lab}${evs}</div></td>`;
        }
        bh += '</tr>';
      }
      bh += '</tbody></table></div></div>';
    }
    $('#banker').innerHTML = bh;
  }

  // ---------------- who has the edge ----------------
  const STRATS = [
    ['chart', 'The strategy chart'],
    ['standAtMin', 'Copy the banker: stand on 16+'],
    ['casino17', 'Casino habit: hit 16, stand 17+'],
    ['dragonChaser', 'Dragon chaser: always hit 4 cards'],
  ];
  function edgeFor(v, sid, col) {
    if (col === 'eq') return sid === 'chart' ? v.chartEV : v.baselines[sid].evVsEq;
    return sid === 'chart' ? v.chartVsBR : v.baselines[sid].evVsBR;
  }
  const edgeText = (x) => `${Math.abs(x * 100).toFixed(2)}%`;
  function renderEdge() {
    const v = V(), best = v.chartEV;
    $('#edge-ctx').textContent = `Both sides playing optimally · ${bustLabel()}`;
    const who = $('#edge-who'), val = $('#edge-val');
    who.textContent = best >= 0 ? "Player's edge" : "Banker's edge";
    val.textContent = edgeText(best);
    val.className = 'num ' + (best >= 0 ? 'pos' : 'neg');
    const amt = Math.abs(best);
    $('#edge-money').textContent = `Betting $10 a hand, you ${best >= 0 ? 'win' : 'lose'} about $${(amt * 10).toFixed(2)} a hand on average: roughly $${Math.round(amt * 1000)} over 100 hands.`;
    const run = D.mc && D.mc.variants[S.variant] && D.mc.variants[S.variant].find((r) => r.id === 'optimal');
    if (run) {
      const w = run.win * 100, pu = run.push * 100, l = run.loss * 100;
      $('#edge-wlp').innerHTML = `<div class="seg-win" style="flex:${w}"></div><div class="seg-push" style="flex:${pu}"></div><div class="seg-lose" style="flex:${l}"></div>`;
      $('#edge-wlp').setAttribute('aria-label', `You win ${w.toFixed(1)}% of hands, push ${pu.toFixed(1)}%, lose ${l.toFixed(1)}%.`);
      $('#edge-wlp-key').innerHTML = `<li><i class="seg-win"></i>You win <span class="mono">${w.toFixed(1)}%</span></li><li><i class="seg-push"></i>Push <span class="mono">${pu.toFixed(1)}%</span></li><li><i class="seg-lose"></i>You lose <span class="mono">${l.toFixed(1)}%</span></li>`;
    }
    const flip = (k, v, label) => { const o = D.variants[idOf(Object.assign({}, S, { [k]: v }))]; return o ? `${label}: ${edgeText(o.chartEV)} for the ${o.chartEV >= 0 ? 'player' : 'banker'}` : null; };
    const others = [
      ...['1', '2', '3'].filter((x) => x !== S.decks).map((x) => flip('decks', x, `${x} deck${x === '1' ? '' : 's'}`)),
      flip('bust', S.bust === '2' ? '1' : '2', `five-card bust ${S.bust === '2' ? '1×' : '2×'}`),
      flip('sur', S.sur === 'push' ? 'off' : 'push', SUR_NAME[S.sur === 'push' ? 'off' : 'push']),
      flip('d21', S.d21 === '3' ? '2' : '3', `五龙 21 pays ${S.d21 === '3' ? '2×' : '3×'}`),
    ].filter(Boolean);
    $('#edge-other').textContent = `Hands won and lost from ${(run ? run.hands / 1e6 : 20).toFixed(0)} million simulated hands. Bonus multiples sit on top of these counts. Flip one rule and the edge becomes: ${others.join('; ')}.`;
    renderCombos();

    const cols = [['eq', 'Optimal banker'], ['br', 'Banker who knows your strategy']];
    let max = 0;
    for (const [sid] of STRATS) for (const [c] of cols) max = Math.max(max, Math.abs(edgeFor(v, sid, c)));
    let html = '<thead><tr><th>Your strategy</th>' + cols.map(([c, n]) => `<th>${n}</th>`).join('') + '</tr></thead><tbody>';
    for (const [sid, nm] of STRATS) {
      const name = nm;
      html += `<tr><td>${esc(name)}</td>`;
      for (const [c] of cols) {
        const x = edgeFor(v, sid, c), w = (Math.abs(x) / max * 50).toFixed(1);
        html += `<td class="${c === 'eq' ? 'cur' : ''}"><div class="ebar"><div class="track"><div class="bar ${x >= 0 ? 'p' : 'b'}" style="${x >= 0 ? 'left:50%' : `left:${50 - w}%`};width:${w}%"></div></div>` +
          `<span class="v ${x >= 0 ? 'pos' : 'neg'}">${edgeText(x)}<small>${x >= 0 ? 'player' : 'banker'}</small></span></div></td>`;
      }
      html += '</tr>';
    }
    $('#edge-table').innerHTML = html + '</tbody>';
    const copy = -v.baselines.standAtMin.evVsEq;
    $('#edge-bank').textContent = `Holding the bank? Read the table from the other side. Playing the banker's chart, you keep ${edgeText(copy)} of every bet from players who copy the banker. With four of them betting $10 each, that is about $${(copy * 40).toFixed(2)} a round. "Knows your strategy" is a banker who has watched you long enough to exploit your exact chart.`;
  }

  // Every rule combination, for the Settings tab.
  function renderCombos() {
    const ids = Object.keys(D.variants).filter((id) => D.variants[id].rules.decks === rules().decks);
    $('#combos-decks').textContent = rules().decks === 1 ? '1 deck' : rules().decks + ' decks';
    let html = '<thead><tr><th>Five-card bust</th><th>Surrender 15</th><th>五龙 21</th><th class="n">Edge, both optimal</th><th class="n">Banker who knows your chart</th><th>Chart changes vs the base rules</th></tr></thead><tbody>';
    for (const id of ids) {
      const v = D.variants[id], r = v.rules, x = v.chartEV, y = v.chartVsBR;
      const base = D.variants[(r.decks > 1 ? r.decks + 'dk-' : '') + 'bust' + r.fiveCardBustMult], diff = [];
      for (const k of Object.keys(v.pureChart)) if (base.pureChart[k] !== undefined && base.pureChart[k] !== v.pureChart[k]) { const [n, t, so] = k.split('|'); diff.push(`${v.pureChart[k] ? 'hit' : 'stand'} ${n}-card ${so === 's' ? 'Ace-high ' : 'hard '}${t}`); }
      for (const [k, q] of Object.entries(v.surChart || {})) if (q === 1) diff.push(`surrender ${k.endsWith('s') ? 'A-4' : 'hard 15'}`);
      html += `<tr data-vid="${id}" class="${id === S.variant ? 'cur' : ''}" tabindex="0"><td>${r.fiveCardBustMult}×</td><td>${r.surrender15 == null ? 'Off' : 'On'}</td><td>${r.dragon21Bonus === false ? '2×' : '3×'}</td>` +
        `<td class="n ${x >= 0 ? 'pos' : 'neg'}">${edgeText(x)} <small>${x >= 0 ? 'player' : 'banker'}</small></td><td class="n ${y >= 0 ? 'pos' : 'neg'}">${edgeText(y)} <small>${y >= 0 ? 'player' : 'banker'}</small></td>` +
        `<td class="small">${diff.length ? esc(diff.join(', ')) : 'none'}</td></tr>`;
    }
    $('#combos').innerHTML = html + '</tbody>';
  }

  // ---------------- EV bars (why tab) and EV dumbbell (chart tab) ----------------
  function evTitle(key) {
    const [n, t, s] = key.split('|'), N = { 2: 'Two', 3: 'Three', 4: 'Four' }[n];
    if (s === 's') return n === '2' ? `A-${t - 11} (${t})` : `${N} cards, Ace as 10: ${t}`;
    return `${N}-card hard ${t}`;
  }
  function renderEvBars() {
    const info = chartInfo();
    $$('.evbars[data-ev]').forEach((el) => {
      const k = el.dataset.ev, x = info[k];
      if (!x) { el.innerHTML = ''; return; }
      const hb = x.hitEV >= x.standEV;
      const row = (lab, cls, val, best) => {
        const w = (Math.min(1, Math.abs(val)) * 50).toFixed(1);
        return `<div class="evrow${best ? ' best' : ''}"><span class="lab">${lab}</span><div class="evtrack"><div class="evbar ${cls}" style="${val >= 0 ? 'left:50%' : `left:${50 - w}%`};width:${w}%"></div></div><span class="val">${fmt(val, 2)}</span></div>`;
      };
      el.innerHTML = `<div class="ev-title">${esc(evTitle(k))}</div>` + row('Stand', 'S', x.standEV, !hb) + row('Hit', 'H', x.hitEV, hb) +
        `<div class="ev-note">${Math.abs(x.hitEV - x.standEV) < 0.005 ? 'A dead heat' : `${hb ? 'Hitting' : 'Standing'} is better by ${Math.abs(x.hitEV - x.standEV).toFixed(2)} units`} · ${bustLabel()}</div>`;
    });
  }
  function renderDumbbell() {
    const info = chartInfo(), pure = playerChart();
    const W = 320, L = 52, R = 14, T = 26, RH = 19, lo = -1.6, hi = 1.0;
    const x = (v) => L + (W - L - R) * (v - lo) / (hi - lo);
    const facets = [[2, 'Two cards'], [3, 'Three cards'], [4, 'Four cards']];
    $('#dumb').innerHTML = facets.map(([n, title]) => {
      const rows = [];
      for (const s of ['h', 's']) {
        const ks = [];
        for (let t = 16; t <= 21; t++) if (info[`${n}|${t}|${s}`]) ks.push(`${n}|${t}|${s}`);
        if (ks.length) rows.push({ head: s === 'h' ? 'Hard' : 'Ace high' }, ...ks.map((k) => ({ k })));
      }
      const H = T + rows.length * RH + 6;
      let g = '';
      for (const v of [-1.5, -1, -0.5, 0, 0.5, 1]) {
        g += `<line x1="${x(v)}" x2="${x(v)}" y1="${T - 6}" y2="${H - 4}" style="stroke:var(--${v === 0 ? 'muted' : 'line'})" stroke-width="1"/>` +
          `<text x="${x(v)}" y="${T - 12}" text-anchor="middle" font-size="10" style="fill:var(--muted)" font-family="var(--font-mono)">${v === 0 ? '0' : fmt(v, 1)}</text>`;
      }
      rows.forEach((r, i) => {
        const y = T + i * RH + RH / 2;
        if (r.head) { g += `<text x="0" y="${y + 4}" font-size="10.5" font-weight="600" style="fill:var(--muted)" letter-spacing=".04em">${r.head.toUpperCase()}</text>`; return; }
        const d = info[r.k], hitIt = pure[r.k] === 1, t = r.k.split('|')[1];
        const xs = x(d.standEV), xh = x(d.hitEV);
        const tip = `${evTitle(r.k)}: hit ${fmt(d.hitEV, 3)}, stand ${fmt(d.standEV, 3)}. Chart: ${hitIt ? 'hit' : 'stand'}.`;
        g += `<text x="${L - 10}" y="${y + 4}" text-anchor="end" font-size="11.5" style="fill:var(--ink)" font-family="var(--font-mono)">${r.k.endsWith('s') ? 'A·' : ''}${t}</text>` +
          `<line x1="${xs}" x2="${xh}" y1="${y}" y2="${y}" style="stroke:var(--muted)" stroke-width="2" stroke-linecap="round"/>` +
          `<circle cx="${xs}" cy="${y}" r="${hitIt ? 3.5 : 6}" style="fill:var(--stand);stroke:var(--surface)" stroke-width="2"/>` +
          `<circle cx="${xh}" cy="${y}" r="${hitIt ? 6 : 3.5}" style="fill:var(--cinnabar);stroke:var(--surface)" stroke-width="2"/>` +
          `<rect class="rowhit" x="0" y="${y - RH / 2}" width="${W}" height="${RH}" data-tip="${esc(tip)}"/>`;
      });
      return `<figure><figcaption class="eyebrow">${title}</figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}: expected value of hitting and standing for each total">${g}</svg><div class="tip" hidden></div></figure>`;
    }).join('');
    $$('#dumb figure').forEach((fig) => {
      const tip = fig.querySelector('.tip'), svg = fig.querySelector('svg');
      fig.querySelectorAll('.rowhit').forEach((r) => {
        const show = () => {
          const fr = fig.getBoundingClientRect(), rr = r.getBoundingClientRect();
          tip.textContent = r.dataset.tip; tip.hidden = false;
          tip.style.left = Math.min(Math.max(fr.width / 2, 120), fr.width - 120) + 'px';
          tip.style.top = (rr.top - fr.top) + 'px';
        };
        r.addEventListener('pointerenter', show);
        r.addEventListener('click', show);
      });
      svg.addEventListener('pointerleave', () => { tip.hidden = true; });
    });
  }

  // ---------------- show the math ----------------
  // Every chart cell can be opened to show the chance of each outcome, the EV sum,
  // and every hand in the cell. The numbers are recomputed in a worker by
  // js/exact.js (direct enumeration) and checked against the solver's values.
  const PAYOFFS = [-7, -3, -2, -1, 0, 1, 2, 3, 7];
  const PAY_LABEL = { 7: 'Win 7× (777)', 3: 'Win 3×', 2: 'Win 2×', 1: 'Win 1×', 0: 'Push', '-1': 'Lose 1×', '-2': 'Lose 2×', '-3': 'Lose 3×', '-7': 'Lose 7×' };
  const CAT_LABEL = ['Busts', 'Stops on 16', 'Ends on 17', 'Ends on 18', 'Ends on 19', 'Ends on 20', 'Ends on 21', 'Makes 五龙', 'Makes 五龙 21', 'Makes 777'];
  const RANK = (r) => (r === 1 ? 'A' : String(r));
  const chips = (ranks) => `<span class="rks">${ranks.map((r) => `<span class="rk">${RANK(r)}</span>`).join('')}</span>`;
  const pc1 = (p) => (p * 100).toFixed(1) + '%';
  const parseHand = (s) => s.split(' ').map(Number);
  const M = { key: '2|16|h', path: null, showAll: false, cache: new Map(), pending: new Map(), req: 0, mc: null };
  const MATH_SRC = `${window.CORE_SRC}
${window.EXACT_SRC}
  var engines = {};
  function engine(m) { return engines[m.vid] || (engines[m.vid] = self.BanluckExact.create(m.rules, m.pchart, m.bchart)); }
  function slim(E, ranks) {
    var X = self.BanluckExact, r = E.explain(X.fromRanks(ranks)), e = r.eval;
    return {
      ranks: ranks,
      eval: { n: e.n, total: e.total, soft: e.soft, bust: e.bust, tier: e.tier, terminal: e.terminal },
      stand: { cats: Array.from(r.stand.cats), catPay: r.stand.catPay, payoff: Array.from(r.stand.payoff), ev: r.stand.ev },
      hit: r.hit && { payoff: Array.from(r.hit.payoff), ev: r.hit.ev, rows: r.hit.rows.map(function (x) {
        return { rank: x.rank, left: x.left, rem: x.rem, prob: x.prob, child: X.cardsOf(x.child), n: x.eval.n, total: x.eval.total, bust: x.eval.bust, tier: x.eval.tier, terminal: x.eval.terminal, hits: x.hits, ev: x.ev };
      }) },
    };
  }
  function simulate(m) {
    var C = self.BanluckCore, rules = m.rules, pp = C.chartPolicy(m.pchart), dp = C.dealerChartPolicy(m.bchart), rand = C.rng(m.seed);
    var deck = [], r, k;
    for (r = 1; r <= 10; r++) for (k = 0; k < (r === 10 ? 16 : 4); k++) deck.push(r);
    m.ranks.forEach(function (c) { deck.splice(deck.indexOf(c), 1); });
    var hand = m.ranks, pe0 = C.evaluate(hand, rules), canHit = !pe0.terminal;
    var S = 0, S2 = 0, H = 0, H2 = 0, D = 0, D2 = 0, i = 0, n = m.n;
    function bank(d, idx, np, pe) {
      var dl = d.slice(), de = C.evaluate(dl, rules);
      while (!de.terminal) {
        if (de.total >= rules.dealerMinStand) { var q = dp(dl, np); if (!(q >= 1 || (q > 0 && rand() < q))) break; }
        dl.push(deck[idx++]); de = C.evaluate(dl, rules);
      }
      return C.settle(pe, de, rules);
    }
    function stats(s, s2) { var mean = s / i; return { mean: mean, se: Math.sqrt(Math.max(0, s2 / i - mean * mean) / i) }; }
    function step() {
      var end = Math.min(n, i + 25000);
      for (; i < end; i++) {
        var d;
        // fresh banker cards each time; Ban-Ban / Ban-Luck would already be settled, so redeal those
        do {
          for (var j = 0; j < 9; j++) { var x = j + Math.floor(rand() * (deck.length - j)), t = deck[j]; deck[j] = deck[x]; deck[x] = t; }
          d = [deck[0], deck[1]];
        } while (C.special2(d));
        var rs = bank(d, 2, hand.length, pe0);
        S += rs; S2 += rs * rs;
        if (canHit) {
          var p = hand.concat([deck[2]]), idx = 3, pe = C.evaluate(p, rules);
          while (!pe.terminal && (pe.total < rules.playerMinStand || pp(p) >= 1)) { p.push(deck[idx++]); pe = C.evaluate(p, rules); }
          var rh = bank(d, idx, p.length, pe);
          H += rh; H2 += rh * rh; D += rh - rs; D2 += (rh - rs) * (rh - rs);
        }
      }
      postMessage({ id: m.id, done: i, n: n, stand: stats(S, S2), hit: canHit ? stats(H, H2) : null, diff: canHit ? stats(D, D2) : null });
      if (i < n) setTimeout(step, 0);
    }
    step();
  }
  onmessage = function (e) {
    var m = e.data;
    if (m.type === 'explain') { var E = engine(m); postMessage({ id: m.id, out: m.hands.map(function (h) { return slim(E, h); }) }); }
    else if (m.type === 'mc') simulate(m);
  };`;
  let mathWorker = null, mathUrl = null;
  function mathCall(msg, cb) {
    if (!mathWorker) {
      try {
        mathUrl = mathUrl || URL.createObjectURL(new Blob([MATH_SRC], { type: 'text/javascript' }));
        mathWorker = new Worker(mathUrl);
        mathWorker.onmessage = (e) => { const f = M.pending.get(e.data.id); if (f) f(e.data); };
      } catch (err) { mathWorker = null; return false; }
    }
    const id = ++M.req;
    M.pending.set(id, cb);
    mathWorker.postMessage(Object.assign({ id, vid: S.variant, rules: rules(), pchart: playerChart(), bchart: V().bankerChart }, msg));
    return id;
  }
  const ckey = (ranks) => S.variant + '|' + ranks.join(',');
  // Run cb once every hand is computed (cached per rule variant).
  function withHands(list, cb) {
    const missing = list.filter((r) => !M.cache.has(ckey(r)));
    if (!missing.length) { cb(list.map((r) => M.cache.get(ckey(r)))); return; }
    const vid = S.variant;
    const ok = mathCall({ type: 'explain', hands: missing }, (d) => {
      d.out.forEach((x) => M.cache.set(vid + '|' + x.ranks.join(','), x));
      if (vid === S.variant) withHands(list, cb);
    });
    if (ok === false) $('#math-body').innerHTML = '<p class="small">This browser blocked background workers, so the math panel cannot run here.</p>';
  }

  // Outcome table for one or more columns of payoff distributions, with the EV sum under it.
  function outcomeTable(cols) {
    const live = PAYOFFS.map((x, i) => i).filter((i) => cols.some((c) => c.pay[i] > 0.00005)).reverse();
    let h = `<div class="scroll"><table class="data"><thead><tr><th>Outcome</th>${cols.map((c) => `<th class="n">${c.label}</th>`).join('')}</tr></thead><tbody>`;
    for (const i of live) h += `<tr><td>${PAY_LABEL[PAYOFFS[i]]}</td>${cols.map((c) => `<td class="n">${pc1(c.pay[i])}</td>`).join('')}</tr>`;
    h += `</tbody><tfoot><tr><td>EV per unit bet</td>${cols.map((c) => `<td class="n${c.best ? ' better' : ''}">${fmt(c.ev, 3)}</td>`).join('')}</tr></tfoot></table></div>`;
    for (const c of cols) {
      const terms = live.filter((i) => c.pay[i] > 0.00005).map((i) => `${PAYOFFS[i] > 0 ? '+' : PAYOFFS[i] < 0 ? '−' : ''}${Math.abs(PAYOFFS[i])} × ${pc1(c.pay[i])}`);
      h += `<p class="eq">${esc(c.label)}: ${terms.join('  ')}  = <b>${fmt(c.ev, 3)}</b></p>`;
    }
    return h;
  }

  function mathFacts(results, list) {
    const a = { stand: new Array(9).fill(0), hit: new Array(9).fill(0), sEV: 0, hEV: 0, bb: 0, b16: 0, bust: 0, safe: 0, win: 0 };
    results.forEach((r, j) => {
      const w = list[j][1];
      a.sEV += w * r.stand.ev; a.bb += w * r.stand.cats[0]; a.b16 += w * r.stand.cats[1];
      for (let i = 0; i < 9; i++) a.stand[i] += w * r.stand.payoff[i];
      if (r.hit) {
        a.hEV += w * r.hit.ev;
        for (let i = 0; i < 9; i++) a.hit[i] += w * r.hit.payoff[i];
        for (const x of r.hit.rows) { if (x.bust) a.bust += w * x.prob; else a.safe += w * x.left; }
      }
    });
    a.win = a.hit[5] + a.hit[6] + a.hit[7] + a.hit[8];
    return a;
  }

  // Plain-English reasons for a cell, built from its own numbers.
  function mathWhy(key, a, info) {
    const [n, t, s] = key.split('|').map((x, i) => (i < 2 ? +x : x));
    const out = [];
    const d = a.hEV - a.sEV, unseen = 52 * rules().decks - n;
    out.push(Math.abs(d) < 0.005 ? `Hitting and standing are within ${Math.abs(d).toFixed(3)} units of each other: a dead heat.`
      : `${d > 0 ? 'Hitting' : 'Standing'} is better by ${Math.abs(d).toFixed(3)} units per hand.`);
    if (s === 'h') {
      out.push(`<b>If you stand</b>, the banker busts ${pc1(a.bb)} of the time against a ${n}-card hand` +
        (a.b16 > 0.005 ? ` and stops on 16 another ${pc1(a.b16)}` : '') + '. ' +
        (t === 16 ? 'A standing 16 only wins when he busts: any banker total of 16 or more ties or beats it.'
          : `You win when he busts or stops below ${t}.`) +
        (n === 2 ? ' Against two cards he can\'t tell your hand from a 20, so he keeps drawing.' : n === 3 ? ' Once you\'ve drawn, he expects 17 or better and plays accordingly.' : ' Half of four-card players have silently busted, so he often settles for 16 and opens them.'));
      const base = 4 * (21 - t);
      out.push(`<b>If you hit</b>, ${pc1(a.bust)} of the cards bust you: on average only ${a.safe.toFixed(1)} of the ${unseen} unseen cards keep you alive` +
        (n > 2 && t >= 12 ? ` (a two-card ${t} has ${base}). That is card removal: the small cards that built your hand are no longer in the deck.` : '.') +
        (n === 4 ? ` But every card that doesn't bust you makes 五龙, paid 2×${rules().dragon21Bonus === false ? '' : ' (3× on 21)'}, so ${pc1(a.win)} of hits win.` : '') +
        (n === 4 && rules().fiveCardBustMult === 2 ? ' A bust on the fifth card costs you 2×.' : ''));
    } else if (n === 2) {
      out.push('<b>The third card can\'t bust you.</b> The Ace drops from 11 to 10 or 1 to absorb it, so a hit is a free look at a better hand and a step towards 五龙.');
    } else {
      out.push('<b>The fourth card can\'t bust you.</b> The Ace drops from 10 to 1, so you land on (total − 9) plus the new card. From there you are one card from 五龙.');
    }
    if (info.hit > 0.1 && info.hit < 0.9) out.push(`The solver mixes here, hitting about ${Math.round(info.hit * 100)}% of the time, so the banker can't read you. Either choice costs almost nothing.`);
    if (key === '4|17|h') out.push(rules().fiveCardBustMult === 2 ? 'With the 1× rule a five-card bust costs only 1, and hitting becomes the better play.' : 'With the 2× rule a five-card bust costs 2, and standing becomes the better play.');
    return out.map((x) => `<p>${x}</p>`).join('');
  }

  function openMath(key, scroll) {
    M.key = key; M.path = null; M.showAll = false; M.mc = null;
    $$('#strat .cell.sel').forEach((c) => c.classList.remove('sel'));
    const cell = $(`#strat .cell[data-key="${key}"]`);
    if (cell) cell.classList.add('sel');
    renderMath();
    if (scroll) $('#math').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function renderMath() {
    const v = V(), key = M.key, list = v.hands[key], info = v.chart[key];
    if (!list) return;
    const body = $('#math-body');
    const hitIt = playerChart()[key] === 1, mixed = info.hit > 0.1 && info.hit < 0.9;
    const head = `<div class="math-head"><h3>${esc(evTitle(key))}</h3><span class="pill ${hitIt ? 'hit' : 'stand'}">${hitIt ? 'Hit' : 'Stand'}</span>` +
      `<span class="evs">Hit ${fmt(info.hitEV)} · Stand ${fmt(info.standEV)} · ${bustLabel()}</span></div>`;
    body.innerHTML = head + '<p class="small">Working it out…</p>';
    withHands(list.map((x) => parseHand(x[0])), (results) => {
      if (M.key !== key) return;
      const a = mathFacts(results, list), hb = a.hEV > a.sEV;
      const many = list.length > 12 && !M.showAll;
      const rows = (many ? list.slice(0, 12) : list).map((x, j) => {
        const r = results[j];
        let safe = 0; for (const y of r.hit.rows) if (!y.bust) safe += y.left;
        const sel = M.path && M.path.length === 1 && M.path[0].join(' ') === x[0];
        return `<tr class="pick${sel ? ' on' : ''}" data-hand="${x[0]}" tabindex="0"><td>${chips(r.ranks)}</td><td class="n">${pc1(x[1])}</td><td class="n">${safe} of ${52 * rules().decks - r.ranks.length}</td>` +
          `<td class="n${r.stand.ev >= r.hit.ev ? ' better' : ''}">${fmt(r.stand.ev, 3)}</td><td class="n${r.hit.ev > r.stand.ev ? ' better' : ''}">${fmt(r.hit.ev, 3)}</td></tr>`;
      }).join('');
      body.innerHTML = head +
        `<div class="math-why">${mathWhy(key, a, info)}</div>` +
        `<div class="math-grid">` +
        `<div class="box"><h3>Chance of each outcome</h3><p class="small">All hands in this cell, weighted by how often you hold them. EV is the sum of each result times its chance.</p>` +
        outcomeTable([{ label: 'Stand', pay: a.stand, ev: a.sEV, best: !hb }, { label: 'Hit', pay: a.hit, ev: a.hEV, best: hb }]) + '</div>' +
        `<div class="box"><h3>The hands in this cell</h3><p class="small">Same total, different cards. Which cards you hold changes what is left in the deck (card removal), so each hand has its own EVs. Tap one for its full working.</p>` +
        `<div class="scroll"><table class="data"><thead><tr><th>Hand</th><th class="n">How often</th><th class="n">Safe next cards</th><th class="n">Stand</th><th class="n">Hit</th></tr></thead><tbody>${rows}</tbody></table></div>` +
        (many ? `<button type="button" class="btn ghost" id="math-all">Show all ${list.length} hands</button>` : '') + '</div>' +
        `</div><div id="math-hand"></div>`;
      $$('#math-body tr.pick').forEach((tr) => {
        const go = () => { M.path = [parseHand(tr.dataset.hand)]; M.mc = null; renderMath(); $('#math-hand').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
        tr.addEventListener('click', go);
        tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      });
      const all = $('#math-all');
      if (all) all.addEventListener('click', () => { M.showAll = true; renderMath(); });
      if (!M.path) M.path = [parseHand(list[0][0])];
      renderMathHand();
    });
  }

  function handDesc(e) {
    if (e.bust) return `${e.n === 5 ? 'five-card ' : ''}bust (${e.total})`;
    if (e.tier === 3) return '777';
    if (e.n === 5) return e.total === 21 ? '五龙 21' : '五龙';
    return `${e.soft ? 'Ace-high ' : ''}${e.total}`;
  }
  function thenLabel(x) {
    if (x.bust) return x.n === 5 ? 'Five-card bust' : 'Bust';
    if (x.tier === 3) return '777';
    if (x.n === 5) return x.total === 21 ? '五龙 21' : '五龙';
    if (x.total < rules().playerMinStand) return 'Must hit';
    return x.hits >= 0.5 ? 'Hit (chart)' : 'Stand';
  }
  function renderMathHand() {
    const box = $('#math-hand');
    if (!box || !M.path) return;
    const ranks = M.path[M.path.length - 1];
    withHands([ranks], ([r]) => {
      if (!M.path || M.path[M.path.length - 1] !== ranks) return;
      const crumbs = M.path.map((p, i) => (i === M.path.length - 1 ? `<span>${chips(p)}</span>` : `<button type="button" data-i="${i}">${chips(p)}</button><span aria-hidden="true">→</span>`)).join('');
      const top = M.path.length === 1 ? (V().hands[M.key] || []).find((x) => x[0] === ranks.join(' ')) : null;
      let check = '';
      if (top) {
        const ok = Math.abs(top[2] - r.stand.ev) < 1e-4 && Math.abs(top[3] - r.hit.ev) < 1e-4;
        check = `<div class="check"><span>Solver: stand <span class="mono">${fmt(top[2], 4)}</span>, hit <span class="mono">${fmt(top[3], 4)}</span></span>` +
          `<span>Recomputed in your browser: stand <span class="mono">${fmt(r.stand.ev, 4)}</span>, hit <span class="mono">${fmt(r.hit.ev, 4)}</span></span>` +
          `<span class="${ok ? 'ok' : 'bad'}">${ok ? '✓ match' : '✗ mismatch'}</span></div>`;
      }
      let st = `<div class="box"><h3>${r.hit ? 'If you stand' : 'Your hand is finished'}: how the banker finishes</h3>` +
        `<p class="small">He plays the banker's chart against a ${r.eval.n}-card player.</p>` +
        `<div class="scroll"><table class="data"><thead><tr><th>Banker</th><th class="n">Chance</th><th class="n">You get</th><th class="n">= EV share</th></tr></thead><tbody>`;
      r.stand.cats.forEach((p, i) => { if (p > 0.00005) st += `<tr><td>${CAT_LABEL[i]}</td><td class="n">${pc1(p)}</td><td class="n">${fmt(r.stand.catPay[i], 0)}</td><td class="n">${fmt(p * r.stand.catPay[i], 3)}</td></tr>`; });
      st += `</tbody><tfoot><tr><td colspan="3">EV of standing</td><td class="n">${fmt(r.stand.ev, 3)}</td></tr></tfoot></table></div></div>`;
      let hi = '';
      if (r.hit) {
        hi = `<div class="box"><h3>If you hit: your next card</h3><p class="small">Then you keep following the chart. Tap a new hand to see its own working.</p>` +
          `<div class="scroll"><table class="data"><thead><tr><th>Card</th><th class="n">Left</th><th class="n">Chance</th><th>New hand</th><th>Then</th><th class="n">Worth</th><th class="n">= EV share</th></tr></thead><tbody>`;
        for (const x of r.hit.rows) {
          hi += `<tr><td>${chips([x.rank])}</td><td class="n">${x.left} of ${x.rem}</td><td class="n" title="${x.left} ÷ ${x.rem} = ${pc1(x.left / x.rem)} before adjusting for the banker's cards">${pc1(x.prob)}</td>` +
            `<td><button type="button" class="drill" data-child="${x.child.join(' ')}">${chips(x.child)}</button></td><td>${thenLabel(x)}</td><td class="n">${fmt(x.ev, 3)}</td><td class="n">${fmt(x.prob * x.ev, 3)}</td></tr>`;
        }
        hi += `</tbody><tfoot><tr><td colspan="6">EV of hitting</td><td class="n">${fmt(r.hit.ev, 3)}</td></tr></tfoot></table></div>` +
          '<p class="small">"Chance" is cards left ÷ cards unseen, nudged slightly because you already know the banker\'s two cards are not Ban-Ban or Ban-Luck. That makes Aces and tens a little more likely to still be in the deck.</p></div>';
      }
      const mc = M.mc && M.mc.key === ckey(ranks) ? M.mc : null;
      const mcLine = !mc ? '' : (() => {
        const ci = (x) => `${fmt(x.mean, 3)} ± ${(1.96 * x.se).toFixed(3)}`;
        const done = mc.done >= mc.n;
        return `<span class="small">${mc.done.toLocaleString()} deals · stand ${ci(mc.stand)}${mc.hit ? ` · hit ${ci(mc.hit)} · hit − stand ${ci(mc.diff)}` : ''} (95% ranges)` +
          (done ? `. Exact: stand ${fmt(r.stand.ev, 3)}${r.hit ? `, hit ${fmt(r.hit.ev, 3)}, difference ${fmt(r.hit.ev - r.stand.ev, 3)}` : ''}.` : '…') + '</span>';
      })();
      box.innerHTML = `<div class="box"><div class="crumbs">${crumbs}<span>= ${esc(handDesc(r.eval))}</span></div>${check}` +
        `<div class="math-grid hand">${st}${hi}</div>` +
        `<div class="verify"><button type="button" class="btn ghost" id="math-mc"${mc && mc.done < mc.n ? ' disabled' : ''}>Deal this hand 200,000 times</button>${mcLine}</div>` +
        '<p class="small">The simulation deals the rest of a real shuffled deck to the banker and plays both charts out, as an independent check on the exact numbers above.</p></div>';
      $$('#math-hand .crumbs button').forEach((b) => b.addEventListener('click', () => { M.path = M.path.slice(0, +b.dataset.i + 1); M.mc = null; renderMathHand(); }));
      $$('#math-hand button.drill').forEach((b) => b.addEventListener('click', () => { M.path = M.path.concat([parseHand(b.dataset.child)]); M.mc = null; renderMathHand(); }));
      $('#math-mc').addEventListener('click', () => {
        M.mc = { key: ckey(ranks), done: 0, n: 200000, stand: { mean: 0, se: 0 } };
        renderMathHand();
        mathCall({ type: 'mc', ranks, n: 200000, seed: (Math.random() * 2 ** 31) | 0 }, (d) => {
          if (!M.mc || M.mc.key !== ckey(ranks)) return;
          Object.assign(M.mc, d);
          renderMathHand();
        });
      });
    });
  }

  // ---------------- why tab: same total, different value ----------------
  function renderWhySame() {
    const el = $('#same-table');
    if (!el) return;
    const w = V().why, pure = playerChart();
    const rowsK = ['2|16|h', '3|16|h', '4|16|h', '2|17|h', '3|17|h', '4|17|h'];
    let h = '<thead><tr><th>Hand</th><th class="n">Stand EV</th><th class="n">Banker busts</th><th class="n">Banker stops on 16</th><th class="n">Hit EV</th><th class="n">You bust on the hit</th><th class="n">Safe next cards</th><th>Chart</th></tr></thead><tbody>';
    for (const k of rowsK) {
      const x = w[k], [n, t] = k.split('|'), hb = x.hit > x.stand;
      h += `<tr><td>${n}-card hard ${t}</td><td class="n${hb ? '' : ' better'}">${fmt(x.stand, 3)}</td><td class="n">${pc1(x.bankerBust)}</td><td class="n">${pc1(x.banker16)}</td>` +
        `<td class="n${hb ? ' better' : ''}">${fmt(x.hit, 3)}</td><td class="n">${pc1(x.bust)}</td><td class="n">${x.safe.toFixed(1)}</td><td>${pure[k] === 1 ? 'Hit' : 'Stand'}</td></tr>`;
    }
    el.innerHTML = h + '</tbody>';
    $$('[data-why]').forEach((s) => {
      const [k, f, vid] = s.dataset.why.split(':'), x = D.variants[vid || S.variant].why[k];
      s.textContent = f === 'safe' ? x.safe.toFixed(1) : ['stand', 'hit'].includes(f) ? fmt(x[f], 2) : pc1(x[f]);
    });
    const two = w['2|16|h'];
    $('#eq-16').innerHTML = outcomeTable([{ label: 'Stand', pay: two.standPay, ev: two.stand, best: two.stand >= two.hit }, { label: 'Hit', pay: two.hitPay, ev: two.hit, best: two.hit > two.stand }]);
    const a = D.variants.bust1.why['4|17|h'], b = D.variants.bust2.why['4|17|h'];
    $('#eq-17').innerHTML = outcomeTable([{ label: 'Stand', pay: b.standPay, ev: b.stand }, { label: 'Hit, 1× bust', pay: a.hitPay, ev: a.hit, best: a.hit > a.stand }, { label: 'Hit, 2× bust', pay: b.hitPay, ev: b.hit }]);
  }

  // ---------------- card counting tab ----------------
  // Count A: A-4 +1, 5-9 0, 10-K -1 (rank index 0 = Ace). Balanced: 16 up, 16 down per deck.
  const TAG = [1, 1, 1, 1, 0, 0, 0, 0, 0, -1];
  const RANK_NAMES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10-K'];
  const CT = () => D.counting && D.counting.variants[S.variant];
  const signed = (x, d = 0) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d);
  const edgeWord = (x) => `${Math.abs(x * 100).toFixed(2)}% ${x >= 0 ? 'player' : 'banker'}`;
  function renderCounting() {
    const c = CT(), r = rules();
    const thr = c && c.fit.threshold;
    // running count -> true count helper
    let th = '<thead><tr><th>Cards left</th><th class="n">Decks left</th><th>True count</th>' + (thr != null && thr < 12 ? '<th class="n">Bet big from running count</th>' : '') + '</tr></thead><tbody>';
    for (const f of [0.75, 0.5, 0.25]) {
      const left = Math.round(52 * r.decks * f), dl = left / 52;
      th += `<tr><td>${left} of ${52 * r.decks}</td><td class="n">${dl.toFixed(2)}</td><td>running count ${dl < 1 ? '× ' + (1 / dl).toFixed(1) : '÷ ' + dl.toFixed(1)}</td>` +
        (thr != null && thr < 12 ? `<td class="n">${signed(Math.ceil(thr * dl - 1e-9))}</td>` : '') + '</tr>';
    }
    $('#cnt-tc').innerHTML = th + '</tbody>';
    if (!c) { $('#cnt-verdict-head').textContent = 'No counting data bundled.'; return; }
    $('#cnt-ctx').textContent = `Rules at the top: ${shortRules(r)}.`;
    const base = c.base, b = c.fit.b;
    const set = (id, txt, x) => { const el = $(id); el.textContent = txt; el.className = 'v' + (x === undefined ? '' : x >= 0 ? ' pos' : ' neg'); };
    set('#cnt-base', edgeWord(base), base);
    set('#cnt-slope', `${b >= 0 ? '+' : '−'}${Math.abs(b * 100).toFixed(2)}% to you`);
    set('#cnt-thr', thr == null ? 'never' : base >= 0 ? `any count above ${signed(thr, 1)}` : thr > 8 ? `${signed(thr, 1)} (rare)` : `true count ${signed(thr, 1)}`);
    set('#cnt-ahead', Math.round(c.ahead * 100) + '%');
    let head, text;
    if (base >= 0) {
      head = 'You start ahead: press when the count rises';
      text = `A fresh deck already favours you by ${Math.abs(base * 100).toFixed(2)}%. Each +1 of true count adds about ${(b * 100).toFixed(2)}%. Raise your bet as the count climbs; below a true count of ${signed(thr, 1)} the banker takes over, so drop to the minimum.`;
    } else if (thr != null && thr <= 6) {
      head = `Bet big from a true count of ${signed(Math.ceil(thr))}`;
      text = `A fresh deck favours the banker by ${Math.abs(base * 100).toFixed(2)}%. Each +1 of true count is worth about ${(b * 100).toFixed(2)}% to you, so you pull ahead from about ${signed(thr, 1)}. In the sampled part-dealt decks you were ahead ${Math.round(c.ahead * 100)}% of the time. Bet big then, the minimum otherwise.`;
    } else {
      head = 'Counting can\'t get you an edge under these rules';
      text = `A fresh deck favours the banker by ${Math.abs(base * 100).toFixed(2)}%, and each +1 of true count is only worth about ${(b * 100).toFixed(2)}%: you'd need ${thr == null ? 'more than any deck reaches' : signed(thr, 1)}, which a deck hardly ever gets to (you were ahead in ${Math.round(c.ahead * 100)}% of sampled decks). The count only tells you when you're losing less. Bet the minimum${r.surrender15 == null ? ', or find a table that allows surrender on 15' : ''}.`;
    }
    $('#cnt-verdict-head').textContent = head;
    $('#cnt-verdict').textContent = text;
    let t = '<thead><tr><th>True count</th><th class="n">Your edge (fitted)</th><th class="n">Sampled decks</th><th class="n">Their average edge</th><th class="n">You ahead in</th><th>Bet</th></tr></thead><tbody>';
    for (let tc = -4; tc <= 8; tc++) {
      const fit = c.fit.a + b * tc, bin = c.bins.find((x) => x.tc === tc), ok = bin && bin.n >= 5;
      t += `<tr class="${fit >= 0 ? 'go' : ''}"><td>${signed(tc)}</td><td class="n ${fit >= 0 ? 'pos' : 'neg'}">${pct(fit)}</td><td class="n">${bin ? bin.n : 0}</td>` +
        `<td class="n">${ok ? pct(bin.edge) : '–'}</td><td class="n">${ok ? Math.round(bin.ahead * 100) + '%' : '–'}</td><td>${fit >= 0 ? '<b>Big</b>' : 'Minimum'}</td></tr>`;
    }
    $('#cnt-table').innerHTML = t + '</tbody>';
    // effect of removal
    $('#cnt-eor-ctx').textContent = `The exact change in your edge when one card of each rank is gone from a fresh ${r.decks === 1 ? 'deck' : r.decks + '-deck shoe'} (${shortRules(r)}). Ranks whose removal helps you get +1, ranks whose removal hurts you get −1. Under these rules count A tracks these numbers with a correlation of ${c.systems['Count A (A-4 +1, 5-9 0, 10-K -1)'].toFixed(2)} (1 = perfect).`;
    const mx = Math.max(...c.eor.map(Math.abs)) || 1;
    $('#cnt-eor').innerHTML = c.eor.map((x, i) => {
      const w = (Math.abs(x) / mx * 50).toFixed(1), tg = TAG[i];
      return `<div class="eor-row"><span class="lab">${RANK_NAMES[i]}</span><div class="eor-track"><div class="eor-bar ${x >= 0 ? 'p' : 'm'}" style="${x >= 0 ? 'left:50%' : `left:${50 - w}%`};width:${w}%"></div></div>` +
        `<span class="val">${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(3)}%</span><span class="tag ${tg > 0 ? 'p' : tg < 0 ? 'm' : 'z'}">${signed(tg)}</span></div>`;
    }).join('');
    let sy = '<thead><tr><th>Counting system</th><th class="n">Tracks these numbers (1 = perfect)</th></tr></thead><tbody>';
    for (const [n, v] of Object.entries(c.systems)) sy += `<tr${n.startsWith('Count A') ? ' class="cur"' : ''}><td>${esc(n)}</td><td class="n">${v.toFixed(2)}</td></tr>`;
    $('#cnt-sys').innerHTML = sy + '</tbody>';
    renderBankerCount();
  }
  function renderBankerCount() {
    const bk = D.counting && D.counting.banker, el = $('#cnt-banker');
    if (!bk || !bk.fresh) { el.innerHTML = ''; return; }
    const ids = Object.keys(bk.fresh), p = (x) => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(3) + '%';
    let t = `<div class="scroll"><table class="data"><thead><tr><th>Rules</th><th class="n">Reshuffled every round</th><th class="n">One shoe dealt through</th><th class="n">Banker's edge without counting</th></tr></thead><tbody>`;
    for (const id of ids) {
      const f = bk.fresh[id], d = bk.through && bk.through[id];
      t += `<tr${id === S.variant ? ' class="cur"' : ''}><td>${esc(shortRules(f.rules))}</td><td class="n">${p(f.gain)} <small>± ${(f.se * 100).toFixed(3)}</small></td><td class="n">${d ? p(d.gain) + ` <small>± ${(d.se * 100).toFixed(3)}</small>` : '–'}</td><td class="n">${(f.steady * 100).toFixed(2)}%</td></tr>`;
    }
    t += '</tbody></table></div>';
    const one = bk.fresh.bust2, thr1 = bk.through && bk.through.bust2;
    el.innerHTML = `<p><b>It turns out to be worth very little inside one round.</b> In a simulated game with ${bk.players} players, a banker who keeps count of every hand he opens and changes his open-or-draw decisions with it gains about ${one ? p(one.gain) : '0%'} per player per round over the same banker without the count. Before most decisions he has seen only one or two opened hands, which barely moves the count, and few of his decisions are close.</p>` +
      `<p>When one deck is dealt through, he can count the earlier rounds too, and the count is worth more: about ${thr1 ? p(thr1.gain) : '–'} per player per round under the 2× rule. That is small next to what a counting <i>player</i> gets from raising bets at a high count, because the banker can't choose how much is bet against him.</p>` +
      t + `<p class="small">Gain per player per round, in units of one player's bet, with the standard error. Each banker plays the same shuffled decks with and without the count, so small differences are measured precisely: ${(one.rounds / 1e6).toFixed(1)}M rounds per row. Players play the chart and bet flat. The banker opens each player his chart says to open at his current hand, then draws if anyone is left. His count decisions come from exact open-vs-draw values on part-seen decks. The last column is the banker's average take per player in this multi-player game.</p>`;
  }

  // Practice drill: deal rounds from one shoe, everyone's cards turned over.
  const DR = { shoe: [], decks: 0, rc: 0, rounds: 0, right: 0, phase: 'idle', timer: null, seats: [] };
  function drNewShoe() { DR.decks = rules().decks; DR.shoe = newDeck(); DR.rc = 0; }
  function drStats() {
    $('#dr-rounds').textContent = DR.rounds;
    $('#dr-acc').textContent = DR.rounds ? Math.round(100 * DR.right / DR.rounds) + '%' : '–';
    $('#dr-left').textContent = DR.shoe.length ? DR.shoe.length : '–';
  }
  function drRender(faceDown) {
    $('#dr-table').innerHTML = '';
    for (const s of DR.seats) {
      const row = document.createElement('div');
      row.className = 'dr-seat';
      row.innerHTML = `<span class="who">${esc(s.who)}<small>${esc(s.note || '')}</small></span><span class="dr-cards"></span>`;
      row.querySelector('.dr-cards').replaceChildren(...s.cards.map((c) => cardEl(c, faceDown)));
      $('#dr-table').appendChild(row);
    }
  }
  function drDeal() {
    clearTimeout(DR.timer);
    const R = rules(), np = +$('#dr-players').value, need = (np + 1) * 5;
    let note = '';
    if (DR.decks !== R.decks || DR.shoe.length < need) { if (DR.decks) note = 'New shoe: the count starts again from 0. '; drNewShoe(); }
    const draw = () => DR.shoe.pop(), sp = (h) => C.special2(ranks(h));
    const pc = playerChart(), sc = surChart(), bpol = C.dealerChartPolicy(V().bankerChart);
    const seats = Array.from({ length: np }, (_, i) => ({ who: 'Player ' + (i + 1), cards: [draw()] }));
    const banker = { who: 'Banker', cards: [draw()] };
    for (const s of seats) s.cards.push(draw());
    banker.cards.push(draw());
    const bs = sp(banker.cards), name = (x) => (x === 'banBan' ? 'Ban-Ban' : 'Ban-Luck');
    for (const s of seats) {
      const ps = sp(s.cards);
      if (ps) { s.note = name(ps); continue; }
      if (bs) { s.note = 'settled'; continue; }
      if (C.canSurrender(ranks(s.cards), R) && sc[C.stateKey(ranks(s.cards))] === 1) { s.note = 'surrendered'; continue; }
      let e = C.evaluate(ranks(s.cards), R);
      while (!e.terminal && (e.total < R.playerMinStand || pc[C.stateKey(ranks(s.cards))] === 1)) { s.cards.push(draw()); e = C.evaluate(ranks(s.cards), R); }
      s.note = e.bust ? 'bust' : e.tier > 0 ? e.label : String(e.total);
    }
    if (bs) banker.note = name(bs);
    else {
      let e = C.evaluate(ranks(banker.cards), R);
      while (!e.terminal && (e.total < R.dealerMinStand || bpol(ranks(banker.cards), 3) >= 0.5)) { banker.cards.push(draw()); e = C.evaluate(ranks(banker.cards), R); }
      banker.note = e.bust ? 'bust' : e.tier > 0 ? e.label : String(e.total);
    }
    DR.seats = [...seats, banker];
    for (const s of DR.seats) for (const c of s.cards) DR.rc += TAG[c.r - 1];
    drRender(false);
    DR.phase = 'shown';
    const ms = +$('#dr-show').value;
    if (ms) DR.timer = setTimeout(() => { if (DR.phase === 'shown') drRender(true); }, ms);
    $('#dr-count').disabled = false; $('#dr-check').disabled = false; $('#dr-deal').disabled = true;
    $('#dr-count').value = ''; $('#dr-count').focus();
    $('#dr-msg').textContent = note + `${DR.seats.reduce((a, s) => a + s.cards.length, 0)} cards on the table. What's the running count now?`;
    drStats();
  }
  function drCheck() {
    if (DR.phase !== 'shown') return;
    const raw = $('#dr-count').value.trim().replace('−', '-'), val = parseInt(raw, 10);
    if (!/^[+-]?\d+$/.test(raw)) { $('#dr-msg').textContent = 'Type a whole number, e.g. 3 or -2.'; return; }
    clearTimeout(DR.timer);
    drRender(false);
    DR.phase = 'checked'; DR.rounds++;
    const ok = val === DR.rc;
    if (ok) DR.right++;
    const tc = DR.rc / (DR.shoe.length / 52), c = CT(), thr = c && c.fit.threshold;
    const big = thr != null && tc >= thr;
    $('#dr-tc').textContent = signed(tc, 1);
    $('#dr-msg').innerHTML = `<span class="badge ${ok ? 'win' : 'loss'}">${ok ? 'Right' : 'Not quite'}</span><span>${ok ? '' : `You said ${esc(signed(val))}. `}Running count ${signed(DR.rc)}, ${DR.shoe.length} cards left, so the true count is ${signed(tc, 1)}. ` +
      (c ? (big ? '<b>Bet big next round.</b>' : 'Bet the minimum next round.') : '') + '</span>';
    $('#dr-count').disabled = true; $('#dr-check').disabled = true; $('#dr-deal').disabled = false;
    $('#dr-deal').focus();
    drStats();
  }
  function bindDrill() {
    $('#dr-deal').addEventListener('click', drDeal);
    $('#dr-check').addEventListener('click', drCheck);
    $('#dr-count').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); drCheck(); } });
    $('#dr-reset').addEventListener('click', () => {
      clearTimeout(DR.timer); drNewShoe(); Object.assign(DR, { rounds: 0, right: 0, phase: 'idle', seats: [] });
      $('#dr-table').innerHTML = '<p class="table-msg">New shoe. Running count 0. Press Deal a round.</p>';
      $('#dr-msg').textContent = ''; $('#dr-tc').textContent = '–';
      $('#dr-count').disabled = true; $('#dr-check').disabled = true; $('#dr-deal').disabled = false;
      drStats();
    });
  }

  // ---------------- dynamic numbers in rules / why ----------------
  function renderNumbers() {
    const v = V();
    const edge = v.chartEV;
    $('#rules-edge').textContent = `${edge >= 0 ? 'No house edge: the player keeps' : 'The banker keeps'} ${Math.abs(edge * 100).toFixed(1)}% per hand with both sides playing optimally (${bustLabel()}).`;
    $('#rules-decks').textContent = rules().decks === 1 ? '1 deck' : rules().decks + ' decks';
    const sr = rules().surrender15;
    $('#rules-choices').textContent = sr == null ? "That's all." : 'Plus surrender on a two-card 15 (bet back).';
    const tok = $('#rules-edge-tok');
    tok.textContent = pct(edge, 1);
    tok.className = 'tok ' + (edge >= 0 ? 'pos' : 'neg');
    $$('[data-num], [data-numv]').forEach((el) => {
      const path = el.dataset.numv ? [S.variant, ...el.dataset.numv.split('.')] : el.dataset.num.split('.');
      let x = D.variants;
      for (const p of path) x = x == null ? undefined : x[p];
      if (typeof x !== 'number') return;
      const dp = el.dataset.dp ? +el.dataset.dp : 1;
      el.textContent = el.dataset.fmt === 'units' ? fmt(x, 3) : el.dataset.fmt === 'edge' ? Math.abs(x * 100).toFixed(dp) + '%' : pct(x, dp);
      if (el.dataset.fmt === 'edge') el.classList.toggle('neg', x < 0), el.classList.toggle('pos', x >= 0);
    });
  }

  function refreshAll() {
    syncSegs();
    renderHands();
    refreshMcLabels();
    renderChart();
    renderEdge();
    renderDumbbell();
    renderEvBars();
    renderNumbers();
    renderWhySame();
    renderCounting();
    M.mc = null;
    renderMath();
  }

  hydrateHands(); hydrateDragons();
  bindSegs(); bindTabs(); bindGame(); bindDrill();
  $('#mc-run').addEventListener('click', runMc);
  $('#mc-stop').addEventListener('click', () => { stopMc(); $('#mc-status').textContent = 'Stopped.'; });
  $('#mc-strategy').addEventListener('change', refreshMcLabels);
  $$('[data-open]').forEach((b) => b.addEventListener('click', () => { showTab('chart'); openMath(b.dataset.open, true); }));
  $('#strat').addEventListener('click', (e) => { const c = e.target.closest('.cell[data-key]'); if (c) openMath(c.dataset.key, true); });
  $('#strat').addEventListener('keydown', (e) => { const c = e.target.closest('.cell[data-key]'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openMath(c.dataset.key, true); } });
  renderOffline();
  refreshAll();
  renderStats();
  drawMcChart();
})();
