# Capacity scoring: original Eq. 5 limitation and headroom-aware extension

**Status:** Resolved by an implementation extension while preserving single-partner feasibility (`minCapacityFraction = 1`, `C_i >= E`) and the paper's 25% capacity weight.

## The original Eq. 5 limitation

The research paper defines the capacity factor score as (Eq. 5):

    S_capacity,i = min(C_i / E, 1)

Because HomeCollab sets `minCapacityFraction = 1` in `packages/matching-engine/src/config.ts` so a single feasible partner can cover the entire excess workload (`C_i >= E`), every candidate passing feasibility had `C_i / E >= 1`. Under Eq. 5, `S_capacity,i` clamped to exactly `1` for every feasible candidate:

- The 25% capacity weight (`0.25`) added an identical constant `0.25` to all feasible candidates and **could not change candidate rankings**.
- A partner with 200 free units and a partner with exactly the 60 units needed received the same capacity score, leaving headroom unrewarded.
- In practice, rankings among feasible candidates were decided solely by the remaining five factors (skill 30%, location 15%, availability 15%, reliability 10%, experience 5%).

## Implemented headroom-aware extension

To preserve the single-partner feasibility rule (`C_i >= E`, `workloadRatio <= 0.9`) and the 25% weight while allowing available capacity to differentiate feasible candidates, `capacityScore(availableCapacity, excess)` in `packages/matching-engine/src/factors.ts` extends Eq. 5 as follows (for `E > 0`, `C_i = max(availableCapacity, 0)`):

    S_capacity,i =
      0                   if C_i = 0
      0.5 * (C_i / E)     if 0 < C_i < E     (in (0, 0.5))
      1 - E / (2 * C_i)   if C_i >= E        (in [0.5, 1))

How this addresses the limitation:

- **Continuous and monotonic:** Exact-fit candidates (`C_i = E`, zero headroom) score `0.50`; candidates with `2E` score `0.75`; candidates with `3E` score `0.833`, approaching `1.0` asymptotically without saturating on small-excess orders.
- **Active 25% ranking contribution:** Feasible candidates with higher free capacity receive strictly higher capacity scores and weighted contributions, changing rankings when other factors are equal.
- **Accurate explanations:** Partial-coverage flags (`Covers X% of the excess workload`) in `packages/matching-engine/src/explain.ts` are emitted only when `C_i < E` (under custom configs with `minCapacityFraction < 1`), and the obsolete 100%-capacity banner in `OrderDetail.tsx` has been removed.

## Relationship to the research paper

The paper's published Eq. 5 (`min(C_i / E, 1)`), seven-stage methodology, mandatory feasibility constraints, and six-factor weights (`30% / 25% / 15% / 15% / 10% / 5%`) remain the baseline reference. Single-partner matching (`matchCollaborators`) retains `minCapacityFraction = 1`, while multi-partner order splitting (`planOrderSplit` in `packages/matching-engine/src/splitting.ts`) applies the same six weights, mandatory constraints, and headroom-aware capacity scoring across multiple partners when one partner cannot absorb the entire excess.

The paper's reported prototype comparison figures (**Top-1: 82%**, **Top-3: 90%**) are preserved as historical results from the original formulation and have **not** been reproduced or re-evaluated using the updated headroom-aware implementation or the new 20-scenario synthetic benchmark (`npm run evaluate`).
