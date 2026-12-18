# HomeCollab – Research Implementation Audit Report

**Reference Paper:** Challa Jagadeesh, Dama Nagamani, Edara Sai Varsha, and Gadde Akhil Kumar, *"AI-Based Collaboration Platform for Home Entrepreneurs"* (Springer LNCS manuscript, R.V.R. & J.C. College of Engineering).  
**Audited Codebase:** HomeCollab TypeScript monorepo (`@homecollab/matching-engine`, `@homecollab/shared`, `@homecollab/server`, `@homecollab/web`).  
**Scope:** Comparison of the implemented and tested HomeCollab system against the paper's methodology, mathematical equations, weights, baselines, scenarios, and reported metrics. No application code or model claims were altered in creating this report.

---

## 1. Project Overview and Research Objective

HomeCollab addresses temporary capacity shortages among home chefs, bakers, and micro-entrepreneurs whose incoming order demand $D$ exceeds their own production capacity $C$. Instead of rejecting orders, delaying fulfillment, or choosing an overloaded neighbor based solely on proximity or skill, the platform identifies eligible peer entrepreneurs and ranks them transparently across six operational and profile criteria.

### System Architecture & Algorithmic Nature
HomeCollab implements a **deterministic weighted multi-factor decision and ranking system**, **not** a trained machine-learning model or neural network. All scores, feasibility filters, and natural-language explanations are computed from explicit mathematical rules and fixed weights in pure TypeScript (`packages/matching-engine`).

| Workspace | Responsibility | Source |
|---|---|---|
| `@homecollab/matching-engine` | Dependency-free core matching algorithm, feasibility filtering, headroom-aware capacity extension, multi-partner splitting, baselines, and benchmark evaluation | `packages/matching-engine/src/` |
| `@homecollab/shared` | Shared DTO contracts, domain constants, city presets, and skill suggestions | `packages/shared/src/` |
| `@homecollab/server` | Express API, scrypt auth, session versioning, verification/reset tokens, order/allocation transactions, user-scoped notifications, PostgreSQL (`DrizzleRepo`) & `MemoryRepo`, synthetic seed | `apps/server/src/` |
| `@homecollab/web` | React 19 + Vite + Tailwind CSS SPA (dashboard, 6-section profile, orders, single/split recommendation views, 5-stage collaborations, notifications, analytics) | `apps/web/src/` |

### Alignment with Paper Objectives (Paper Section 3)
1. **Detect excess workload requiring collaboration:** Implemented via Eq. 1 ($E = \max(0, D - C)$) in `prepareMatch` and `OrderService.create`.
2. **Verify mandatory operational constraints before ranking:** Implemented in `evaluateFeasibility` (`feasibility.ts`).
3. **Rank feasible candidates across six weighted factors:** Implemented in `scoreCandidate` (`scoring.ts`) and `compareScored` (`ranking.ts`).
4. **Provide interpretable factor-level explanations:** Implemented in `buildExplanation` (`explain.ts`) and displayed via `"Why this match?"` in `OrderDetail.tsx`.
5. **Compare against simpler baselines:** Implemented in `baselines.ts` (`Random Eligible`, `Nearest Candidate`, `Skill-Only`) and benchmarked via `evalCli.ts` (`npm run evaluate`).
6. **Evaluate ranking performance and operational metrics:** Top-1 / Top-3 benchmark framework in `evaluation.ts`; live `AcceptanceRate`, `completionRate`, average collaboration distance ($D_{\text{avg}}$), and matching latency ($T_{\text{match}}$) in `AnalyticsService` (`analytics.ts`).

---

## 2. Research Methodology and Seven-Stage Framework

Paper Section 4.1 (and Fig. 1 / Algorithm 1) defines a strict seven-stage pipeline where mandatory feasibility filtering precedes weighted ranking:

