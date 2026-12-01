import { db, pool } from '../db.js';
import { createDrizzleJobRepository } from '../repositories/drizzle.js';

const [type = 'always-fail', payload = '{}'] = process.argv.slice(2);
try {
  await createDrizzleJobRepository(db).enqueue(
    type,
    JSON.parse(payload) as Record<string, unknown>
  );
  console.log(`enqueued ${type} ${payload}`);
} finally {
  await pool.end();
}
