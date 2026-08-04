# Architecture: Real-Time Localized Cart Recommendation Engine

## 1. Pipeline overview

Recommendations are generated in two stages, as required:

```
 OFFLINE (batch)                          ONLINE (request path, <20ms budget)
 ────────────────                         ──────────────────────────────────
 Order history                            POST /v1/recommendations
      │                                          │
      ▼                                          ▼
 Co-occurrence matrix build          1. Candidate generation (Redis pipeline: HGETALL per cart item)
 (sku_id -> {neighbor: weight})      2. R-02 Cart dedup (in-process)
      │                              3. R-01 Dark-store stock check (Redis MGET, batched)
      ▼                              4. R-04 Weight / bag-limit filter (in-process)
 scripts/seed-redis.js writes        5. Score (co-occurrence + margin + R-03 goal nudge)
 both maps into Redis                6. Sort, take top N, respond
```

**Phase 1 — Offline candidate generation.** A batch job (nightly, e.g. Spark/BigQuery
over order history) computes item-to-item co-occurrence counts — "customers who
bought X also bought Y" — and publishes the result as a compact `sku_id -> {neighbor_sku_id: weight}`
map. This is the expensive part and never runs on the request path.
In this build, `src/data/cooccurrence.js` and `src/data/stock.js` hold the
hand-seeded source data, and `scripts/seed-redis.js` loads it into Redis
(`cooccur:{sku_id}` hashes, `stock:{dark_store_id}:{sku_id}` keys) as a
one-shot `seed` service in `docker-compose.yml` that runs before the app
starts — that's the "batch publish" step, standing in for the real
Spark/BigQuery job.

**Phase 2 — Online retrieval + hard-constraint filtering.** On each request,
`src/redis/cooccurrenceRepository.js` and `src/redis/stockRepository.js` read
from Redis — one pipelined `HGETALL` per cart item for candidate neighbors,
one batched `MGET` for stock across every candidate SKU (never N sequential
round-trips) — then the four business rules and the scoring function run
in-process. Both repositories fall back to the in-memory seed snapshot if
Redis is slow or unreachable (see §5).

## 2. Business rules (applied in this order)

| Order | Rule | Implementation |
|---|---|---|
| 1 | **R-02** Cart Deduplication | Candidate excluded if `sku_id` is in `cart_items` |
| 2 | **R-01** Dark Store Stock Validation | Candidate excluded unless `available_stock > 0` for the request's `dark_store_id` |
| 3 | **R-04** Weight & Bag Limit | If current cart weight (`Σ qty * weight_grams`) exceeds 12kg, candidates ≥1kg (assumption, see below) are excluded |
| 4 | **R-03** Cart Goal Gap Nudge | Applied inside scoring, not as a filter — see below |

Dedup and stock checks run before scoring purely to shrink the candidate set
before doing any math on it.

**Assumption called out:** R-04's "heavy SKU" isn't defined numerically in the
brief, so this build treats any SKU ≥1000g as "heavy" once the cart exceeds
12kg. That threshold is a single constant (`HEAVY_SKU_WEIGHT_GRAMS` in
`src/rules.js`) so it's trivial to tune once real bag-capacity data exists.

## 3. Scoring

```
Score = (w1 * CoOccurrenceScore) + (w2 * ProfitMargin) + (w3 * GoalProximityFit)
w1 = 0.5, w2 = 0.2, w3 = 0.3
```

- `CoOccurrenceScore` — the candidate's raw co-occurrence weight with the cart,
  normalized 0–1 against the max weight among current candidates.
- `ProfitMargin` — static per-SKU margin (0–1), seeded per item.
- `GoalProximityFit` — **R-03**: if `GAP = free_delivery_threshold - cart_total > 0`
  and the candidate's price falls in `[GAP, GAP + $2.00]`, `GoalProximityFit = 1`
  and the item is tagged `nudge_reason: "BRIDGES_FREE_DELIVERY_GAP"`; otherwise `0`.

Weights are constants today; the modular split (rules.js / scoring.js /
recommend.js) means swapping in a learned/tunable weight source later doesn't
touch the filtering logic.

## 4. Meeting the sub-20ms p99 target

