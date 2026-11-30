import argon2 from 'argon2';
import { fetchBearsFromWikipedia } from '../source/bears.js';
import { config } from '../config.js';
import { db, pool } from '../db.js';
import { ROLE_MODERATOR } from '../models/users.js';
import { createDrizzleBearRepository } from '../repositories/drizzle.js';
import { users } from './schema.js';

// one moderator; the password only comes from the environment (no secrets in git)
const seedModerator = async (): Promise<void> => {
  const email = config.MODERATOR_EMAIL;
  const password = config.MODERATOR_PASSWORD;
  if (password === undefined || password === '') {
    console.warn('MODERATOR_PASSWORD not set – skipping the moderator seed');
    return;
  }
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  await db
    .insert(users)
    .values({ email, passwordHash, role: ROLE_MODERATOR })
    .onConflictDoNothing();
  console.log(`seeded moderator ${email}`);
};

try {
  await seedModerator();

  // fetch bears as in Playground 4 and upsert into database
  // upsertMany sends NOTIFY bears_changed -> a running API clears its bear cache
  const rows = await fetchBearsFromWikipedia();
  await createDrizzleBearRepository(db).upsertMany(rows);
  console.log(`upserted ${rows.length} bears`);
} finally {
  await pool.end();
}