| Stage | Paper Framework (Section 4.1 & Algorithm 1) | Code Implementation |
|---|---|---|
| **1. Excess-Demand Detection** | Compute $E = \max(0, D - C)$. Return *"Collaboration Not Required"* if $E = 0$. | `prepareMatch` (`engine.ts`) & `matchCollaborators` returns `"COLLABORATION_NOT_REQUIRED"` when `excess === 0`. |
| **2. Candidate Identification** | Gather candidate attributes (skills, capacity, workload, availability, location, preparation time, reliability, experience) from population $P$. | `repo.listCandidateBundles` (scoped by bounding box, `openToCollab`, `excludeId`, and `isSynthetic` isolation) + `toCandidateProfile` (`candidates.ts`). |
| **3. Feasibility Filtering** | Compute indicator $F_i$ and feasible set $F = \{p_i \in P \mid F_i = 1\}$. If $F = \emptyset$, return *"No Suitable Collaborator Available"*. | `evaluateFeasibility` (`feasibility.ts`); `matchCollaborators` returns `"NO_SUITABLE_COLLABORATOR"` when `feasible.length === 0`, recording rejection counts per constraint. |
| **4. Feature Normalization** | Normalize factor scores $S_{\text{skill},i}, S_{\text{capacity},i}, S_{\text{location},i}, S_{\text{availability},i}, R_i, X_i \in [0, 1]$. | `factors.ts` (`skillScore`, headroom `capacityScore`, `locationScore`, `availabilityScore`) + `reliability.ts` (`smoothedReliability*`, `normalizeExperience`). |
| **5. Weighted Multi-Factor Ranking** | Compute overall score $M_i = \sum_k w_k S_{k,i}$ using Table 2 weights. | `scoreCandidate` (`scoring.ts`). |
| **6. Candidate Selection** | Select $p^* = \arg\max_{p_i \in F} M_i$ and order candidates in descending score order. | `scored.sort(compareScored(requestId))` (`ranking.ts`) + optional `topK` slice (`engine.ts`). |
| **7. Recommendation Explanation** | Compute $C_{k,i} = w_k S_{k,i}$ and surface interpretable factor breakdown + run logging. | `buildExplanation` (`explain.ts`), persisted via `RunRecord` (`recommendations.ts`), rendered in `OrderDetail.tsx` (`ScoreBreakdown`). |

---

## 3. Equation-by-Equation Comparison (Eqs. 1–16)

| Eq. | Concept | Research Paper Definition | Actual Implementation & Location | Match / Extension Status |
|---|---|---|---|---|
| **Eq. 1** | Excess demand | $E = \max(0, D - C)$ | `Math.max(0, requirement.demand - requirement.ownCapacity)` (`engine.ts`, `splitting.ts`, `orders.ts`) | **Exact match** |
| **Eqs. 2–3** | Feasibility filter | $F_i = 1$ iff all constraints pass; $F = \{p_i \in P \mid F_i = 1\}$ | `evaluateFeasibility` checks 7 conditions with `EPS = 1e-9` and collects all failing reasons (`feasibility.ts`) | **Exact match** (adds multi-reason diagnostics and explicit numerical thresholds) |
| **Eq. 4** | Skill compatibility | $S_{\text{skill},i} = \frac{\|R \cap K_i\|}{\|R\|}$ | `skillScore(required, candidate)` (`factors.ts`); lower-cases and collapses whitespace via `normalizeSkillSet` | **Exact match** (with string normalization) |
| **Eq. 5** | Capacity availability | $S_{\text{capacity},i} = \min\left(\frac{C_i}{E}, 1\right)$ | `capacityScore(availableCapacity, excess)` (`factors.ts`): piecewise headroom curve (`0`, `0.5 C/E`, `1 - E/(2C)`) | **Intentional extension** (see Section 6) |
| **Eq. 6** | Location suitability | $S_{\text{location},i} = \max\left(0, 1 - \frac{d_i}{d_{\max}}\right)$ | `locationScore(distanceKm, maxDistanceKm)` (`factors.ts`) with Haversine great-circle distance `haversineKm` (`geo.ts`, Earth radius `6371` km) | **Exact match** (Haversine metric specified in code) |
| **Eq. 7** | Availability compatibility | $S_{\text{availability},i} = \min\left(\frac{T_{\text{overlap},i}}{T_{\text{req}}}, 1\right)$ | `availabilityScore(overlapHours, requiredHours)` (`factors.ts`) computed via `overlapMs` (`time.ts`) from IST weekly schedules | **Exact match** |
| **Eq. 8** | Reliability & experience | $S_{\text{reliability},i} = R_i$, $S_{\text{experience},i} = X_i \in [0, 1]$ | `smoothedReliabilityFromSums` (Bayesian prior $\mu_0=0.75, \nu_0=10$) and `normalizeExperience` ($\log$ saturation at 50) in `reliability.ts` | **Implementation choice** (paper only requires $[0,1]$ normalization) |
| **Eq. 9** | Weighted matching score | $M_i = \sum_{k} w_k S_{k,i}$ (with Table 2 weights) | `scoreCandidate` sums `weights[k] * factors[k]` (`scoring.ts`) | **Exact match** |
| **Eq. 10** | Candidate selection | $p^* = \arg\max_{p_i \in F} M_i$ | `compareScored(requestId)` (`ranking.ts`) with `1e-6` quantization & multi-level tie-breaking | **Exact match + deterministic tie-breaker** |
| **Eq. 11** | Factor contribution | $C_{k,i} = w_k S_{k,i},\ M_i = \sum_k C_{k,i}$ | `contributions[k] = weights[k] * factors[k]` (`scoring.ts`) + share `contribution / score` (`explain.ts`) | **Exact match** |
| **Eqs. 12–13** | Top-1 & Top-3 evaluation | $\frac{\text{Correct Top-1/3}}{\text{Evaluated}} \times 100$ | `evaluateScenarios` computes `top1Accuracy` & `top3Accuracy` (`evaluation.ts`) on curated synthetic scenarios (`benchmark.ts`) | **Exact formula** (evaluated on a separate curated synthetic dataset) |
| **Eqs. 14–16** | Live operational metrics | Acceptance rate, $D_{\text{avg}}$, $T_{\text{match}} = t_{\text{end}} - t_{\text{start}}$ | Computed from live DB records in `AnalyticsService.summary` (`analytics.ts`) and `performance.now()` in `RecommendationService` (`recommendations.ts`), plus added `completionRate` | **Exact match + completionRate extension** |

