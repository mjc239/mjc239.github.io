# Darts Aim Advisor — build & deploy

Where should you aim in a game of 501? One sentence sets the situation ("I average
51 and need 40 with 3 darts left"), and the board is coloured by what each aiming
spot costs in **visits to finish**, solved exactly for a player of that standard.
It is the interactive companion to the post *Count visits, not darts*.

There is one screen, with no tabs:

- **The sentence.** Every coloured word can be edited. The score the visit started
  on joins the sentence only when it can change the advice. The average opens "My
  throw", which also holds the throw shape: leaving that on even spread when the
  throw is another shape costs 0.07 to 0.13 visits a leg at a 51 average, less for
  better players and up to 0.28 at 30.
- **The board.** Tap a spot to compare it with the best aim. Tap the ring, or "see
  the next best", for the next five targets and what each costs.
- **An opponent** is an extra clause in the sentence: their average and score. Their
  throw is taken as an even spread, because its shape hardly ever changes the advice
  (at most 0.03 points of win chance over 63 situations at each of five standards),
  though it can move the chance shown by about 5 points. Each player's chance of
  needing each number of visits comes from their own level's best aims (a
  visit-by-visit Markov chain, about 0.1 s per level, 0.3 s for a blend), and the leg
  is priced as a race between them. With 181 or less left at the start of the visit,
  or when the race gives the player less than 50%, the rest of the visit is planned to
  maximise the race chance after it and the board shows chance of winning; otherwise
  it shows the usual visits. This is DartsStrats notebook 31's switching rule, which
  recovered 92-94% of what ignoring the opponent costs against the exact two-player
  game. `twoplayer.js` holds the logic.
- **Play a leg.** The app keeps score and learns the player's standard and throw from
  each dart. The eight beds a dart is likeliest to land in are offered as one-tap
  buttons; where they cover less than 90% of darts (near the bull) the full pad opens
  instead. It keeps a belief over the round and heavy-tailed levels, plus three blends
  between each pair of neighbours, starting from the average the player gives. Each
  dart updates the belief with a 1% allowance for a mistyped or wild dart. Every aim
  is priced by rule B: expected visits averaged over the belief. `learn.js` holds the
  logic; `LEARNING_CHECK.md` is the simulation behind its settings. Each earlier
  session's darts count 0.9 times as much again.
- **A leg against an opponent** happens when the sentence has one. Their visit is
  entered as one total, or the app throws it for them from their level's visit
  distribution. The race needs one player, not a belief, so it uses the likeliest
  standard and shape at the start of each visit. That costs about 0.1 points of win
  chance a leg once 30 darts are in (`OPPONENT_CHECK.md`).
- **My checkout chart**: 170 down to 2, with the route (where to aim with each dart if
  it lands where you aim), the real chance of finishing this visit, a * for aiming
  just outside a double, and a tour pro's first dart where it differs. It has a Print
  button and a print stylesheet (one A4 page); inside a frame the button is hidden.
- **How does this work?** explains the idea in plain words, then lists what the app is
  assuming at that moment.

Everything entered is kept in the browser's localStorage, under `daa-v2`. The first
version's data (`daa-learn-v1`: darts, leg in progress, stated average) is read once,
the first time this version runs, and never changed.

Four throw shapes, all matched to the same throwing standards:

| Shape | Model | Levels |
| --- | --- | --- |
| Round (default) | round Gaussian, as in the blog posts | 18, averages 10-109 (sigma 80 down to 5.5 mm) |
| Heavy-tailed | round Student-t, nu = 2.25 (DartsStrats notebook 21), scaled to the same scoring average | 10 |
| Tall | Gaussian, 1.5x the spread up-and-down as side-to-side, same area | 10 |
| Wide | the same, turned 90 degrees | 10 |

**Novices.** The weakest levels (sigma 40-80 mm, averages about 23 down to 10)
are for beginners. Measured novices throw at about 60-65 mm: the beginner in
Tibshirani, Price and Taylor's *A Statistician Plays Darts* (100 darts at the
bull) has sigma 64.6 mm, and the eight novices in Nasu et al. (PLoS One 2014,
60 darts each from 2.44 m) had a vertical spread of 63 +/- 14 mm. 80 mm is
Kohler's weakest class (JORS 1982), which Baird's MDP paper also used. At these
spreads a dart aimed at the edge of the board often leaves the 451 mm board
image, so every level is computed with the linear (padded) convolution: such a
dart is a miss, rather than wrapping round onto the far side of the board.

