# Banluck Strategy Lab

Solved hit/stand strategy for **Banluck** (the blackjack variant played over Chinese New Year in Singapore and Malaysia), with a playable game, an in-browser Monte Carlo simulator, a detailed strategy chart, the rule set compared with casino blackjack, and a plain-English explanation of why the strategy works.

Open `index.html` in a browser. It is a single self-contained file.

## Rules simulated

- 1 deck, fresh shuffle every hand, one player against the banker; all cards face down.
- Ace = 11 or 10 on two cards, 10 or 1 on three cards, 1 on four or five cards.
- Player and banker must both reach 16; maximum five cards.
- Ban-Ban (A-A) 3×, Ban-Luck (A + ten-value) 2×, settled immediately. 777 pays 7×, 五龙 (Five Dragons: five cards, 21 or less) 2×, or 3× if exactly 21. The banker collects these too.
- Both bust = push.
- Three rule switches, every combination solved (12 rule sets):
  - **Five-card bust** loses 1× or 2× (player only).
  - **Surrender on a two-card 15** (A-4 counts): not allowed, bet back, or lose half. Ban-Ban and Ban-Luck are settled first, so you only surrender once the banker has shown neither.
  - **五龙 21** pays 3× (and beats other 五龙) or just 2× like any 五龙 (two 五龙 push).
- Both sides play optimally. The banker sees how many cards the player holds and decides whether to open them or keep drawing; the game is solved as a two-player game with CFR+, the same way poker is solved.

## Headline results (edge per hand, both sides optimal)

Negative = banker's edge. "Chart" = player follows the published (pure) chart against the optimal banker.

| 5-card bust | Surrender 15 | 五龙 21 | Game value | Chart |
|---|---|---|---|---|
| 1× | off | 3× | −1.04% | −0.99% |
| 1× | off | 2× | −1.05% | −1.01% |
| 1× | bet back | 3× | **+1.23%** | **+1.28%** |
| 1× | bet back | 2× | **+1.18%** | **+1.21%** |
| 2× | off | 3× | −3.10% | −3.06% |
| 2× | off | 2× | −2.98% | −2.94% |
| 2× | bet back | 3× | −0.82% | −0.78% |
| 2× | bet back | 2× | −0.74% | −0.71% |

"Lose half" surrender is identical to "off": hitting a hard 15 averages about −0.33, better than −0.5, so it is never used. With "bet back", surrender every hard 15 but never A-4 (it can't bust on the next card). Surrender is worth about +2.3% to the player, enough to flip the 1× game to the player. Dropping the 3× on 五龙 21 barely matters (±0.1%).

The player's chart for the 2× variant fits in one line: stand on **two-card hard 16**, **hard 17** with three or four cards, **19 with two cards and an Ace**, and **20 with three cards and an Ace**. Hit everything below. The banker's chart (when to open each player, by their card count) is on the Strategy chart tab.

## Card counting (effect of removal)

`solver/counting.js` removes one card of each rank and recomputes the exact edge with both sides on their charts. For the 2× rule, removing one card changes the player's edge by:

| A | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10-K |
|---|---|---|---|---|---|---|---|---|---|
| +0.26% | +0.35% | +0.30% | +0.26% | +0.02% | −0.08% | −0.13% | −0.09% | −0.14% | −0.19% |

Unlike blackjack, the **Ace is a low card here**: Aces left in the deck favour the banker. Hi-Lo tracks these numbers with correlation 0.57; a Banluck count (A-4 +1, 5 0, 6-K −1) gets 0.92. Under the 1× rule every effect is under 0.1% a card, so counting is close to worthless there.

## Reproduce

```sh
node solver/solve.js        # exact single-deck solve + CFR+, all 12 rule sets -> data/solution.json (~12 min on 4 cores)
node solver/explain.js      # per-hand EVs for every cell    -> data/explain.json
node solver/montecarlo.js   # Monte Carlo check of every rule set -> data/montecarlo.json (~7 min on 4 cores)
node solver/counting.js     # card counting: effect of removing each rank -> data/counting.json
node build.js               # inline everything             -> index.html, dist/artifact.html
```

## Layout

- `js/core.js`: rules engine, hand evaluation, settlement, dealing and simulation (shared by Node and the browser).
- `solver/solve.js`: exact solver. Enumerates all 2,983 hand compositions with exact card-removal odds. The game is solved by CFR+ to < 0.002% exploitability. The solver also computes a reference banker who always stands on 16+; those numbers stay in `data/solution.json` but are not shown on the site.
- `solver/explain.js`: lists every hand in every chart cell with its weight and exact stand/hit EVs, for the page's "show the math" panel.
- `js/exact.js`: an independent exact calculator (direct enumeration of every next card and every banker play) that the page runs in a worker to rebuild any cell from scratch, show the chance of each outcome and the EV sum, and check the result against the solver. It agrees with the solver on all 340 hands to within 1e-6.
- `solver/counting.js`: effect of removal per rank (exact, depleted deck, both sides on their charts) and how well candidate tag systems track it.
- `solver/montecarlo.js`: multi-threaded Monte Carlo verification of the solved charts against the solved banker.
- `web/`: page template, app logic, and the Rules, Why-it-works and Settings copy (`rules.html`, `why.html`, `settings.html`); `build.js` assembles `index.html`.
