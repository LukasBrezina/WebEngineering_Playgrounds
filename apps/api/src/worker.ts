import { sql } from 'drizzle-orm';
import { db, pool } from './db.js';
import { handlers } from './jobs/handlers.js';

const MAX_ATTEMPTS = 3;
const POLL_MS = 1000;
const VISIBILITY_TIMEOUT = '30 seconds';

interface Job extends Record<string, unknown> {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  attempts: number;
}

// with SKIP LOCKED two workers never get the same job
const claimJob = async (): Promise<Job | undefined> => {
  const result = await db.execute<Job>(sql`
    UPDATE jobs SET status = 'running', locked_at = now()
    WHERE id = (
      SELECT id FROM jobs
      WHERE (status = 'pending' AND run_at <= now())
         OR (status = 'running' AND locked_at < now() - ${VISIBILITY_TIMEOUT}::interval)
      ORDER BY run_at
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, type, payload, attempts`);
  return result.rows[0];
};

const runJob = async (job: Job): Promise<void> => {
  try {
    const handler = handlers[job.type];
    if (handler === undefined) throw new Error(`Unknown job type ${job.type}`);
    await handler(db, job.payload);
    await db.execute(
      sql`UPDATE jobs SET status = 'done', locked_at = NULL WHERE id = ${job.id}`
    );
    console.log(`job ${job.id} (${job.type}) done`);
  } catch (err) {
    const attempts = job.attempts + 1;
    const message = err instanceof Error ? err.message : String(err);
    if (attempts >= MAX_ATTEMPTS) {
      await db.execute(sql`
        UPDATE jobs SET status = 'dead', attempts = ${attempts}, locked_at = NULL, last_error = ${message}
        WHERE id = ${job.id}`);
      console.log(`job ${job.id} (${job.type}) dead: ${message}`);
    } else {
      // exponential backoff
      const delaySeconds = 2 ** attempts;
      await db.execute(sql`
        UPDATE jobs SET status = 'pending', attempts = ${attempts}, locked_at = NULL, last_error = ${message},
          run_at = now() + make_interval(secs => ${delaySeconds})
        WHERE id = ${job.id}`);
      console.log(
        `job ${job.id} (${job.type}) failed (attempt ${attempts}), retry in ${delaySeconds} s: ${message}`
      );
    }
  }
};

const state = { running: true };

// before exiting, stop job
const stop = (): void => {
  state.running = false;
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

console.log('worker started');
while (state.running) {
  const job = await claimJob();
  if (job === undefined) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    continue;
  }
  console.log(`job ${job.id} (${job.type}) started`);
  await runJob(job);
}
await pool.end();
console.log('worker stopped');
