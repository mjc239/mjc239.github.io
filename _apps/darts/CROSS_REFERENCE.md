# Darts Aim Advisor: cross-reference with the DartsStrats notebooks

A one-off comparison, run on 28 November 2026, of the app's tables (`public/apps/darts/data`) against DartsStrats: the saved solves in `results/` and the notebooks' stated findings. The script that produced it was not kept; the numbers describe the tables as exported on that date.

Follow-ups made since: notebook 22's "Gaussian pro sets up 32" is now labelled as a darts-objective result in DartsStrats (README, experiments index, notebook 22), and the blog post's dart-1 figures on 2 have been corrected for the aiming-margin limit.

## How the app's solve differs, on purpose

| | Notebooks (saved solves) | App |
|---|---|---|
| Board | 512 px | 512 px |
| Aiming grid | every 1.76 mm (stride 2) | every 3.52 mm (stride 4) |
| Aiming beyond the double ring | up to sigma / 4 (2.5 mm at 10 mm) | up to 20 mm, every level |
| Probabilities | float64 | 16-bit, checked against the solver to 4e-4 visits |
| Objective | visits | visits |

## A. The app against the notebooks' saved solves

Visits are expected visits to finish from a visit start. Checkout is the chance of finishing within one visit, following the best aim after a miss too. Aim cost is what the app's own model says it costs to aim where the notebook's solve aimed (at the nearest app grid point) rather than where the app aims, averaged over every score from 2 to 501 for the first dart of a visit. That replaces counting disagreements, which notebook 04 found overstates differences about fivefold.

| Standard | Visits from 501 (app / notebook) | Largest visit difference, any score | Largest checkout difference, 2-170 | First-dart aim names agree | Aim cost: mean / worst | Chart routes identical |
|---|---|---|---|---|---|---|
| elite (round, 6.5 mm) | 5.322 / 5.321 | 0.011 (at 6) | 3.1 pts (at 84) | 99% | 0.0007 / 0.020 (at 94) | 165 of 169 |
| county (round, 10 mm) | 6.915 / 6.904 | 0.012 (at 465) | 0.4 pts (at 92) | 100% | 0.0025 / 0.025 (at 2) | 167 of 169 |
| super_league (round, 13 mm) | 8.491 / 8.470 | 0.025 (at 490) | 1.0 pts (at 123) | 99% | 0.0015 / 0.021 (at 2) | 160 of 169 |
| league (round, 16 mm) | 10.206 / 10.187 | 0.054 (at 3) | 4.2 pts (at 6) | 89% | 0.0002 / 0.029 (at 2) | 150 of 169 |
| club (round, 20 mm) | 12.481 / 12.472 | 0.194 (at 3) | 2.1 pts (at 3) | 75% | 0.0007 / 0.013 (at 2) | 118 of 169 |
| elite (heavy-tailed, 6.5 mm) | 5.295 / 5.293 | 0.012 (at 6) | 0.8 pts (at 22) | 99% | 0.0015 / 0.034 (at 94) | 165 of 169 |

Mean differences, app minus notebook (negative means the app finishes sooner or more often):

- elite (round, 6.5 mm): visits +0.0012 on average; checkout -0.09 points on average; first-dart aims outside the notebook's aiming grid: 0
- county (round, 10 mm): visits +0.0062 on average; checkout -0.02 points on average; first-dart aims outside the notebook's aiming grid: 1
- super_league (round, 13 mm): visits +0.0122 on average; checkout -0.03 points on average; first-dart aims outside the notebook's aiming grid: 1
- league (round, 16 mm): visits +0.0074 on average; checkout -0.00 points on average; first-dart aims outside the notebook's aiming grid: 1
- club (round, 20 mm): visits +0.0015 on average; checkout -0.02 points on average; first-dart aims outside the notebook's aiming grid: 1
- elite (heavy-tailed, 6.5 mm): visits +0.0020 on average; checkout -0.09 points on average; first-dart aims outside the notebook's aiming grid: 0

### Checkout chart routes that differ

Both sides use the app's rule (aiming just outside a double counts as going for it, shown with *). Notebook 05's `route_chart` instead scores an outside aim as a miss and carries on, so its printed routes read differently for those scores even where the aims are the same.

<details><summary>elite (round, 6.5 mm): 4 scores</summary>

