# Playground 7 – Task 4: Testing the job queue

How to check the three "Done" criteria locally. All commands run in the repository root.

## Setup

Database (migration `0006_jobs` creates the `jobs` table):

```bash
docker compose up -d db
npm run db:migrate
```

Three terminals:

```bash
# terminal 1: API + web app
npm run dev
```

```bash
# terminal 2: worker
npm run worker
```

```bash
# terminal 3: show the jobs table
docker compose exec db psql -U web -d web -c "SELECT type, status, attempts, last_error FROM jobs ORDER BY created_at"
```

Login in the web app (`http://localhost:5173`) with a registered user or the moderator from `.env`, e.g.:

| | Value (placeholder from `.env.example`) |
|---|---|
| Email | `moderator@bears.test` |
| Password | `change-me-to-a-long-password` |

## 1. A new comment enqueues a job that completes asynchronously

1. Open a bear, write a normal comment (`nice bear`) and one with a word from the block list (`this is spam`; list: `spam`, `idiot`, `stupid`).
2. Worker log: `job … (moderate-comment) started` → `… done` for each comment.
3. Terminal 3: both jobs `done`.
4. Reload the page: the spam comment is gone (`hidden_at` is set).

## 2. Kill the worker in the middle of a job, restart it, the job completes

1. Stop the worker (Ctrl+C) and start it with a slow job (20 s, demo only):

   ```bash
   WORKER_JOB_DELAY_MS=20000 npm run worker
   ```

2. Write a comment with a blocked word (`you idiot`). Worker log: `started`, no `done` yet.
3. Within the 20 s kill the worker hard (Ctrl+C would finish the job first):

   ```bash
   pkill -9 -f "src/worker.ts"
   ```

4. Terminal 3: the job is stuck in `running`.
5. Start the worker normally:

   ```bash
   npm run worker
   ```

6. After at most 30 s (visibility timeout) the worker takes the job again: `started` → `done`. The comment is hidden.

## 3. A job that always fails ends in `dead` after three attempts

With the worker running:

```bash
npm run jobs:enqueue -w apps/api -- always-fail
```

Worker log:

```
job … (always-fail) failed (attempt 1), retry in 2 s: this job always fails
job … (always-fail) failed (attempt 2), retry in 4 s: this job always fails
job … (always-fail) dead: this job always fails
```

Terminal 3: `status = dead`, `attempts = 3`, `last_error = this job always fails`.

## With Docker

```bash
docker compose up --build
```

```bash
docker compose logs -f worker
```

Kill hard: `docker compose kill worker`, restart: `docker compose start worker`. The container has no `WORKER_JOB_DELAY_MS`, so test 2 is easier with the local setup above.