**Miss on purpose.** Besides the aiming grid, every level has one more action,
the last point in `points.json` (its index is `miss` there and in
`levels.json`): a dart thrown well clear of the board, which scores zero for
certain. When it is the best aim the app says "Miss on purpose". A strong
player never uses it. A weak one, left on a small double with a big visit
start, does: a bust goes back to the visit start, and a certain miss keeps the
score for the next visit (Baird's example: on 8 with the visit started on 128).
For the round throw it saves 0.05 visits from 501 at sigma 50 mm, 0.23 at
65 mm and 0.55 at 80 mm, and up to 1.8 visits in a single state (on 2, the
visit started on 3, at 80 mm); at 33 mm and below it almost never matters.

The exporter checks the tall and wide files point the right way (a tall group
is better at the side doubles than at D20).

**The average is continuous.** Between two solved levels, the app blends them
with a weight linear in the average (which is linear in log sigma between
neighbouring levels): outcome probabilities and value tables are mixed, and the
board is priced from the mix. For the checkout chart, which needs an aim in about
25,000 situations, each situation's aim is the best under the mix among the two
levels' own best aims and the aiming points around them (at most 18
candidates). `solver/check_interpolation.py` predicts each solved level from its
neighbours two steps away and prices every blended decision under the exact
tables; at the real spacing, checked against exact intermediate solves, the
blend gives up at most about 0.0005 visits per aim on average.

Same layout and tooling as `_apps/yahtzee`.

## How it works (compute vs memory)

The game is solved offline, once per ability level, by the DartsStrats solver
(`darts.mdp_3turn.ThreeDartMDP`, counting visits). For each level the browser
gets the value tables, the solver's best aim for every state, and, for every
point on a 3.52 mm aiming grid, the probability of each score. From those it prices **every** aiming point for any
state `(score left, dart in hand, score the visit started on)` with one pass
over the grid: about 2 ms. Nothing is solved in the browser, and there is no
backend.

The exporter checks every level before writing it: the browser's formula, run
on the quantised tables, must reproduce the solver's own values (to within
5e-3 visits; in practice under 4e-4), and its recommended aim must be within
1e-3 visits of the solver's best.

## Layout

- `_apps/darts/` (this directory) — source. Jekyll ignores underscored dirs.
  - `ui.js` — the screen. Plain JavaScript, no framework.
  - `leg.js` — a leg with or without an opponent, which visit totals are possible, and reading
    the first version's saved data. No DOM; tested in Node.
  - `engine.js` — values of every aiming point from the tables. No React; tested in Node.
  - `learn.js` — learn as you play: the belief, its update, rule B's aim values, and keeping score.
    No React; tested in Node.
  - `twoplayer.js` — against an opponent: visit distributions, the race, and a visit planned
    against it. No React; tested in Node (including the race from 501 v 501 against DartsStrats).
  - `test_engine.mjs` + `test_fixture.json` — `npm test`; the fixture comes from `solver/make_fixture.py`
    and includes blended levels and a learning sequence, computed independently of `learn.js`.
  - `solver/check_interpolation.py` — prices the slider's blending against solved levels.
  - `solver/check_learning.py` — replays DartsStrats notebook 27 on the app's own levels
    (needs a DartsStrats checkout); `LEARNING_CHECK.md` is the write-up.
  - `solver/check_opponent.mjs` — plays the finish of legs against an opponent; `OPPONENT_CHECK.md`
    is the write-up.
  - `solver/export_tables.py` — solves each level and writes `apps/darts/data/`.
- `apps/darts/` — what gets served, at <https://mjc239.github.io/apps/darts/>.
  - `index.html` — the page and its styles, written by hand. `app.js` — esbuild bundle (committed build output).
  - `data/levels.json` — the throw shapes, their levels (sigma, three-dart average, band) and the file layout.
  - `data/points.json` — the aiming grid in mm and a name for each point.
  - `data/<shape>-NN.bin` — one per shape and level, 1.4 MB each (67 MB in all), fetched only when chosen.

## Regenerating the tables

Needs a DartsStrats checkout next to this repository (or pass `--darts-repo`)
with its Python requirements installed.

```bash
cd _apps/darts
npm run tables      # ~9 minutes: 48 levels, then the test fixture
npm test
```

`CROSS_REFERENCE.md` records a one-off comparison (November 2026) of the app's
numbers with the DartsStrats notebooks' saved solves and published findings.

The shapes and levels are set by `MODELS`, `SIGMAS` and `ALT_SIGMAS` in
`export_tables.py` (throwing standard deviations in mm). `--models round heavy`
exports only those shapes, for trying things out.

## Rebuilding the app

```bash
cd _apps/darts
npm install
npm run build       # writes ../../public/apps/darts/app.js
npm run serve       # http://localhost:8000/apps/darts/
```

Pushing to `master` is the deploy.

## Model

Every shape is an unbiased throw (no pull to one side). A pull would not need
new tables: aiming at `a` with a pull `b` lands like aiming at `a + b` without
one (DartsStrats notebook 13), so it is a shift of the board the app could add.