---

## 4. Research Weights

Table 2 of the paper defines six fixed weights totaling `1.00`. They are verified verbatim in `PAPER_WEIGHTS` inside `packages/matching-engine/src/config.ts` and validated to sum to `1` (`|sum - 1| <= 1e-9`) in `validateConfig`:

| Factor | Paper Weight (Table 2) | Implementation Constant (`PAPER_WEIGHTS`) | Verification |
|---|---:|---:|---|
| Skill compatibility | 30% | `0.3` | Tested in `config.test.ts` & `engine.test.ts` |
| Capacity availability | 25% | `0.25` | Tested in `config.test.ts` & `engine.test.ts` |
| Location suitability | 15% | `0.15` | Tested in `config.test.ts` & `engine.test.ts` |
| Availability compatibility | 15% | `0.15` | Tested in `config.test.ts` & `engine.test.ts` |
| Reliability / rating | 10% | `0.1` | Tested in `config.test.ts` & `engine.test.ts` |
| Experience | 5% | `0.05` | Tested in `config.test.ts` & `engine.test.ts` |
| **Total** | **100%** | **1.00** | Exact match; untouched across Phases 1–4 |

---

## 5. Feasibility Thresholds (Implementation Choices)

While Paper Section 4.2 specifies *which* six constraints are mandatory, it leaves their exact numerical cutoffs unspecified. `DEFAULT_CONFIG.feasibility` in `packages/matching-engine/src/config.ts` externalizes these cutoffs explicitly as **implementation choices** (each evaluated in `evaluateFeasibility` with `EPS = 1e-9` tolerance):

| Constraint Key | Implemented Threshold | Condition Checked | Status |
|---|---|---|---|
| `SELF` | Requester excluded | `c.id !== r.requesterId` | Operational guard |
| `CAPACITY` | `minCapacityFraction = 1.0` | `c.availableCapacity >= 1.0 * excess` *(relaxed to `minSplitUnits = 1` in multi-partner `planOrderSplit`)* | **Implementation choice** (approved to require single-partner full coverage in single mode) |
| `WORKLOAD` | `maxWorkloadRatio = 0.9` | `c.workloadRatio <= 0.9` (`committedUnits / capacityUnits`) | **Implementation choice** |
| `SKILLS` | `minSkillCoverage = 0.5` | `skillCoverage >= 0.5` | **Implementation choice** |
| `AVAILABILITY` | `minAvailabilityFraction = 0.5` | `overlapHours / requiredHours >= 0.5` | **Implementation choice** |
| `PREPARATION_TIME` | Per-order `preparationHours` | `overlapHours >= r.preparationHours` | Paper requirement (threshold supplied by order) |
| `LOCATION` | `defaultMaxDistanceKm = 15` | `distanceKm <= maxDistanceKm` (order override allowed) | **Implementation choice** |

