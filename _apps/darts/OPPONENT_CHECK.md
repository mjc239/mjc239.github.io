# Playing an opponent while still learning the player: what does one best guess cost?

December 2026. Script: `solver/check_opponent.mjs`.

When a leg is played alone, every aim is priced over the app's whole belief about the
player. A race against an opponent needs one player, so the app uses the likeliest standard
(the belief's median average) and the likeliest shape, fixed at the start of each visit.
This measures what that gives away.

## Method

1,235 simulated finishes, 8.6 darts each on average. In each one:

- the player says they average 40, 51 or 65, and their true standard and shape are drawn from
  the app's own prior around that;
- the app has already seen 0, 30 or 100 of their darts;
- they start a visit on 40 to 181, against an opponent within 20% of their average, whose
  average the app knows, on 0.4 to 1.6 times their score;
- they follow the app's advice to the end of the leg, and it keeps learning.

At every dart, each way of planning is charged the chance of winning it gives up against the
best aim for the true player. The charges are added up over the finish. All three are charged
at the situations that arise when following the app.

## Result

Points of win chance given up per finish (plus or minus one standard error):

| Darts already seen | One best guess (the app) | The stated average, never updated | Learned advice, ignoring the opponent |
| --- | --- | --- | --- |
| 0 | 0.53 ± 0.05 | 0.59 ± 0.05 | 0.52 ± 0.05 |
| 30 | **0.12 ± 0.02** | 0.57 ± 0.05 | 0.30 ± 0.04 |
| 100 | **0.05 ± 0.01** | 0.52 ± 0.04 | 0.21 ± 0.03 |
| all | **0.23 ± 0.02** | 0.56 ± 0.03 | 0.34 ± 0.02 |

- One best guess is good enough. By the finish of a first leg from 501 the app has usually seen
  20 darts or more, and after 30 the most that a fuller treatment could win back is about
  0.1 points.
- With no darts seen, planning against the opponent is worth nothing over ignoring them: not
  knowing the player costs as much as the opponent's score is worth.
- Learning matters more here than watching the opponent does.

## Limits

- The players are simulated from the app's own prior, so they are the kind of player it expects.
  A tall or wide throw, or a pull to one side, is not tested.
- The opponent's average is taken as known.
