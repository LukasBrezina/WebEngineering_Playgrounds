import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { config } from '../config.js';
import { db, pool } from '../db.js';
import { comments } from '../db/schema.js';

const API = process.env.API_URL ?? 'http://localhost:3000';
const BEAR_ID = 'u-arctos';
const CONCURRENT = 20;

try {
  const login = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: config.MODERATOR_EMAIL,
      password: config.MODERATOR_PASSWORD,
    }),
  });
  if (!login.ok) throw new Error(`login failed: ${login.status}`);
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];

  const key = randomUUID();
  const text = `idempotency test ${key}`;
  const post = async (
    body: object
  ): Promise<{ status: number; body: string }> => {
    const res = await fetch(`${API}/api/bears/${BEAR_ID}/comments`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': key,
        cookie,
      },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.text() };
  };

  const responses = await Promise.all(
    Array.from(
      { length: CONCURRENT },
      async () => await post({ author: 'Idempotency', text })
    )
  );
  const rows = await db
    .select({ id: comments.id })
    .from(comments)
    .where(eq(comments.text, text));

  console.log(`key: ${key}`);
  console.log(`statuses: ${responses.map((r) => r.status).join(', ')}`);
  console.log(
    `identical responses: ${new Set(responses.map((r) => r.body)).size === 1}`
  );
  console.log(`comments in the database: ${rows.length}`);

  const different = await post({ author: 'Idempotency', text: 'other text' });
  console.log(`same key, different body: ${different.status}`);
} finally {
  await pool.end();
}