Unlike short-circuit filtering, `evaluateFeasibility` checks all seven rules on every candidate and records every failing constraint into `diagnostics.rejectedByReason`.

---

## 6. Capacity-Scoring Divergence and Headroom Extension

### Paper Eq. 5 vs. Implementation
- **Published Paper Eq. 5:**
  $$S_{\text{capacity},i} = \min\left(\frac{C_i}{E},\, 1\right)$$
- **Implemented Extension (`capacityScore` in `packages/matching-engine/src/factors.ts`):**
  $$S_{\text{capacity}}(C_i, E) = \begin{cases} 0, & C_i \le 0 \\ 0.5 \cdot \dfrac{C_i}{E}, & 0 < C_i < E \\ 1 - \dfrac{E}{2C_i}, & C_i \ge E \end{cases}$$

### Why This Extension Was Necessary
Under the mandatory whole-excess feasibility threshold (`minCapacityFraction = 1.0`, i.e., $C_i \ge E$), every candidate surviving Stage 3 satisfies $C_i / E \ge 1$. Plugging any feasible candidate into the original Eq. 5 clamped $S_{\text{capacity},i}$ to `1.0` identically for every feasible candidate — giving an exact-fit kitchen ($C_i = E = 60$) and a kitchen with 3x headroom ($C_i = 180$) the exact same `0.25` capacity contribution and preventing the 25% weight from ever affecting rankings.

### Behavior of the Implemented Formula
- Continuous and strictly monotonically increasing across all $C_i > 0$.
- Partial capacity ($0 < C_i < E$, used when `minCapacityFraction < 1` or multi-partner splitting) maps smoothly into $(0, 0.5)$.
- Exact full coverage ($C_i = E$, zero spare buffer) scores $0.50$.
- Excess headroom scales asymptotically toward $1.0$: $C_i = 2E \Rightarrow 0.75$, $C_i = 3E \Rightarrow 0.833$, $C_i = 5E \Rightarrow 0.90$.
- Feasibility (`CAPACITY` exclusion), the 25% weight (`0.25`), and the paper's published Eq. 5 formula documentation remain intact.

---

## 7. Reliability Smoothing and Experience Normalization (Implementation Choices)

Paper Eq. 8 defines normalized $R_i, X_i \in [0, 1]$ without prescribing functional forms. `packages/matching-engine/src/reliability.ts` implements both as explicit, documented choices:

1. **Bayesian-Smoothed Reliability (`smoothedReliability` / `smoothedReliabilityFromSums`):**
   - Each 1–5 star rating is mapped linearly to $[0, 1]$: $y = \frac{\text{stars} - 1}{4}$.
   - Using prior mean $\mu_0 = 0.75$ and prior pseudo-count $\nu_0 = 10$ (`DEFAULT_RELIABILITY_PRIOR`):
     $$R_i = \frac{10 \times 0.75 + \sum_{j=1}^{n} \frac{\text{stars}_j - 1}{4}}{10 + n}$$
   - An unrated entrepreneur ($n = 0$) starts at `0.75`, preventing one early 5-star rating ($n = 1 \Rightarrow 0.773$) from outranking an established collaborator with many 5-star completions ($n = 30 \Rightarrow 0.938$).
   - Partner withdrawal after accepting a collaboration records a 1-star penalty outcome (`y = 0`) in `getReliabilityAggregates`.

2. **Logarithmically Saturating Experience (`normalizeExperience`):**
   $$X_i = \min\left(1,\; \frac{\ln(1 + \text{completedOrders})}{\ln(1 + 50)}\right)$$
   - `completedOrders` combines persisted completed collaborations plus `declaredExperienceOrders` (`candidates.ts`). Saturates at `1.0` once `50` completed orders are reached (`20` orders $\approx 0.774$).

---

## 8. Deterministic Ranking and Tie-Breaking

Paper Eq. 10 specifies $p^* = \arg\max_{p_i \in F} M_i$ without specifying how equal or near-equal scores are ordered. `compareScored(requestId)` in `packages/matching-engine/src/ranking.ts` implements a deterministic total order independent of candidate input order:

