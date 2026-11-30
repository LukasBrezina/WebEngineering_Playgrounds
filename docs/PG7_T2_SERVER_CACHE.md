# Playground 7 – Task 2: Server-side cache

* **Cache:** `apps/api/src/cache/cache.ts` (cache-aside with `lru-cache`). Bear list (key = `q`) and bear by id: TTL 60 s, max. 500 keys. Wikipedia fetch for `POST /api/bears/refresh` (moderator only): TTL 10 min.
* **Request coalescing:** `lru-cache` `fetch()` shares one running load per key, so 50 concurrent cold requests cause one DB query.
* **Invalidation (event-based, TTL as safety net):**
  * `POST /api/bears/refresh` writes the bears via `upsertMany`, which clears the bear cache directly.
  * The seed runs in its own process. `upsertMany` sends `NOTIFY bears_changed`; the API keeps one connection with `LISTEN bears_changed` (`server.ts`) and clears its cache when the notification arrives. No extra infrastructure, PostgreSQL is already there.
  * Proof: `npm run db:seed -w apps/api` while the API runs → log `bears changed, clearing bear cache`, the next `GET /api/bears` is a miss in `/metrics`.
* **Metrics:** `GET /metrics` (API directly, port 3000) shows hits and misses per cache; misses = upstream calls.

Proof for 50 parallel cold requests (also covered by the test `bear cache` in `app.test.ts`):

```bash
for i in $(seq 50); do curl -s -o /dev/null "localhost:3000/api/bears?q=bear" & done; wait; curl -s localhost:3000/metrics
# {"bearList":{"hits":49,"misses":1}, ...}
```

Measurement: `npx autocannon -c 50 -d 10 http://localhost:3000/api/bears` (50 connections, 10 s, API via `npm run dev`, PostgreSQL in Docker, same machine). First run discarded as warm-up, two runs each:

| | Req/s (avg) | p99 latency |
|---|---|---|
| Without cache | 7,732 / 8,225 | 20 ms / 17 ms |
| With cache | 24,807 / 23,635 | 4 ms / 6 ms |

The cache roughly triples the throughput; p99 drops from about 18 ms to about 5 ms because the DB query is skipped.
