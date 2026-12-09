# Banluck Strategy Lab

Solved hit/stand strategy and card counting for **Banluck** (the blackjack variant played over Chinese New Year in Singapore and Malaysia), with a playable game, an in-browser Monte Carlo simulator, a detailed strategy chart, the rule set compared with casino blackjack, and a plain-English explanation of why the strategy works.

Open `index.html` in a browser. It is a single self-contained file.

## Rules simulated

- 1, 2 or 3 decks, fresh shuffle every hand, one player against the banker; all cards face down.
- Ace = 11 or 10 on two cards, 10 or 1 on three cards, 1 on four or five cards.
- Player and banker must both reach 16; maximum five cards.
- Ban-Ban (A-A) 3×, Ban-Luck (A + ten-value) 2×, settled immediately. 777 pays 7×, 五龙 (Five Dragons: five cards, 21 or less) 2×, or 3× if exactly 21. The banker collects these too.
- Both bust = push.
- Four rule switches, every combination solved (24 rule sets):
  - **Decks**: 1, 2 or 3.
  - **Five-card bust** loses 1× or 2× (player only).
  - **Surrender on a two-card 15** (A-4 counts): off, or on with the bet returned. Ban-Ban and Ban-Luck are settled first, so you only surrender once the banker has shown neither.
  - **五龙 21** pays 3× (and beats other 五龙) or just 2× like any 五龙 (two 五龙 push).
- Both sides play optimally. The banker sees how many cards the player holds and decides whether to open them or keep drawing; the game is solved as a two-player game with CFR+, the same way poker is solved.

## Headline results (edge per hand, both sides optimal)

Negative = banker's edge. Player follows the published (pure) chart against the optimal banker; 五龙 21 pays 3×.

| 5-card bust | Surrender 15 | 1 deck | 2 decks | 3 decks |
|---|---|---|---|---|
| 1× | off | −0.99% | −0.89% | −0.87% |
| 1× | on | **+1.28%** | **+1.37%** | **+1.39%** |
| 2× | off | −3.06% | −3.03% | −3.02% |
| 2× | on | −0.78% | −0.76% | −0.75% |

With surrender on, surrender every hard 15 but never A-4 (it can't bust on the next card). Blackjack-style surrender that costs half the bet would never be used (hitting a hard 15 averages about −0.33), so it isn't offered. Surrender is worth about +2.3% to the player. Dropping the 3× on 五龙 21 moves the edge by about ±0.1%; more decks help the player by up to 0.1%. All 24 rule sets are in the site's Settings tab.

The player's chart for the 2× variant fits in one line: stand on **two-card hard 16**, **hard 17** with three or four cards, **19 with two cards and an Ace**, and **20 with three cards and an Ace**. Hit everything below. The banker's chart (when to open each player, by their card count) is on the Strategy chart tab.

## Card counting

The site's count: **A, 2, 3, 4 = +1; 5-9 = 0; 10-K = −1** (balanced). Unlike blackjack, the Ace is a low card: Aces left in the deck favour the banker. Effect of removing one card, 1 deck, 2× bust:

| A | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10-K |
|---|---|---|---|---|---|---|---|---|---|
| +0.26% | +0.35% | +0.30% | +0.26% | +0.02% | −0.08% | −0.13% | −0.09% | −0.14% | −0.19% |

The count tracks these with correlation 0.93 (Hi-Lo: 0.57). Counting only pays if the deck is dealt through several rounds. The player's exact edge against the true count (sampled part-dealt decks, both sides on their normal charts), 1 deck:

| Rules | Fresh deck | Per +1 true count | Player ahead from |
|---|---|---|---|
| 2× bust | −3.06% | +0.25% | true count +12: practically never |
| 2× bust, surrender on | −0.78% | +0.30% | **true count +2.7** |
| 1× bust | −0.99% | +0.05% | never |
| 1× bust, surrender on | +1.28% | +0.10% | already ahead |

The banker's own count, simulated with 4 players (2M rounds, same decks with and without the count): within one round it is worth about +0.02% per player per round; with one deck dealt through, +0.1% to +0.19%.

## Reproduce

```sh
node solver/solve.js        # exact solve + CFR+, all 24 rule sets         -> data/solution.json (~25 min on 4 cores)
node solver/explain.js      # per-hand EVs for every cell    -> data/explain.json
node solver/montecarlo.js   # Monte Carlo check of every rule set -> data/montecarlo.json (~7 min on 4 cores)
node solver/counting.js     # card counting, every rule set: effect of removal, true-count tables -> data/counting.json (~10 min)
node solver/bankercount.js  # banker's count: exact open/draw indexes + multi-player Monte Carlo -> merged into data/counting.json
node build.js               # inline everything             -> index.html, dist/artifact.html
```

## Layout

- `js/core.js`: rules engine, hand evaluation, settlement, dealing and simulation (shared by Node and the browser).
- `solver/solve.js`: exact solver. Enumerates all 2,992 hand compositions (five of a kind included, for multi-deck games) with exact card-removal odds. The game is solved by CFR+ to < 0.002% exploitability. The solver also computes a reference banker who always stands on 16+; those numbers stay in `data/solution.json` but are not shown on the site.
- `solver/explain.js`: lists every hand in every chart cell with its weight and exact stand/hit EVs, for the page's "show the math" panel.
- `js/exact.js`: an independent exact calculator (direct enumeration of every next card and every banker play) that the page runs in a worker to rebuild any cell from scratch, show the chance of each outcome and the EV sum, and check the result against the solver. It agrees with the solver on all 340 hands to within 1e-6.
- `solver/counting.js`: for every rule set, the effect of removal per rank (exact, depleted deck, both sides on their charts), how well candidate tag systems track it, and the player's exact edge against the true count for the site's count (A-4 +1, 5-9 0, 10-K −1), from sampled part-dealt decks.
- `solver/bankercount.js`: the banker's counting. Exact open-vs-draw indexes by true count, then a multi-player Monte Carlo of a banker who counts the hands he opens against the same banker without the count, with the deck reshuffled every round or dealt through.
- `solver/montecarlo.js`: multi-threaded Monte Carlo verification of the solved charts against the solved banker.
- `web/`: page template, app logic, and the Rules, Why-it-works and Settings copy (`rules.html`, `why.html`, `settings.html`); `build.js` assembles `index.html`.