1. Quantized total score $M_i$ (`Math.round(score * 1e6)`) **descending** (absorbs IEEE-754 floating-point noise).
2. Quantized skill score $S_{\text{skill},i}$ **descending**.
3. Quantized reliability score $R_i$ **descending**.
4. Distance $d_i$ (`distanceKm`) **ascending**.
5. 32-bit FNV-1a hash of `"${requestId}:${candidateId}"` **ascending** (avoids bias toward older accounts or sequential IDs).
6. Candidate ID string (`a.candidate.id < b.candidate.id`) **ascending** as final mathematical tie-breaker.

---

## 9. Recommendation Explanations and Factor Contributions

Consistent with Paper Eq. 11 ($C_{k,i} = w_k S_{k,i},\ M_i = \sum_k C_{k,i}$), `buildExplanation` (`packages/matching-engine/src/explain.ts`) constructs deterministic template explanations without any generative AI:

- Computes each factor's absolute `contribution` ($w_k S_{k,i}$) and relative `share` (`contribution / M_i`, summing to `1.0`).
- Identifies `strongest` (highest `contribution`) and `weakest` (lowest raw factor score $S_{k,i}$).
- Attaches deterministic `flags`:
  - `Covers X% of the excess workload` (only emitted when `availableCapacity < excess`, e.g. under multi-partner splits or custom configs)
  - `Available for X% of the required window` (when $S_{\text{availability}} < 1$)
  - `No rating history yet` (when `ratingCount === 0`)
  - `Near the maximum acceptable distance` (when $S_{\text{location}} < 0.25$)
- Produces a readable `summary` string rendered inside the `"Why this match?"` accordion in `OrderDetail.tsx`, alongside matched vs. missing skills, available units capacity, and a notice that the deterministic weighted score measures suitability rather than outcome probability.

---

## 10. Multi-Partner Order Splitting (Implementation Extension)

Paper Algorithm 1 covers single-partner selection. HomeCollab extends the platform with deterministic multi-partner splitting in `packages/matching-engine/src/splitting.ts` (`planOrderSplit`, `SPLIT_ENGINE_VERSION = "0.2.0"`):

- **Constraint preservation:** Enforces all mandatory constraints (`WORKLOAD`, `SKILLS`, `AVAILABILITY`, `PREPARATION_TIME`, `LOCATION`, `SELF`) identically via `evaluateFeasibility`, relaxing only the single-partner whole-excess capacity floor down to `minSplitUnits` (default `1`).
- **Scoring & allocation:** Ranks eligible partners using the identical `PAPER_WEIGHTS` and headroom-aware `capacityScore` relative to `targetUnits`, then allocates `allocatedUnits = min(remaining, floor(availableCapacity))` greedily in deterministic rank order.
- **Outcomes:** Reports `"COLLABORATION_NOT_REQUIRED"`, `"FULL_ALLOCATION"`, `"PARTIAL_ALLOCATION"` (with human-readable `shortfallReason` when combined capacity falls short), or `"NO_SUITABLE_COLLABORATOR"`.
- **Database & Concurrency Guarantees (`CollaborationService`, `DrizzleRepo`, `MemoryRepo`):** Atomic split dispatch (`allocateSplit`), rejection reassignment (`reassignRemaining` excluding previously rejected/active partners), row locking (`SELECT ... FOR UPDATE`), partial unique index `uniq_active_request_per_partner` across `('pending', 'accepted', 'in_progress', 'completed')`, and capacity release on completion/cancellation ensure no partner can be overbooked and no order fulfills until all allocated units are completed.

---

## 11. Baseline Methods

Implemented in `packages/matching-engine/src/baselines.ts` (`rankWithBaseline`), matching Paper Section 6.2 (p. 7). Every method operates on the **exact same feasible candidate set $F$** so evaluation differences isolate the ranking heuristic itself:

| Method | Code Identifier | Behavior |
|---|---|---|
| **Random Eligible** | `"random-eligible"` | Normalizes candidate order via `fnv1a32`, then applies a deterministic seeded Fisher–Yates shuffle (`mulberry32(seed)`) across $F$. |
| **Nearest Candidate** | `"nearest"` | Sorts $F$ ascending by Haversine `distanceKm`, breaking exact ties with `compareScored`. |
| **Skill-Only** | `"skill-only"` | Sorts $F$ descending by Eq. 4 `factors.skill`, breaking exact ties with `compareScored`. |
| **Proposed Multi-Factor** | `"proposed"` (`matchCollaborators`) | Ranks $F$ descending by weighted six-factor score $M_i$ with headroom-aware capacity scoring and deterministic tie-breaking. |

