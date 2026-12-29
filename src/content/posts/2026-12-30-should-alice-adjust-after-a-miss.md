---
title: Should Alice adjust after a miss?
excerpt: How much of a miss to correct with the next dart, why the wildest darts deserve the least correction, and why it does not depend on the score
header:
  image: assets/images/darts_frontpage.jpg
  teaser: assets/images/darts_frontpage.jpg
toc: true
published: false
tags:
- darts
---
## The next dart

Consider Alice aiming at the treble $20$, with her dart landing $15$mm to the left. Where should she aim with the next dart? Should she aim $15$mm further to the right, a little further to the right, or at exactly the same point?

The strategies considered in this series so far have avoided this question. We have assumed that Alice's throwing distribution is centred on her aiming point, or at least that any pull to one side remains constant. However, a real player's pull changes over time: they tire, their stance shifts, and a throw that was straight an hour ago starts to pull to the left. Ignoring this pull is costly, so cannot be the right strategy. However, most of any individual miss is due to the ordinary scatter of the throw, so correcting for the entire miss cannot be right either.

At the end of the [post on learning a player](/learning-a-player/), I suggested adding an option to the app to tap where each dart landed. How should Alice use this information? Throughout this post, I will assume that she can see where each dart lands. None of the results here are measured from a real player: as we will see, the answer depends on one parameter that nobody seems to have measured. At the end, we will look at how this could be measured.

## A pull that wanders

Suppose that Alice's pull $b_t$ takes a small random step before each dart. She maintains a correction $m_t$, which she subtracts from her aim. The difference between the dart's landing point and her target is then

$$
z_t = (b_t - m_t) + \varepsilon_t, \qquad b_{t+1} = b_t + w_t,
$$

where $\varepsilon_t$ represents the ordinary scatter of her throw, with standard deviation $\sigma$ in each direction, and $w_t$ represents the drift, with standard deviation $q$. Alice observes $z_t$, but cannot distinguish how much was due to pull and how much was due to scatter.

The simplest approach is to correct a fixed fraction of each miss. The following plot shows a $16$mm league player whose pull drifts by $5\%$ of her spread with each dart, using three different correction rules:

| ![Three habits](/assets/images/2026-12-adjusting/three-habits.png) |
|:--:|
| Where $300$ darts land relative to the target, for the same throws and the same drift, but three different corrections. The circles have a radius of two standard deviations. |

Correcting the entire miss performs very badly. If Alice's dart lands $15$mm to the left purely by chance, and she moves her aim $15$mm to the right, the next dart includes the scatter from both throws. This is a version of W. Edwards Deming's funnel experiment, in which adjusting a perfectly good process after every result only makes it worse. This strategy costs her $3.8$ extra visits per leg, on top of the $10.2$ she would need if she always knew her pull.

## Why this is easier than it looks

We might expect the optimal correction to depend on the state of the game. Missing a double matters more than missing a treble, so perhaps Alice should correct more cautiously on $32$ than on $501$. Alternatively, she might choose a target that gives her more information about her pull.

In fact, she can ignore the game entirely when choosing the correction, for two reasons:

1. The information Alice obtains from a dart does not depend on where she aimed. She knows the aiming point and observes the landing point, and the difference provides the same information about her pull whether she was aiming at the treble $20$ or the double $16$.
2. A pull simply shifts the board. If Alice subtracts her best estimate of the pull, she is playing the ordinary game with whatever error remains.

So the problem separates into estimating the pull as well as possible, then following the usual strategy. For a Gaussian throwing distribution, the best estimate is given by a Kalman filter, which corrects a constant fraction of each miss once it has settled down. The remaining error in the pull has a constant variance $P$. This separation is exact: Alice plays precisely like an ordinary player with a slightly larger spread, $\sqrt{\sigma^2 + P}$. We already know how many visits this player needs, so there is no new strategy to compute. I checked this by simulating $100{,}000$ legs for each of six cases, allowing the pull to drift between darts. The average number of visits matched in every case.

## How much to correct

| ![The cost of each share](/assets/images/2026-12-adjusting/cost-of-each-share.png) |
|:--:|
| The extra visits a league player needs per leg, compared with a player who always knows their pull, for each share of the miss corrected. The dots mark the best share for each drift. |

For small drift, the optimal fraction to correct is approximately the drift expressed as a fraction of the spread. If Alice's pull wanders by $5\%$ of her spread with each dart, she should correct about $5\%$ of each miss. For a $15$mm miss, this is less than a millimetre.

