# Learning a player on the app's own levels

Before building "learn as you play", DartsStrats notebook 27's experiment was
replayed on the tables the app actually ships: `solver/check_learning.py`, with
every leg saved in `solver/learning_legs.csv.gz`.

**The question.** Notebook 27 found rule B the best way to learn a player
during a game. Rule B keeps a belief over solved throws, updates it after every
dart, and aims where the belief-weighted expected visits are lowest. That
finding was on a research grid of 46 exact solves. The app would run B on
something coarser: its own levels, 6–20% apart in sigma and stored as 16-bit
probabilities. Does it still work, and which belief should it use?

**The method.**
- Nine players, none of them on any of the app's levels, each solved exactly.
- 40 sessions of 10 legs per player, with the belief carried from leg to leg.
- Every rule faces the same darts in a given session.
- Every decision is priced under the true throw. The loss is the expected
  extra visits over a player who knows their throw (notebook 27's measure).

| rule | belief |
|---|---|
| fixed | none: the stated level's own aims (the app today) |
| **B** | round and heavy-tailed levels, half the prior on each shape, lognormal (spread 1.4) around the stated standard; a 1% allowance for a mistyped or wild dart |
| B, no allowance | the same, with the tables taken literally |
| B, round only | without the heavy-tailed levels |
| B, all shapes | with the tall and wide levels too, a quarter of the prior on each shape |
| **B, with blends** | B, plus three virtual levels between each pair of neighbouring levels, mixed exactly as the slider mixes them |
| research grid | notebook 27's best: 23 round and 23 heavy-tailed exact solves, no allowance |

## Results

Extra visits per leg over the oracle, averaged over the 10 legs of a session:

| player | fixed | B | B, no allowance | B, round only | B, all shapes | **B, with blends** | research grid |
|---|---|---|---|---|---|---|---|
| league (15 mm), says league | 0.008 | 0.010 | 0.010 | 0.009 | 0.018 | **0.010** | 0.010 |
| county (9 mm), says county | 0.002 | 0.001 | 0.001 | 0.002 | 0.010 | **0.001** | 0.001 |
| pub (30 mm), says pub | 0.048 | 0.042 | 0.044 | 0.036 | 0.044 | **0.024** | 0.019 |
| club (20 mm), says county | 0.418 | 0.031 | 0.030 | 0.019 | 0.034 | **0.032** | 0.032 |
| county (9 mm), says league | 0.161 | 0.002 | 0.002 | 0.005 | 0.012 | **0.002** | 0.002 |
| heavy-tailed league (nu 2.3), says league | 0.085 | 0.015 | 0.016 | 0.292 | 0.020 | **0.014** | 0.013 |
| heavy-tailed county (nu 4), says county | 0.005 | 0.003 | 0.003 | 0.010 | 0.012 | **0.004** | 0.003 |
| tall league (1.5 : 1), says league | 0.076 | 0.061 | 0.064 | 0.057 | 0.015 | **0.062** | 0.066 |
| league, says league, 2% of darts mistyped | 0.008 | 0.013 | 0.056 | 0.009 | 0.020 | **0.013** | 0.276 |

**B works on the app's levels.** For every player it matches the research grid
to within 0.002 visits a leg, except one: the pub player, whose 30 mm falls
between the app's 27 and 33 mm levels. A belief over a few discrete levels does
not settle between two of them; it locks onto one (median weight 0.99), and the
pub player kept losing 0.038 visits a leg in the second half of sessions against
the grid's 0.007.

**Blends fix that, for free.** The slider already mixes neighbouring levels,
and a mix agrees with an exact solve to about 0.0005 visits per aim
(`check_interpolation.py`). Three such virtual levels between each pair of
neighbours bring the pub player to 0.024 visits a leg (0.008 in the second
half), and change nothing elsewhere: every other difference is within 2
standard errors. They need no extra download, only more arithmetic.

**Learning pays wherever the stated standard or the shape is wrong, and costs
little where it is right.** Against the app today (fixed), B with blends saves:
- 0.39 visits a leg for a club player who says county;
- 0.16 for a county player who says league;
- 0.07 for a heavy-tailed league player;
- 0.016 for a tall one (B over round and heavy levels).

When the stated standard is right it costs 0.002 to 0.005 visits a leg. Almost
all of that is in the first leg, when the belief is still wide: about 0.03
visits in that leg for a league player who stated their standard correctly.
From the second leg on, B is at least as good as fixed for every player.

**The allowance is insurance that costs nothing.** With every dart entered
correctly, the allowance changes nothing measurable (at most 0.003 visits a
leg, none significant). With 2% of darts mistyped:
- B with the allowance loses 0.013 visits a leg;
- B without it loses 0.056;
- the research grid, with no allowance and no quantisation, loses 0.28. One
  wrong score convinces it the player is someone else.

**The heavy-tailed levels are essential.** Without them, a heavy-tailed league
player loses 0.29 visits a leg instead of 0.015. They cost at most 0.012
anywhere else.

**Tall and wide are better left out.** Including them saves 0.046 visits a leg
on a tall player, and costs 0.004 to 0.011 on every other player. They would pay
only if roughly one player in five had a tall or wide group.

**What the belief learns.** After 10 legs, each player's sigma is within 5%
(median). The heavy-tailed league player is read as heavy-tailed with
probability 1.00. The mildly heavy-tailed county player (nu 4) stays undecided
(0.50), which costs 0.003 visits a leg.

## What the app does

- **Belief:** the round and heavy-tailed levels, plus three blends between
  each pair of neighbours: 78 components in all.
- **Prior:** lognormal (spread 1.4) around the stated average's sigma, half on
  each shape.
- **Update:** after each dart, from the aim and the score entered, using
  `(1 − 0.01)·P + 0.01/57`.
- **Decision:** rule B.

In Python, over the whole board, B with blends takes 64 ms a dart. The app
evaluates only the components that carry the belief's weight, and builds each
blend's values from its two levels' cross terms instead of mixing tables.