---

## 12. Behavioural Research Scenarios S1–S7

Paper Table 4 (p. 7) defines seven diagnostic scenarios to verify engine logic. These are implemented as behavioral regression checks in `packages/matching-engine/test/scenarios.test.ts` (distinct from performance evaluation):

| ID | Paper Condition & Purpose | Verified Code Check (`scenarios.test.ts`) |
|---|---|---|
| **S1** | Low demand with multiple feasible candidates (basic ranking) | `demand = 50, own = 40` ($E = 10$); all 3 feasible candidates ranked in reliability order. |
| **S2** | Moderate demand with several candidates (typical operation) | Best combined candidate (`1 km`, reliability `0.9`, experience `0.6`) outranks weaker/farther peers. |
| **S3** | High demand with limited feasible candidates (candidate scarcity) | $E = 90$: only candidate with `100` free capacity passes; 3 lower-capacity candidates rejected under `CAPACITY`. |
| **S4** | Extreme demand with no feasible candidate (no-collaborator handling) | `demand = 1000` returns status `"NO_SUITABLE_COLLABORATOR"` and `ranked = []` instead of forcing a match. |
| **S5** | Similar location, different workload/capacity (multi-factor headroom trade-off) | Tests both partial (`minCapacityFraction = 0.5`: `60` vs `30` gives `0.0625` score diff) and full coverage (`120` vs `60` gives `0.0625` diff from headroom curve). |
| **S6** | Strong candidate unavailable (feasibility-before-ranking behavior) | Candidate with reliability `1.0` and experience `1.0` but empty `availability` is rejected (`AVAILABILITY`); weaker available candidate wins. |
| **S7** | Nearby overloaded candidate vs. farther feasible candidate (constraint interaction) | Nearby (`1 km`) with `workloadRatio = 0.95` is rejected; `10 km` candidate wins (unless `maxWorkloadRatio` is relaxed to `1.0`). |

---

## 13. Verification & Testing Evidence

Checks span three execution contexts and must be interpreted by their exact environment scope:

| Check | Command | Executed Result | Scope & Environment Notes |
|---|---|---|---|
| **Matching Engine Unit Tests** | `npm test -w @homecollab/matching-engine` | **64 / 64 passed** (0 failed, 11 suites) | Directly executed after matching-engine changes; verifies weights, Eqs. 1–11, headroom `capacityScore`, S1–S7, `planOrderSplit`, and `evaluation.ts`. |
| **Server Tests (In-Memory)** | `npm test -w @homecollab/server` | **89 / 89 passed** (0 failed, 19 suites, 1 PostgreSQL suite skipped) | Directly executed after migration runner update (`migrate.test.ts` + Phase 4 notifications & `in_progress` flow/HTTP tests); `DrizzleRepo (PostgreSQL)` skipped locally because `TEST_DATABASE_URL` is unset in `.env`. |
| **PostgreSQL Integration Suite** | `TEST_DATABASE_URL=... npm test -w @homecollab/server` | **101 / 101 passed** *(previously verified run)* | Verified in user's PostgreSQL-configured run after splitting enum addition (`0002` `-- migrate: no-transaction`) and DDL (`0003`); comprises all 89 core/migration tests + all 12 `DrizzleRepo (PostgreSQL)` contract tests. **Not re-run** in the current local shell where `TEST_DATABASE_URL` is unset. |
| **Workspace TypeScript Check** | `npm run typecheck` | **Passed** (4 / 4 workspaces) | Verified cleanly after latest source/test edits (`matching-engine`, `shared`, `server`, `web`). |
| **Frontend Production Build** | `npm run build` | **Passed** (`vite build`) | Verified cleanly (`apps/web/dist`, 49 modules) after all Phase 4 UI/UX edits. |
| **Playwright Chromium E2E** | `BASE_URL=http://localhost:4001 npm run e2e` | **5 / 5 passed** (0 failed) *(verified against fresh server)* | Executed against a fresh `PORT=4001 npm run start:memory` server after fixing async notification sync in `e2e/journey.e2e.ts` (covers redirects, registration -> `/app/profile` flow, full collaboration + rating + analytics, split allocation + forgot/verify pages, notifications drawer + `Start work` `in_progress` + mobile `390x844` layout). *(Note: port `4000` held a pre-existing stale process lacking `/api/notifications`, failing 2/5 until run cleanly against the fresh `:4001` server.)* |
| **Security Dependency Audit** | `npm audit --omit=dev` / `npm audit` | **0 prod vulnerabilities** / **4 moderate dev-only** | Full `npm audit` findings are restricted to dev-only `drizzle-kit@0.31.11 → @esbuild-kit/esm-loader → @esbuild-kit/core-utils → esbuild <=0.24.2`; forced `drizzle-kit@0.18.1` downgrade intentionally rejected. |