Even when the pull wanders by half of her spread with each dart, corresponding to a very unsteady player, the optimal fraction is only $39\%$. For none of the drift values in the figure is correcting the entire miss a good strategy.

This is not the first analysis of dart throwing using this approach. [Rob van Beers and colleagues](https://pmc.ncbi.nlm.nih.gov/articles/PMC3656833/) recorded $180$ throws at the bull from each of $17$ people. If a player corrects by the appropriate amount, one miss should provide no information about the next, which is what they observed for the experts. The beginners' misses had a slight tendency to alternate, indicating that they were correcting too much. The authors suggest that beginners could improve quickly simply by making smaller corrections.

## Ignore the wild ones

The analysis so far has assumed a Gaussian throwing distribution. However, when I fitted the throws of $17$ professionals, every player had heavier tails than a Gaussian: most darts land close to the target, but occasionally a dart lands a long way away. How should Alice respond to one of these throws?

| ![Ignore the wild ones](/assets/images/2026-12-adjusting/ignore-the-wild-ones.png) |
|:--:|
| How far to move the aim after a miss of each size, for a player with a $6$mm core and a drift of $5\%$. |

For a Gaussian throwing distribution, a larger miss always requires a larger correction. For a heavy-tailed distribution, the correction initially increases, reaches a maximum at a miss of about $10$mm, and then decreases. A $40$mm miss is so unlikely to be caused by a pull that the best explanation is simply a bad dart. Alice should therefore move her aim less than half as far as she would after a $10$mm miss.

How much difference does this make? Let's compare some correction rules for three heavy-tailed players, again with a drift of $5\%$:

| ![The cost of each habit](/assets/images/2026-12-adjusting/cost-of-each-habit.png) |
|:--:|
| The extra visits needed per leg for each habit, compared with a player who always knows their pull. |

For the league player, correcting $5\%$ of every miss costs $0.73$ visits per leg, compared with $0.32$ for the full rule. Most of this difference comes from ignoring the wild throws. This suggests a much simpler rule which performs nearly as well: correct $5\%$ of each miss, but make no correction for a miss greater than three times the core width of the throwing distribution (the heavy-tailed equivalent of $\sigma$). About one dart in six falls outside this threshold.

However, this simple rule has a problem, which I only discovered because some of the simulated games never finished. If Alice's pull drifts beyond the cut-off, all of her darts appear to be wild throws. She ignores every one of them, and never recovers. With a drift of $50\%$, this happened to $44\%$ of players within $2{,}000$ darts, although it never happened with a drift of $20\%$ or less. The solution is to act on a second consecutive wild dart if it lands on the same side as the first. This costs slightly more than the simple rule when the drift is small ($0.40$ visits rather than $0.36$ for the league player), but no players get lost.

## How much does a real player drift?

All of these results depend on the drift, which I do not know for a real player. How could we measure it?

In simulated sessions for a heavy-tailed player with a drift of $5\%$, $200$ darts typically narrow the estimate down to between $1.5\%$ and $7\%$, and $500$ darts to between $3\%$ and $7\%$. This corresponds to one or two evenings of throwing. However, this only works if we know how the player was correcting. Alice will adjust to what she sees without realising it, and these corrections will hide the drift. She therefore needs to throw without seeing where her darts land, while someone else records them.

## What's next

What can we conclude about adjusting after a miss?

- Correct a small fraction of each miss, approximately equal to the drift as a fraction of the spread. With a drift of $5\%$, correcting the entire miss costs a league player between $3.8$ and $5.6$ visits per leg, depending on the tail of their throwing distribution.
- Ignore a wild dart, unless the next dart also goes wild in the same direction.
- The correction does not depend on the score, so it can be added to any strategy without solving a new strategy problem.

Of course, there are features of a real player's throw that this model does not capture. A pull might fade away by itself, which would favour smaller corrections, or appear suddenly, which would favour larger ones. The pull might also vary between targets.

The optimal corrections are usually less than a millimetre, which is too small for anyone to aim that precisely. What matters is how these corrections accumulate over many darts. Keeping track of this is much better suited to an app than to a player: tap where each dart lands, and be told to move $4$mm to the right only when it is worth doing.

The code for this post is available in the [DartsStrats repository](https://github.com/mjc239/DartsStrats). The correction rules are in `darts/correction.py`, the experiment is written up in `notebooks/experiments/32-should-you-adjust-after-a-miss.ipynb`, and the figures for this post come from `notebooks/Posts/2026-12-adjusting.ipynb`.
