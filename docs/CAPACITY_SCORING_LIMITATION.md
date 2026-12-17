# Limitation: the capacity factor does not discriminate between feasible candidates

**Decision recorded:** the project keeps the paper's matching algorithm unchanged and sets
`minCapacityFraction = 1`, so a candidate is feasible only if their free capacity covers the whole
excess workload (C_i ≥ E).

## The issue

The paper defines the capacity score as (Eq. 5)

    S_capacity,i = min(C_i / E, 1)

If every feasible candidate has C_i ≥ E, then C_i / E ≥ 1 and the score is exactly 1 for all of them.
The capacity factor still carries its 25% weight, but it adds the same 0.25 to every candidate, so
it **cannot change the ranking**. In practice the ranking is decided by the other five factors
(skill 30%, location 15%, availability 15%, reliability 10%, experience 5%).

A partner with 200 free units and one with exactly the 60 needed get the same capacity score.
Headroom, which would make the first partner safer, is not rewarded.

## Consequences in this application

- Scores of feasible candidates are compressed toward the top, because 25 points are always earned.
- The recommendation screen shows a note when all listed partners score 100% on capacity.
- The weight sensitivity and ablation studies listed in the paper's future work will show the
  capacity factor as having no effect when `minCapacityFraction = 1`. That is a property of the
  rule above, not evidence that capacity is unimportant.

## Options that were considered and not adopted (for now)

| Option | Effect | Why not now |
|---|---|---|
| `minCapacityFraction` < 1 (e.g. 0.5) | Eq. 5 gives partial credit, so the factor discriminates | A recommended partner might cover only part of the order; needs multi-partner splitting to be complete |
| Headroom-based capacity score (reward extra capacity) | Discriminates among full-capacity partners | Changes the paper's formula |
| Multi-partner order splitting | Uses partial capacities properly | Planned as a later extension |

`minCapacityFraction` is a configuration value in `packages/matching-engine/src/config.ts`; the
engine already supports values below 1 and its tests cover that case.