| Score | App route | Notebook route | App finish | Notebook finish |
|---|---|---|---|---|
| 148 | T19 T17 D20 | T20 T16 D20 | 9.4% | 9.4% |
| 110 | T19 13 D20 | T18 16 D20 | 31.9% | 32.0% |
| 101 | T19 12 D16 | T18 15 D16 | 30.3% | 32.2% |
| 84 | BULL D17 | T20 D12 | 51.0% | 54.1% |

</details>

<details><summary>county (round, 10 mm): 2 scores</summary>

| Score | App route | Notebook route | App finish | Notebook finish |
|---|---|---|---|---|
| 132 | T20 D20 D16 | T20 20 20 | 2.4% | 2.3% |
| 122 | BULL D20 D16 | BULL 20 20 | 6.4% | 6.3% |

</details>

<details><summary>super_league (round, 13 mm): 9 scores</summary>

| Score | App route | Notebook route | App finish | Notebook finish |
|---|---|---|---|---|
| 149 | T19 T20 D16 | T20 T19 D16 | 0.8% | 0.8% |
| 123 | T19 T14 D12 | T20 BULL 5 | 0.8% | 1.8% |
| 104 | T16 16 D20 | T20 12 D16 | 7.3% | 6.5% |
| 98 | T20 D19* | T20 D19 | 9.6% | 9.7% |
| 95 | T19 D19* | T19 D19 | 9.9% | 9.8% |
| 84 | BULL D17* | BULL D17 | 14.3% | 14.2% |
| 77 | 19 18 D20 | T19 D10 | 21.1% | 21.1% |
| 75 | T17 D12 | 17 18 D20 | 20.7% | 20.7% |
| 14 | D7 | D7* | 43.5% | 43.6% |

</details>

<details><summary>league (round, 16 mm): 19 scores</summary>

| Score | App route | Notebook route | App finish | Notebook finish |
|---|---|---|---|---|
| 159 | T19 T20 10 | T20 T19 10 | 0.0% | 0.0% |
| 151 | T19 T20 D17* | T19 T20 D17 | 0.3% | 0.3% |
| 144 | T20 T20 D12 | T20 20 T16 | 0.3% | 0.3% |
| 133 | T19 20 16 | T20 T19 D8 | 0.3% | 0.3% |
| 124 | T20 T16 D8* | T20 T16 D8 | 0.4% | 0.4% |
| 121 | T19 T16 D8* | T19 T16 D8 | 0.5% | 0.5% |
| 119 | 19 T20 D20 | T19 T10 D16 | 1.7% | 1.7% |
| 87 | T19 D15 | T19 D15* | 5.3% | 5.3% |
| 84 | BULL D17* | BULL D17 | 7.7% | 7.6% |
| 83 | 19 T16 D8 | T19 D13* | 5.9% | 6.0% |
| 70 | T14 D14* | T14 D14 | 15.4% | 15.4% |
| 27 | 19 D4 | 19 D4* | 29.6% | 29.6% |
| 26 | D13* | D13 | 35.5% | 35.6% |
| 16 | D8* | D8 | 41.2% | 41.3% |
| 15 | 7 D4 | 7 D4* | 23.0% | 23.0% |
| 13 | 5 D4 | 5 D4* | 23.4% | 23.4% |
| 11 | 3 D4 | 3 D4* | 23.7% | 23.7% |
| 9 | 1 D4 | 1 D4* | 23.7% | 23.6% |
| 6 | D3 | D3* | 33.3% | 29.1% |

</details>

<details><summary>club (round, 20 mm): 51 scores</summary>