---

## 14. Synthetic Benchmark Evaluation Results (`npm run evaluate`)

HomeCollab includes a reproducible 20-scenario benchmark module (`packages/matching-engine/src/benchmark.ts`, `evaluation.ts`, `evalCli.ts`) constructed **independently** of algorithm predictions (`expectedSuitablePartnerIds` authored from operational domain suitability criteria across categories `normal`, `capacity`, `skill`, `location`, `availability`, `reliability`, `tie`, and `no_match`, scenarios `B01`–`B20`):

| Method | Scenarios | Top-1 Accuracy | Top-3 Accuracy |
|---|---:|---:|---:|
| **Proposed Multi-Factor** (`proposed`) | 20 | **20 / 20 (100.0%)** | **20 / 20 (100.0%)** |
| **Skill-Only** (`skill-only`) | 20 | **18 / 20 (90.0%)** | **20 / 20 (100.0%)** |
| **Nearest Candidate** (`nearest`) | 20 | **17 / 20 (85.0%)** | **20 / 20 (100.0%)** |
| **Random Eligible** (`random-eligible`) | 20 | **11 / 20 (55.0%)** | **20 / 20 (100.0%)** |

> **Scope Caveat:** These figures measure deterministic ranking consistency on **20 curated synthetic scenarios** designed specifically to exercise feasibility guards, capacity headroom separation, multi-factor trade-offs, ties (`B10`, `B15`), and no-match cases (`B18`–`B20`). Because all methods run on the filtered feasible set $F$ and several scenarios have $\le 3$ feasible candidates, Top-3 reaches 100% across all baselines on this synthetic fixture. These results do **not** represent real-world field accuracy or statistical significance.

---

## 15. Distinction from Historical Paper Results

| Metric | Paper Table 5 (Historical Prototype) | HomeCollab `npm run evaluate` (Synthetic Benchmark) |
|---|---|---|
| **Proposed Multi-Factor** | **82% Top-1 / 90% Top-3** | **100.0% Top-1 / 100.0% Top-3** (20 synthetic cases) |
| **Skill-Only** | **72% Top-1 / 80% Top-3** | **90.0% Top-1 / 100.0% Top-3** (20 synthetic cases) |
| **Nearest Candidate** | **64% Top-1 / 72% Top-3** | **85.0% Top-1 / 100.0% Top-3** (20 synthetic cases) |
| **Random Eligible** | **53% Top-1 / 61% Top-3** | **55.0% Top-1 / 100.0% Top-3** (20 synthetic cases) |
| **Acceptance Rate & Distance** | `N/A` (not measured in prototype) | Live `AnalyticsService` from real DB records (`N/A` when empty) |
| **Capacity Formulation** | Original Eq. 5 ($\min(C_i / E, 1)$) | Headroom-aware piecewise extension (`0`, `0.5 C/E`, `1 - E/(2C)`) |

**Strict Integrity Statement:** The historical **82% Top-1** and **90% Top-3** figures reported in Paper Section 8 (Table 5) belong to the original prototype experiment and **have NOT been reproduced or re-evaluated** against this codebase or the headroom-aware Eq. 5 extension.

---

## 16. Limitations, Security Considerations, and Future Work