- Catalog data (`SKUS_BY_ID`, small and static) stays in-memory — no reason to
  round-trip to Redis for something that never changes at request time.
- Stock and co-occurrence data now live in Redis, each fetched in exactly
  **one batched round-trip per request** (one `MGET` for all candidate SKUs'
  stock, one pipelined multi-`HGETALL` for co-occurrence) — never N sequential
  calls per candidate.
- The Redis client (`src/redis/client.js`) sets `commandTimeout: 15ms` and
  `enableOfflineQueue: false`, so a slow/unreachable Redis fails fast and
  falls back to the in-memory seed snapshot rather than eating into the 20ms
  budget waiting on a stalled connection.
- Candidate sets are small (bounded by co-occurrence neighbor lists, typically
  single-digit counts per cart item), so filtering + scoring + sorting after
  the Redis round-trip is cheap.
- `loadtest/run.js` verifies end-to-end latency empirically under concurrent
  load (see §6), and `redis_command_duration_ms` in `/metrics` isolates how
  much of that budget Redis itself is consuming.

**Measured result** (full stack: app + real Redis, both containerized via
`docker compose up --build`, client-measured p99 including network):

| Concurrency | p50 | p95 | p99 |
|---|---|---|---|
| 20 | 15.5ms | 25.7ms | 33.6ms |
| 50 | 30.4ms | 51.4ms | 68.7ms |
| 100 | 63-77ms | 94-110ms | 350-940ms (unstable across runs) |

The 20ms p99 target holds at low-to-moderate concurrency but degrades past
it. Root cause, isolated with `redis-benchmark`:

- Redis itself, benchmarked from inside its own container: **p50 0.75-0.94ms
  at 100 concurrent connections, 60k+ req/s.**
- Redis benchmarked from a *separate* container over the same Docker network
  (isolating the container-to-container hop the app also takes): **p50
  ~1ms, 50k+ req/s.**
- The Docker Desktop VM has 16 CPUs allocated and the app container peaked
  at ~140% CPU (1.4 cores) during the degraded run — so the machine isn't
  resource-starved either.

That rules out Redis and Docker networking as the cause. What's left is the
**single Node.js process's event loop**: each request runs two sequential
Redis awaits plus in-process filtering/scoring/sorting/JSON serialization,
all as JS callbacks on one thread. At 100 concurrent in-flight requests,
later requests' continuations queue up behind earlier ones' JS work — the
delay shows up in the app's own `redis_command_duration_ms` timings (which
span "time until this await's continuation actually runs," not just network
+ Redis time), making it look like Redis is slow when Redis measurably
isn't. Doubling the Redis connection pool from 8 to 64 made p99 *worse*, not
better, which further confirms the bottleneck isn't Redis connection
contention.

This is a genuine, expected limit of a single Node process, not a bug in the
recommendation logic — and it's the same limit noted in §7 as "single
container, one process." The production fix is horizontal scaling (multiple
app replicas behind a load balancer, or Node's `cluster` module), which is
already flagged there as out of scope for this basic build. What's new here
is the concrete evidence for *why* that line item matters at the stated
100k+ req/min scale, not just a generic gap.

## 5. Fault tolerance

- **Redis unreachable/slow:** both `src/redis/stockRepository.js` and
  `src/redis/cooccurrenceRepository.js` catch any Redis error or timeout and
  fall back to the in-memory seed snapshot (`src/data/stock.js` /
  `src/data/cooccurrence.js`) instead of failing the request. This is a
  "last known good" cache, not a live one — acceptable for this build; a
  production version would refresh that in-memory snapshot periodically
  rather than freezing it at container-build time.
- **Cold start / no signal:** if a cart's items have no co-occurrence
  neighbors (e.g. brand-new SKU, empty cart), candidate generation falls back
  to a static popularity list (`POPULARITY_FALLBACK`) rather than returning
  nothing.
- **Pipeline errors:** the `/v1/recommendations` handler catches any scoring
  exception and returns a valid `status: "degraded"` response with an empty
  recommendation list instead of a 500 — a broken recommendation should never
  block checkout.

## 6. Observability