| Score | App route | Notebook route | App finish | Notebook finish |
|---|---|---|---|---|
| 170 | T19 T19 16 | 19 19 20 | 0.0% | 0.0% |
| 169 | T19 20 20 | 19 19 19 | 0.0% | 0.0% |
| 167 | T19 19 19 | 19 19 19 | 0.0% | 0.0% |
| 166 | T19 T19 20 | 19 19 20 | 0.0% | 0.0% |
| 165 | 19 T19 T19 | 19 19 19 | 0.0% | 0.0% |
| 164 | T19 T19 18 | 19 19 19 | 0.0% | 0.0% |
| 163 | T19 T14 16 | 19 19 20 | 0.0% | 0.0% |
| 162 | T19 T19 16 | 19 19 19 | 0.0% | 0.0% |
| 161 | T19 T16 16 | 19 19 19 | 0.0% | 0.0% |
| 156 | 19 T19 20 | 19 19 19 | 0.0% | 0.0% |
| 154 | 19 19 19 | 19 19 T19 | 0.1% | 0.1% |
| 150 | T19 19 T14 | 19 19 20 | 0.1% | 0.1% |
| 148 | T19 19 16 | 19 19 19 | 0.1% | 0.1% |
| 147 | T19 T14 16 | 19 20 T19 | 0.0% | 0.0% |
| 146 | T19 T19 D16 | 19 19 T19 | 0.1% | 0.1% |
| 145 | T19 T16 D20 | 19 19 19 | 0.1% | 0.1% |
| 144 | T19 19 20 | 19 19 19 | 0.1% | 0.1% |
| 143 | T19 T16 D19* | 19 19 T19 | 0.1% | 0.1% |
| 142 | T19 T15 D20 | 19 19 T16 | 0.1% | 0.1% |
| 141 | T19 20 16 | 19 19 19 | 0.1% | 0.1% |
| 137 | T19 T16 D16 | 19 19 19 | 0.1% | 0.1% |
| 136 | 20 19 19 | 19 20 T19 | 0.1% | 0.1% |
| 135 | 19 19 19 | 19 19 T19 | 0.1% | 0.1% |
| 129 | T19 16 16 | 19 19 19 | 0.1% | 0.1% |
| 126 | 19 T19 18 | 19 19 T16 | 0.1% | 0.1% |
| 125 | T19 20 16 | 19 19 19 | 0.1% | 0.1% |
| 124 | T19 19 16 | 19 19 T16 | 0.0% | 0.0% |
| 123 | T19 T10 D18 | 19 T16 16 | 0.1% | 0.1% |
| 121 | T19 16 16 | 19 19 19 | 0.2% | 0.2% |
| 116 | 19 T19 D20 | T19 19 D20 | 1.3% | 1.3% |
| 113 | T19 16 D20 | 19 20 T14 | 1.3% | 1.3% |
| 107 | T19 18 D16 | 19 T16 D20 | 1.6% | 1.6% |
| 106 | T14 16 16 | 19 19 20 | 1.1% | 1.3% |
| 105 | T19 16 D16 | 19 T16 D19* | 1.8% | 1.8% |
| 103 | T19 6 D20 | 19 20 16 | 2.0% | 2.0% |
| 101 | T19 12 D16 | 19 T14 D20 | 1.8% | 1.8% |
| 97 | T19 D20 | T19 D20* | 2.7% | 2.7% |
| 94 | T18 D20 | 18 20 16 | 2.8% | 2.7% |
| 93 | T19 D18* | T19 D18 | 3.0% | 3.0% |
| 86 | T14 12 D16 | 18 20 16 | 2.1% | 2.9% |
| 84 | T16 D18* | T16 D18 | 3.1% | 3.1% |
| 74 | 14 20 D20 | T14 D16 | 7.3% | 7.3% |
| 69 | T11 D18* | T11 D18 | 9.2% | 9.2% |
| 66 | T10 D18* | 10 16 D20 | 9.5% | 9.5% |
| 65 | BULL 7 D4 | BULL 7 D4* | 10.5% | 10.6% |
| 61 | BULL 3 D4 | BULL 3 D4* | 11.7% | 11.7% |
| 30 | D15 | D15* | 26.5% | 26.6% |
| 28 | D14* | D14 | 26.7% | 26.6% |
| 18 | D9 | D9* | 25.5% | 25.6% |
| 15 | 11 D2* | 7 D4* | 14.0% | 13.3% |
| 4 | D2 | D2* | 28.6% | 28.5% |

</details>

<details><summary>elite (heavy-tailed, 6.5 mm): 4 scores</summary>

| Score | App route | Notebook route | App finish | Notebook finish |
|---|---|---|---|---|
| 154 | T20 T18 D20 | T19 T19 D20 | 10.9% | 11.0% |
| 144 | BULL T18 D20 | T19 T17 D18 | 10.3% | 11.0% |
| 103 | T19 6 D20 | T17 20 D16 | 34.7% | 34.3% |
| 101 | T19 4 D20 | T19 12 D16 | 34.0% | 33.6% |