### Technical & Domain Limitations
1. **No large-scale or field validation:** Neither weights, Bayesian priors ($\mu_0=0.75, \nu_0=10$), experience saturation ($50$), nor threshold defaults (`0.9` workload, `0.5` skills/availability, `15` km) have been calibrated against real longitudinal entrepreneur data.
2. **Spatial and temporal simplifications:** Distances use straight-line Haversine kilometers rather than road-network travel times; availability schedules assume IST (`UTC+05:30`).
3. **Self-declared operational inputs:** Production capacity, skills, and historical order counts rely on honest entrepreneur updates (rating abuse is mitigated only via completed-collaboration bilateral uniqueness and withdrawal penalties).
4. **Email transport:** Without `EMAIL_WEBHOOK_URL` configured, verification and password reset links log to server stdout cleanly in dev/test rather than dispatching external email.

### Security Posture Summary ([docs/SECURITY.md](SECURITY.md))
- **In place:** scrypt per-user salted hashing with constant-time comparison, `HttpOnly`/`SameSite=Lax`/`Secure` JWT cookies with `sessionVersion` revocation on password reset, SHA-256 hashed single-use expiring tokens for verification (24h) and reset (30m), `Origin` CSRF validation, strict `.strict()` Zod schemas, row-level locks + partial unique DB constraints, coordinate privacy (only city & rounded distance shared), `isSynthetic` pool isolation, user-scoped notifications (`404` on cross-user access), and per-IP rate limiting (20/min).
- **Known operational gaps:** In-memory per-process rate limiting (pair with reverse-proxy limits at scale), static assets rely on reverse-proxy CSP headers, and no external penetration test or cross-browser (Firefox/WebKit) accessibility audit has been run.
- **Dependency hygiene:** `npm audit --omit=dev` = **0 vulnerabilities**; full `npm audit` = **4 moderate** dev-only findings (`drizzle-kit` → `esbuild`).

### Future Work (Paper Section 10 & [docs/ROADMAP.md](ROADMAP.md))
1. Field evaluation on larger, real-world datasets capturing acceptance, completion, and timeliness outcomes.
2. Sensitivity analysis and factor ablation studies on the six weights (`0.30 / 0.25 / 0.15 / 0.15 / 0.10 / 0.05`) and calibration of feasibility/prior thresholds.
3. Optional experimental variants (kept separate from the baseline): adaptive per-request weights, reference-interval capacity normalization, and proficiency-weighted skills.
4. Production operations: external SMTP/email webhook integration, admin diagnostics, pagination, token/run retention cleanup, and cross-browser/WCAG accessibility auditing.

---

## 17. Final Conclusion

HomeCollab's implemented codebase delivers a complete, tested software realization of the research paper's partner-selection pipeline while remaining transparent about where engineering choices and extensions begin:

- **Faithfully Implemented from the Paper:** Excess workload formula (Eq. 1), mandatory feasibility-before-ranking separation (Eqs. 2–3), normalized skill/location/availability scores (Eqs. 4, 6, 7), exact six-factor weights (`30% / 25% / 15% / 15% / 10% / 5%`, Table 2), linear weighted score & additive explanations (Eqs. 9, 11), `No Suitable Collaborator Available` safety behavior, three baseline comparisons (Section 6.2), behavioral scenario checks S1–S7, Top-1/Top-3 metrics (Eqs. 12–13), and live operational analytics (Eqs. 14–16).
- **Extended Beyond the Paper:** Headroom-aware piecewise `capacityScore` solving Eq. 5's tie-saturation under whole-excess filtering; deterministic `compareScored` tie-breaking; Bayesian reliability smoothing & log-saturating experience; deterministic multi-partner order splitting (`planOrderSplit`) with transactional capacity reservations and rejection reassignment; full-stack authentication (email verification, password reset with session invalidation), persisted user-scoped notifications, `in_progress` tracking, synthetic sandbox isolation, and a curated 20-scenario benchmark CLI.
- **Verified in Software Testing:** Typecheck passes across all 4 workspaces; Vite production build succeeds; `64/64` matching-engine tests pass; `89/89` in-memory server tests pass (`101/101` passed when PostgreSQL integration ran against `TEST_DATABASE_URL` in the verified PostgreSQL run); `5/5` Chromium E2E tests pass against a fresh server; `20` curated synthetic scenarios score `100.0%` Top-1 / `100.0%` Top-3 (`proposed`); and production npm audit reports `0` vulnerabilities.
- **Not Yet Validated:** Real-world entrepreneur adoption, statistical performance over empirical multi-entrepreneur field data, travel-route distances, and reproduction of the paper's historical `82%` Top-1 / `90%` Top-3 prototype dataset remain outside what synthetic and software tests establish.
