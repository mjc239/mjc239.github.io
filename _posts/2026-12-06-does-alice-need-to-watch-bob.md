---
title: "Does Alice need to watch Bob?"
excerpt: "What it is worth to play a leg of 501 against your opponent rather than the board, a cheap approximation that captures nearly all of it, and why the underdog needs it most"
header:
    image: assets/images/darts_frontpage.jpg
    teaser: assets/images/darts_frontpage.jpg
toc: true
published: true
classes: wide
tags:
 - darts
---

{% include mathjax.html %}

## Playing the board, or playing Bob?

Every strategy in this series so far has had one goal: finish in as few visits as possible. Alice plays the board, and Bob might as well not be there. In the [post on counting visits]({% post_url 2026-11-04-count-visits-not-darts %}), I noted that this is one of two big simplifying assumptions, and promised to come back to it. Real players don't ignore their opponent. If Bob is sitting on $32$, Alice can't afford to spend a visit setting up her favourite double. Several visits behind, she should probably take more risk than the board-only strategy would.

It is possible to solve the game properly. The state becomes both players' scores, and the goal becomes Alice's probability of winning the leg. Martin Haugh and Chun Wang did this in [Play Like the Pros? Solving the Game of Darts as a Dynamic Zero-Sum Game](https://arxiv.org/abs/2011.11031), extending [Graham Baird's](https://www.tandfonline.com/doi/abs/10.1080/01605682.2019.1610341) one-player model to two players. But this is far more expensive. A one-player solve takes a few seconds; the full two-player game takes between $12$ minutes and an hour for each pair of players. And in the [last post]({% post_url 2026-12-04-compress-then-regress %}), I built a surrogate model that gives the solution for any throw without solving anything. A two-player version of that surrogate would need to learn from both players' throws, which means many more of these slow solves.

So before building one, it is worth asking whether we need it. In this post, we'll compare the exact two-player game with a much cheaper approximation, and find that the approximation, plus a little lookahead, captures almost all of the value of watching Bob. The catch is the underdog, who needs it for the whole leg, not just at the finish.

## The exact game

Let $W(u, v)$ be the probability that Alice wins the leg, when she is on $u$, Bob is on $v$, and it is Alice's turn to throw. If Alice's visit takes her to $u'$, it is then Bob's turn, and his chance of winning from there is $W_B(v, u')$, so

$$
W(u, v) = \max_{\text{plan}}\ \mathbb{E}\left[ 1 - W_B(v, u') \right],
$$

where the plan covers all three darts of the visit (each dart's aim can depend on how the previous ones landed), and a checkout wins outright. The scores only go down, so the states can be solved in order of $u + v$, with one complication: a visit that scores nothing, or busts, leaves $u$ unchanged, so $W(u, v)$ and $W_B(v, u)$ depend on each other. These pairs are solved together by iterating to a fixed point.

When Alice and Bob throw the same way, $W_B = W$ and there is one table to solve. When they do not, there are two tables, coupled on every diagonal. I solved twelve throws of equal players, from a $6$mm professional to a $28$mm pub player, including heavy-tailed, tall, wide and leaning throws, and then six pairs of different players.

## A race

The cheap approximation treats the leg as a race. Each player plays their usual one-player strategy, ignoring the other, and the first to finish wins. Let $N_A(u)$ be the number of visits Alice needs to finish from $u$, which is random, and $N_B(v)$ the same for Bob. Alice (throwing first) wins if she needs no more visits than Bob. Because neither player reacts to the other, $N_A(u)$ and $N_B(v)$ are independent, so

$$
W_{\text{race}}(u, v) = \sum_{n} P\big(N_A(u) = n\big)\, P\big(N_B(v) \geq n\big).
$$

The distribution of $N_A(u)$ comes from the one-player solve: the strategy defines a Markov chain on scores, one visit at a time, and the distribution of the number of steps to finish follows from iterating it. So the race needs nothing more than the one-player solves we already have, and a matrix product. Baird suggested something similar at the end of his paper, using the opponent's expected number of visits; the race uses the whole distribution. From here on, "the race" also means this win probability, $W_{\text{race}}$.

| ![The race](/assets/images/2026-12-two-player/the-race.png) |
|:--:|
| Left: how many visits each player needs to finish from $501$. Right: the probability that the player who throws first wins, for twelve pairs of equal players, from the exact game and from the race. |

At the start of the leg, the race is remarkably accurate. For eleven of the twelve throws, it gives the probability that the player throwing first wins to within $0.05$ percentage points of the exact game. The exception is the $6$mm professional, who wins $66.9\%$ of legs when throwing first in the exact game, and $66.6\%$ in the race. The advantage itself falls steadily with the size of the throw: a pub player throwing first wins $53\%$ of legs, because a single visit matters less when you need $17$ of them.

However, the race is not exact everywhere:

| ![Where the race is wrong](/assets/images/2026-12-two-player/where-the-race-is-wrong.png) |
|:--:|
| The exact game minus the race, for every pair of scores. Red: the exact game gives Alice more than the race does; blue, less. |

The errors are mostly small (an average of about $0.1$ percentage points for players between $6$ and $19$mm), but they reach $4$ points at the worst state, and they come in bands at particular scores. The race is built from how many visits each score needs, and contains nothing about how Alice should play differently on a particular score against a particular opponent's score. The tall $10$mm player has the largest errors of the twelve. The $28$mm player has almost none: with so many visits to come, the details average out.

## Judging the advice

Do these small errors in the win probability matter? Only if they lead to bad advice. So, as in the previous posts, we'll judge each approach by the decisions it makes.

Here, a decision is a plan for a whole visit, made with the full rules of the game (busts, doubles, and the option to change aim after each dart), against some estimate of what each possible end of the visit is worth. Let's compare three ways of estimating that:

- **Ignore Bob**: the one-player strategy, valuing the end of the visit by the expected number of visits still needed.
- **Race plus lookahead**: plan the visit exactly, valuing each possible end by the race's win probability. Alice reacts to Bob during this visit, but assumes that from then on, both players ignore each other.
- **Exact**: plan the visit valuing each end by the exact game's win probability.

Each plan is then evaluated under the exact game. The shortfall from the exact plan is the cost of that decision, in win probability. To turn that into a number per leg, we weight each state's cost by how often a leg starting from $501$ v $501$ reaches it, which gives the win probability lost per leg. I computed this at a sample of states (Alice's score every third point up to $181$ and every tenth above, and Bob's every tenth), with Alice allowed to aim anywhere on the board.

| ![Loss per leg](/assets/images/2026-12-two-player/loss-per-leg.png) |
|:--:|
| The win probability Alice loses per leg, compared with the exact game, against an opponent of her own standard. Note the log scale. |

Ignoring Bob costs between $0.04$ and $0.71$ percentage points per leg, with an average of $0.26$. That is about one leg in $400$, and it is largest for the best players, whose legs are short and often decided by a single finish. This confirms what I said in the [post on counting visits]({% post_url 2026-11-04-count-visits-not-darts %}): knowing the opponent's score is worth surprisingly little, but not nothing. That post also said it only matters near the finish, though, and as we'll see, that is not quite true.

Race plus lookahead recovers $90\%$ of it, with an average loss of $0.026$ points per leg. For the tightest players, much of what is left comes not from the finish, but from the scoring phase, with more than $181$ left.

## Why the race goes wrong early

Why should planning against the race do worse than ignoring Bob, so far from the finish? With $300$ or more left, the one-player strategy is almost exactly the right thing to do: score as heavily as possible. Race plus lookahead instead compares the possible ends of the visit using the race's win probabilities, and the race's errors in those probabilities are uneven:

| ![Uneven errors](/assets/images/2026-12-two-player/uneven.png) |
|:--:|
| The race's error in Alice's win probability, for each score she could leave, with Bob on $401$ and about to throw. |

For the $6$mm player, the race underrates leaving some scores by up to $1$ percentage point and overrates others by up to $0.5$. The differences between neighbouring scores are as large as the differences that should decide the plan, so planning against the race leads Alice towards the wrong ones. The tall $10$mm player's errors are almost as large. For a $13$mm player, the errors are a third of the size, and using the race above $181$ costs nothing.

One fix is to switch between the two: use race plus lookahead with $181$ or less left, and the one-player strategy above. This brings the average loss down to $0.019$ points per leg (the purple bars above), and the worst down from $0.11$ to $0.065$.

## Does the correction compress?

The surrogate in the last post worked because the one-player solutions are extremely compressible: one principal component carried $99.74\%$ of the variation between throws. If the exact game is the race plus a correction, perhaps the correction is just as compressible, and a surrogate for it would be cheap to build.

| ![Compression](/assets/images/2026-12-two-player/compression.png) |
|:--:|
| The share of the variation between the twelve throws left out by the first few principal components: for the exact game, and for its difference from the race. |

The exact game compresses well ($95\%$ in one component), but almost all of that is the race. The correction does not: the first component carries $47\%$ of it, and it takes ten components to reach $99\%$ of the variation between these twelve throws. To test whether the components generalise, I rebuilt each throw's correction from the first nine components of the other eleven throws (nearly all that eleven throws can give). The rebuilt corrections were out by between $44\%$ and $87\%$ of the correction's own size (rms), and by more than its whole size for the $28$mm player, whose correction is tiny, and planning with the race plus the rebuilt correction made slightly worse decisions than the race alone.

Twelve throws is not many, and with hundreds of solves the components would generalise better. But at up to an hour a solve, with the race already this close, a correction surrogate is not worth building.

## The underdog

So far, Alice and Bob have been equally good. What changes when they aren't? The app's real use is two different players, so I solved six pairs: a professional against a league player, a close match, two players of the same size with different tails, a tall throw against a wide one, two weaker players, and a pair that differ in every way.

| ![Underdogs](/assets/images/2026-12-two-player/underdogs.png) |
|:--:|
| The win probability Alice loses per leg, for each player in each of the six pairs, with sizes in mm. Shaded: Alice is the weaker player. |

The race is still close, if a little less so: the underdog's chance of winning from $501$ v $501$ is underrated by up to $0.26$ percentage points. But for the underdog, switching at $181$ is a bad rule. Against the tall $10$mm player, the wide $14$mm underdog loses $0.56$ points per leg with it, almost as much as ignoring Bob ($0.60$), while race plus lookahead everywhere loses just $0.005$.

The reason is intuitive. An underdog can't afford to wait until the finish to start reacting to the opponent: by then, the leg is usually lost. Being behind changes the right way to score, and that matters more than the race's uneven errors. With equal players, neither is behind for long, which is why the first twelve throws did not show it.

## One rule for both

So the switch should depend on who is behind, as well as the score. The race already provides a natural measure: Alice's race win probability. I tried rules of the form "use race plus lookahead with $181$ or less left, or when Alice is behind", with "behind" measured either by the race or by the gap in scores. The best rule on the first sixteen cases that I checked used a threshold of $30\%$. Since that threshold was chosen by looking at those cases, I fixed two candidates before checking the remaining four pairs: $30\%$, and the natural choice of $50\%$, "Alice is behind". On the remaining eight cases, the two rules lost exactly the same amount on every one. Across all the cases, they differ on just one, the tall $10$mm player between equals ($0.065$ against $0.082$ points per leg), and that is one of the cases $30\%$ was chosen on.

| Rule | equal: average | equal: worst | different: average | different: worst |
| --- | --- | --- | --- | --- |
| ignore Bob | 0.263 | 0.711 | 0.148 | 0.596 |
| race plus lookahead, always | 0.026 | 0.109 | 0.009 | 0.028 |
| race plus lookahead with $181$ or less | 0.019 | 0.065 | 0.056 | 0.555 |
| **... or when the race gives Alice less than an even chance** | **0.021** | **0.082** | **0.009** | **0.024** |

<p style="text-align:center"><em>Win probability lost per leg, in percentage points, over the twelve equal-player cases and the twelve players in the six pairs.</em></p>

So I chose the natural threshold: plan the visit with the race whenever Alice has $181$ or less left or the race gives her less than an even chance, and play the board otherwise. This recovers $92\%$ of what ignoring Bob costs between equal players, and $94\%$ between different players. Compared with switching on the score alone, it costs equal players a little ($0.021$ points per leg against $0.019$), and saves underdogs a lot.

The rule still loses about $0.02$ points per leg on average, and $0.08$ at worst (for the tall $10$mm player). Most of that comes from the race's uneven errors. Looking two visits ahead would dilute them, but it would cost many times as much to compute, for a gain of less than a leg in a thousand.

## What's next

What have we learned about playing Bob?

- Ignoring the opponent costs about one leg in $400$ on average, and up to one in $140$ for the best players. Small, but not nothing.
- A race between the two players' one-player strategies gets the win probability right to within a fraction of a percentage point, from nothing more than the one-player solves.
- Planning each visit against the race's win probabilities recovers over $90\%$ of the value of watching the opponent, as long as it is used near the finish and whenever Alice is behind. The underdog needs it most.
- The exact game's difference from the race does not compress, so there is no need for a two-player surrogate.

That last point means the app can be opponent-aware without anything new to download: the one-player tables it already has are enough for both players. The [Darts Aim Advisor](/apps/darts/) now has an **Against an opponent** tab. Set both players' averages and scores, and it computes the race in the browser, applies the rule above, and colours the board by Alice's chance of winning the leg when Bob's score matters (and by visits when it doesn't). It opens on one of the clearest cases: Alice on $50$ with her last dart, and Bob on $32$. Playing the board, she would leave $32$ with a single $18$. Against Bob, she should go for the bull: that is worth $1.4$ points of win probability between two $51$-average league players, and $4.2$ points between two $62$-average players.

The code for this post is available in the [DartsStrats repository](https://github.com/mjc239/DartsStrats). The two-player solvers are in `darts/mdp_2player.py` and the race in `darts/race.py`. The experiment is written up in `notebooks/experiments/31-the-two-player-pilot.ipynb`, with a dated log of the whole pilot in `docs/twoplayer-pilot.md`, and the figures for this post come from `notebooks/Posts/2026-12-two-player.ipynb`.