</details>

## B. Published findings, re-checked

| Finding | Source | Notebook | App | Verdict | Note |
|---|---|---|---|---|---|
| A dart thrown at 62+ cannot bust: the visit start stops mattering at 62 / 122 / 182 | notebook 01 | 62 / 122 / 182 | 62 / 122 / (182, implied by the tables' shape) | agrees |  |
| Best single-dart scoring target switches from T20 to T19 at 16.8 mm (round throw) | notebooks 03, 22 | 16.8 mm | T20 up to 16 mm, T19 from 18 mm (the app's nearest levels) | agrees |  |
| Best single-dart scoring target switches from T20 to T19 at 16.5-16.9 mm (heavy throw) | notebooks 03, 22 | 16.5-16.9 mm | T20 up to 14.5 mm, T19 from 18 mm (the app's nearest levels) | agrees |  |
| County player needs 6.90 visits from 501 | post | 6.904 | 6.915 | agrees | coarser aiming grid; see section A |
| County: 2 is the worst even finish | post | worst: 2 | worst: 2 | agrees |  |
| County: 2 is 0.42 visits behind 32, and 0.32 behind 4 | post | 0.42 / 0.32 | 0.41 / 0.31 (best even finish: 32) | agrees |  |
| County on 2: aim outside D1 with darts 1 and 2, at D1 with dart 3 | post | outside D1, outside D1, D1 | outside D1, outside D1, D1 | agrees |  |
| County on 2, dart 1: checkout 26.1%, bust 16.3%; dart 3: 30.7%, 35.7% | post | 26.1 / 16.3 ; 30.7 / 35.7 | 22.5 / 11.5 ; 30.7 / 33.5 | differs, explained | the post's aim was held back by its aiming grid; see the margin finding |
| Notebook 22's table: counting darts, a Gaussian pro or county player sets up 32 (single 18) where a heavy-tailed one goes for the bull | notebook 22 (darts objective) | pro, county: 18 / bull | the saved darts solves say the same | agrees | a statement about the darts objective, which the app does not use |
| Counting visits, the same state (50 left, one dart, visit started on 170) | saved visits solves | elite: bull / bull, pro: bull / bull, county: bull / bull, super_league: 18 / bull, league: 18 / 18 | elite round: bull; elite heavy: bull; county round: bull; super_league round: 18; league round: 18 | agrees | app levels at the same sigma as the band |
| A tall group (12 x 20 mm) beats a round one of equal area (15.49 mm) by 0.28 visits a leg | notebook 12 | 9.629 vs 9.909: 0.280 | 9.629 vs 9.909: 0.280 | agrees | re-solved with the app's grid and margin |
| The tall (12 x 20) thrower is best at D6 (0.209) and worst at D20 / D3 (0.153) | notebook 12 | D6 0.209, D20 0.153 | D6 0.209, D11 0.209, D20 0.153, D3 0.153 | agrees | best point on the app's grid for each double |
| At league standard a tall group beats a round one of equal area | notebook 12 | +0.28 visits at 15.5 mm, ratio 1.67 | +0.18 visits at 14.5 mm, ratio 1.5 | agrees |  |
| A round 8 mm throw finds every double equally hard: 37.95-38.17% | notebook 18 | 37.95-38.17% (0.22 points) | 37.98-38.19% (0.22 points) | agrees | best point on the app's grid for each double |
| A tall 11 x 6 mm throw: 28% at D20 against 48% at D6 | notebook 18 | D20 28.1%, D6 48.3% | D20 28.2%, D6 48.3% | agrees |  |

### Notebook 22: darts against visits

The saved solves' aim for 50 left, one dart, visit started on 170 (Gaussian / heavy-tailed):

| Band | Counting darts | Counting visits |
|---|---|---|
| elite | bull / bull | bull / bull |
| pro | 18 / bull | bull / bull |
| county | 18 / bull | bull / bull |
| super_league | 18 / 18 | 18 / bull |
| league | 18 / 18 | 18 / 18 |

Notebook 22 (and the DartsStrats README and experiments index, which quote it) report the darts column. Counting visits, the objective the project and the app use, the Gaussian pro and county players go for the bull as well, so the headline difference between the two throws at those standards belongs to the darts objective.

### The margin finding

In the saved county solve, the first dart on 2 aims 171.6 mm from the centre. The furthest point that solve may aim at is 171.6 mm (the double ring ends at 170 mm), so the post's aim is pinned to the edge of its aiming grid. The app, allowed 20 mm, aims at 173.8 mm. The post's conclusion stands, and is if anything understated: with the freedom to aim further out, the county player gives up a little more checkout chance to cut the bust chance further.

## C. Where the differences come from

Each difference flagged in section A, re-solved four ways: as the notebooks did it, with only the app's coarser grid, with only the app's wider margin, and as the app does it. Visits are expected visits to finish; checkout is the chance of finishing within the visit, in percent.

| Standard | Quantity | Score | Notebook | Grid only | Margin only | App |
|---|---|---|---|---|---|---|
| elite (round, 6.5 mm) | visits from 501 | 501 | 5.321 | 5.322 | 5.321 | 5.322 |
| elite (round, 6.5 mm) | visits | 6 | 1.338 | 1.349 | 1.338 | 1.349 |
| elite (round, 6.5 mm) | checkout | 84 | 54.1% | 51.0% | 54.1% | 51.0% |
| county (round, 10 mm) | visits from 501 | 501 | 6.904 | 6.915 | 6.904 | 6.915 |
| county (round, 10 mm) | visits | 465 | 6.498 | 6.511 | 6.498 | 6.510 |
| county (round, 10 mm) | checkout | 92 | 20.3% | 20.7% | 20.3% | 20.7% |
| super_league (round, 13 mm) | visits from 501 | 501 | 8.470 | 8.494 | 8.469 | 8.491 |
| super_league (round, 13 mm) | visits | 490 | 8.322 | 8.349 | 8.321 | 8.347 |
| super_league (round, 13 mm) | checkout | 123 | 1.8% | 0.8% | 1.8% | 0.8% |
| league (round, 16 mm) | visits from 501 | 501 | 10.187 | 10.211 | 10.184 | 10.206 |
| league (round, 16 mm) | visits | 3 | 4.019 | 4.050 | 3.958 | 3.965 |
| league (round, 16 mm) | checkout | 6 | 29.1% | 29.3% | 33.4% | 33.3% |
| club (round, 20 mm) | visits from 501 | 501 | 12.472 | 12.488 | 12.464 | 12.481 |
| club (round, 20 mm) | visits | 3 | 5.674 | 5.677 | 5.474 | 5.480 |
| club (round, 20 mm) | checkout | 3 | 11.6% | 11.6% | 9.5% | 9.6% |
| elite (heavy-tailed, 6.5 mm) | visits from 501 | 501 | 5.293 | 5.295 | 5.293 | 5.295 |
| elite (heavy-tailed, 6.5 mm) | visits | 6 | 1.324 | 1.336 | 1.324 | 1.336 |
| elite (heavy-tailed, 6.5 mm) | checkout | 22 | 77.7% | 76.9% | 77.7% | 76.9% |

Two patterns. The coarser grid makes the app very slightly pessimistic in visits everywhere (up to about 0.03), and at a few scores where a precise aim pays it can lower the chance of finishing that visit by a few points. The wider margin matters only at awkward low scores, where aiming well off the board to waste a dart safely is the best play: there the app finishes in fewer visits, sometimes by giving up checkout chance on purpose, and the notebooks' saved solves are the ones held back.

### Tall, wide and round in the app

| Spread | Round | Tall | Wide |
|---|---|---|---|
| 6.5 mm | 5.322 | 5.611 | 5.049 |
| 14.5 mm | 9.334 | 9.154 | 9.582 |

Visits to finish 501. Which shape is better depends on the standard: at elite standard the treble 20, a horizontal strip, punishes vertical error, so wide wins; by league standard tall wins, as notebook 12 found.

### Three-dart averages

The app labels each level by the average its own visit-minimising play produces; the notebooks' manifest quotes the darts-minimising solve, which throws slightly fewer darts.

| Band | Sigma | App | Notebook manifest |
|---|---|---|---|
| elite | 6.5 mm | 99.9 | 100.12 |
| county | 10 mm | 76.2 | 76.49 |
| super_league | 13 mm | 61.8 | 62.19 |
| league | 16 mm | 51.4 | 51.86 |
| club | 20 mm | 42.3 | 42.79 |