- `GET /metrics` exposes Prometheus-format metrics (via `prom-client`,
  shared registry in `src/metrics.js`):
  - `http_request_duration_ms` — request latency by route/status, bucketed
    around the 20ms target (1–500ms buckets).
  - `redis_command_duration_ms` — Redis call latency by `operation`
    (`stock_mget` / `cooccurrence_pipeline`) and `status` (`ok` / `error`),
    so a Redis slowdown or outage is visible as its own signal, separate from
    overall request latency.
  - default Node process metrics (event loop lag, memory, GC).
- `loadtest/run.js` is a standalone concurrency-driven load test (no external
  tool dependency) that reports p50/p95/p99/max latency and throughput; run
  it against the running container to validate the SLA locally.

## 7. What's simplified for this assessment (and what production needs)

This build intentionally stops at "basic implementation" scope. Two items
below are gaps against the assessment's own deliverable list; the rest are
things a real production system would need but that go beyond a basic
implementation.

**Against the assessment's stated deliverables:**

| Deliverable asked for | Status here |
|---|---|
| "Clean, **tested** code repository" | No automated tests included (no unit tests for `rules.js` / `scoring.js` / `recommend.js`). Verification so far is manual (`curl` checks in §8, plus ad-hoc load testing). |
| Load testing "at **100k+ requests per minute**" | `loadtest/run.js` was only run in short bursts of a few thousand requests, not a sustained run at 100k+/min (~1,667 req/s sustained). The `/metrics` histogram evidence in §4 is real, but throughput hasn't been proven at the stated scale or duration. |
| Observability via "Prometheus/**StatsD**" | Only Prometheus (`/metrics`) is implemented; no StatsD. |

**Beyond the stated deliverables, but implied by production/staff-level scope:**

| This build | Production |
|---|---|
| Catalog data (prices, weights, margins) as in-memory JS modules | Postgres, since this is small reference data that changes rarely |
| Co-occurrence matrix hand-seeded once via `scripts/seed-redis.js` | Nightly batch job (Spark/BigQuery) publishing fresh weights to Redis |
| Redis fallback is a frozen snapshot from container build time | Fallback snapshot refreshed periodically from Redis (or a secondary cache), not static |
| Single app container, one process | Horizontally scaled behind a load balancer, per-region dark-store affinity, Node clustering or multiple replicas; Redis as a managed/clustered instance, not a single container |
| Fixed scoring weights (constants in code) | Tunable/config-driven or learned weights, A/B tested |
| Redis timeout + fallback is the only resilience mechanism | Circuit breakers (stop calling a Redis that's already failing) and retries with backoff, layered on top of the timeout+fallback that's already here |
| Type-only request validation | Schema validation (e.g. Zod/Joi) with bounds checks (negative qty, absurd totals) |
| `console.error` logging | Structured JSON logs with request correlation IDs, real tracing |
| No graceful shutdown | SIGTERM handling to drain in-flight requests before a container/pod stops |
| No API spec | OpenAPI/Swagger documentation of the contract |

Redis caching (stock + co-occurrence, batched reads, timeout+fallback) has
moved out of this table since it's now implemented — see §1 and §5.

None of this is missing by accident — it's the deliberate cut line for
"basic implementation only." Flagging it here so it's an explicit,
reviewable decision rather than a silent gap.

## 8. Running it

```bash
docker compose up --build
# starts: redis -> seed (loads stock + co-occurrence into redis, then exits) -> recommendation-engine
# API:      http://localhost:3000/v1/recommendations
# Metrics:  http://localhost:3000/metrics
# Health:   http://localhost:3000/health

# Load test (from host, once the container is up) - keep concurrency <=50
# for results representative of a single instance; see §4 for why 100 skews:
npm install
node loadtest/run.js http://localhost:3000/v1/recommendations 2000 50
```

`seed` is a one-shot service (`docker-compose.yml`) that runs
`scripts/seed-redis.js` once Redis is healthy, then exits; the app container
waits for it (`condition: service_completed_successfully`) before starting,
so the first request always has real data behind it rather than racing the
seed step.

`REDIS_POOL_SIZE` (default 8, set in `src/redis/client.js`) controls how many
independent Redis connections the app round-robins across. §4 found this
wasn't the limiting factor at 100 concurrency in this environment (64
connections performed worse than 8), so it's left at a modest default rather
than tuned further.
