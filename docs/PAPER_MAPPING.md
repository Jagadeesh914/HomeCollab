# Paper to code mapping

Primary reference: the presented paper (Springer LNCS format). Notation follows the paper. HomeCollab uses a deterministic weighted multi-factor matching algorithm (not a trained machine-learning model).

| Paper | Meaning | Code |
|---|---|---|
| Eq. 1 | E = max(0, D − C) | `engine.ts` `prepareMatch` |
| Eqs. 2–3 | Feasibility indicator F_i, feasible set F | `feasibility.ts` `evaluateFeasibility` |
| Eq. 4 | S_skill = \|R ∩ K_i\| / \|R\| | `factors.ts` `skillScore` |
| Eq. 5 | S_capacity = min(C_i / E, 1) (published); extended with headroom scoring in code | `factors.ts` `capacityScore` (see `CAPACITY_SCORING_LIMITATION.md`) |
| Eq. 6 | S_location = max(0, 1 − d_i / d_max) | `factors.ts` `locationScore` |
| Eq. 7 | S_availability = min(T_overlap / T_req, 1) | `factors.ts` `availabilityScore` |
| Eq. 8 | S_reliability = R_i, S_experience = X_i in [0,1] | `reliability.ts` (normalization helpers) |
| Eq. 9, 11 | M_i = Σ w_k S_k,i; C_k,i = w_k S_k,i | `scoring.ts` `scoreCandidate` |
| Eq. 10 | p* = argmax M_i | `engine.ts` + `ranking.ts` |
| Table 2 | Weights 0.30 / 0.25 / 0.15 / 0.15 / 0.10 / 0.05 | `config.ts` `PAPER_WEIGHTS` |
| Algorithm 1 | Steps 1–8 | `engine.ts` `matchCollaborators` |
| Sec. 6.2 | Random Eligible, Nearest, Skill-Only baselines | `baselines.ts` |
| Table 4 | Scenarios S1–S7 | `test/scenarios.test.ts` (behavioural checks only) |
| Eqs. 12–13 | Top-1, Top-3 | `evaluation.ts` `evaluateScenarios` + `benchmark.ts` (`npm run evaluate`). Synthetic benchmark results (`100.0%` Top-1 / `100.0%` Top-3 on 20 curated scenarios) are new measurements, distinct from the paper's historical `82%` / `90%` prototype figures (not reproduced here) |
| Eqs. 14–16 | Acceptance rate, average distance, matching time | `apps/server/src/services/analytics.ts` (and logged run duration) |

## Implementation choices the paper does not specify

These are exposed in `config.ts` / `reliability.ts` so they can be changed and reported.

| Item | Choice | Why it needs a decision |
|---|---|---|
| Capacity filter | C_i ≥ 1.0 × E (candidate covers the whole excess). **Approved.** | Preserves single-partner order coverage. With the paper's original Eq. 5 (`min(C_i / E, 1)`), every feasible candidate scored `1.0`. See the headroom extension below and `CAPACITY_SCORING_LIMITATION.md`. |
| Capacity score (extension) | `0` if `C_i <= 0`; `0.5 * (C_i / E)` if `0 < C_i < E`; `1 - E / (2 * C_i)` if `C_i >= E` | Implementation extension over Eq. 5 so feasible partners (`C_i >= E`) are differentiated by spare capacity headroom while keeping the 25% weight active. Paper's historical Top-1 (82%) / Top-3 (90%) figures have not been re-evaluated under this extension. |
| Workload filter | workload ≤ 0.9 | Paper lists "acceptable current workload" without a threshold |
| Skill filter | coverage ≥ 0.5 | "Compatible skills" is undefined |
| Availability filter | ≥ 50% of the required window, and ≥ preparation hours | "Compatible availability" / "enough preparation time" are undefined |
| d_max | 15 km default, per-request override | Not given |
| R_i | Bayesian-smoothed rating, prior mean 0.75, strength 10 | Paper says only "normalized"; smoothing keeps few-rating entrepreneurs from outranking established ones |
| X_i | log(1+orders) / log(1+50), capped at 1 | Paper says only "normalized" |
| Distance | Haversine straight-line km | Proxy for travel distance |
| Tie-breaking | score (1e-6) → skill → reliability → distance → per-request ID hash | Eq. 10 does not define ties |
| Requester excluded | A requester is never their own candidate | Operational guard |
| Availability input | Absolute time intervals | The server expands weekly schedules into the request window |

None of these defaults has been validated on real data.

## Application-level definitions (added in the full application)

| Item | Definition |
|---|---|
| C_i (free capacity) | capacity per order cycle minus units committed to other work |
| Workload ratio | committed / capacity, capped to [0, 1] |
| R (required skills) | the skills chosen on the order |
| K_i | the candidate's skill list (names are lower-cased and whitespace-normalised) |
| T_req, T_overlap | the order's collaboration window, and the hours of the candidate's weekly schedule that fall inside it (IST, fixed UTC+05:30 offset) |
| R_i | Bayesian-smoothed star ratings; a partner who withdraws after accepting counts as one 1-star outcome |
| X_i | log-scaled count of completed collaborations plus self-declared past orders |
| Distance | straight-line (Haversine) distance from the order location to the candidate's stored position |
| Capacity reservation | accepting a request adds `request.quantityUnits` to the partner's committed units; `start` moves `accepted -> in_progress` without double-counting capacity; completing or cancelling releases it. Multi-partner splitting (`splitting.ts` `planOrderSplit`) allocates across multiple distinct eligible partners without exceeding `excessUnits` or partner capacity. Real user matching is isolated from synthetic (`isSynthetic`) demo profiles |
