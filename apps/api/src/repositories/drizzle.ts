import { and, asc, eq, gt, ilike, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../db.js';
import {
  bears,
  comments,
  idempotencyKeys,
  jobs,
  sessions,
  users,
} from '../db/schema.js';
import type { Comment } from '../models/comments.js';
import type { User } from '../models/users.js';
import {
  type BearRepository,
  type CommentRepository,
  type HealthCheck,
  type JobRepository,
  type ReportState,
  type SessionRepository,
  type UserRepository,
  toCommentPage,
} from './types.js';

export const BEARS_CHANGED_CHANNEL = 'bears_changed';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type Executor = Database | Transaction;

const bearColumns = {
  id: bears.id,
  name: bears.name,
  binomial: bears.binomial,
  imageUrl: bears.imageUrl,
  range: bears.range,
};

export const createDrizzleBearRepository = (db: Database): BearRepository => ({
  list: async ({ q } = {}) =>
    await db
      .select(bearColumns)
      .from(bears)
      .where(q === undefined ? undefined : ilike(bears.name, `%${q}%`))
      .orderBy(asc(bears.name)),

  findById: async (id) => {
    const [bear] = await db
      .select(bearColumns)
      .from(bears)
      .where(eq(bears.id, id))
      .limit(1);
    return bear;
  },

  upsertMany: async (rows) => {
    if (rows.length === 0) return;
    const fetchedAt = new Date();
    await db
      .insert(bears)
      .values(rows.map((bear) => ({ ...bear, fetchedAt })))
      .onConflictDoUpdate({
        target: bears.id,
        set: {
          name: sql`excluded.name`,
          binomial: sql`excluded.binomial`,
          imageUrl: sql`excluded.image_url`,
          range: sql`excluded.range`,
          fetchedAt: sql`excluded.fetched_at`,
        },
      });
    // tells every running API process (LISTEN in server.ts) to clear its bear cache
    await db.execute(sql`NOTIFY ${sql.raw(BEARS_CHANGED_CHANNEL)}`);
  },
});

// createdAt needs to be converted to ISO string
const toComment = (row: typeof comments.$inferSelect): Comment => ({
  id: row.id,
  bearId: row.bearId,
  author: row.author,
  authorId: row.authorId,
  text: row.text,
  createdAt: row.createdAt.toISOString(),
});

const isUuid = (id: string): boolean => z.uuid().safeParse(id).success;

const reportColumns = {
  id: comments.id,
  reportCount: comments.reportCount,
  hiddenAt: comments.hiddenAt,
};

export const createDrizzleCommentRepository = (
  db: Executor
): CommentRepository => ({
  listByBear: async (bearId, { limit, after }) => {
    const rows = await db
      .select()
      .from(comments)
      .where(
        and(
          eq(comments.bearId, bearId),
          isNull(comments.hiddenAt),
          after === undefined
            ? undefined
            : sql`(${comments.createdAt}, ${comments.id}) > (${after.createdAt}::timestamptz, ${after.id}::uuid)`
        )
      )
      .orderBy(asc(comments.createdAt), asc(comments.id))
      .limit(limit + 1);
    return toCommentPage(rows.map(toComment), limit);
  },

  create: async (input) => {
    const [row] = await db.insert(comments).values(input).returning();
    return toComment(row);
  },

  createIdempotent: async ({ userId, key, fingerprint, input }) =>
    await db.transaction(async (tx) => {
      const sameKey = and(
        eq(idempotencyKeys.userId, userId),
        eq(idempotencyKeys.key, key)
      );
      const [inserted] = await tx
        .insert(idempotencyKeys)
        .values({ userId, key, fingerprint })
        .onConflictDoNothing()
        .returning({ key: idempotencyKeys.key });
      if (inserted === undefined) {
        const [stored] = await tx.select().from(idempotencyKeys).where(sameKey);
        if (stored.fingerprint !== fingerprint) return { kind: 'mismatch' };
        return { kind: 'replay', comment: stored.response as Comment };
      }
      const [row] = await tx.insert(comments).values(input).returning();
      const comment = toComment(row);
      await tx
        .update(idempotencyKeys)
        .set({ response: comment })
        .where(sameKey);
      return { kind: 'created', comment };
    }),

  findById: async (id) => {
    if (!isUuid(id)) return undefined;
    const [row] = await db
      .select()
      .from(comments)
      .where(eq(comments.id, id))
      .limit(1);
    return row === undefined ? undefined : toComment(row);
  },

  delete: async (id) => {
    if (!isUuid(id)) return false;
    const deleted = await db
      .delete(comments)
      .where(eq(comments.id, id))
      .returning({ id: comments.id });
    return deleted.length > 0;
  },

  findReportState: async (id): Promise<ReportState | undefined> => {
    if (!isUuid(id)) return undefined;
    const [row] = await db
      .select(reportColumns)
      .from(comments)
      .where(eq(comments.id, id));
    return row;
  },

  findReportStateForUpdate: async (id): Promise<ReportState | undefined> => {
    if (!isUuid(id)) return undefined;
    const [row] = await db
      .select(reportColumns)
      .from(comments)
      .where(eq(comments.id, id))
      .for('update');
    return row;
  },

  saveReportState: async ({ id, reportCount, hiddenAt }) => {
    await db
      .update(comments)
      .set({ reportCount, hiddenAt })
      .where(eq(comments.id, id));
  },

  transaction: async (fn) =>
    await db.transaction(
      async (tx) => await fn(createDrizzleCommentRepository(tx))
    ),
});

// PostgreSQL unique_violation; drizzle wraps the pg error in `cause`
const isUniqueViolation = (e: unknown): boolean => {
  const code = (err: unknown): unknown =>
    typeof err === 'object' && err !== null && 'code' in err
      ? err.code
      : undefined;
  const cause = e instanceof Error ? e.cause : undefined;
  return code(e) === '23505' || code(cause) === '23505';
};

const toUser = (row: typeof users.$inferSelect): User => ({
  id: row.id,
  email: row.email,
  role: row.role,
  createdAt: row.createdAt.toISOString(),
});

export const createDrizzleUserRepository = (db: Database): UserRepository => ({
  create: async (input) => {
    try {
      const [row] = await db.insert(users).values(input).returning();
      return toUser(row);
    } catch (e) {
      if (isUniqueViolation(e)) return undefined;
      throw e;
    }
  },

  findCredentialsByEmail: async (email) => {
    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    return row === undefined
      ? undefined
      : { user: toUser(row), passwordHash: row.passwordHash };
  },
});

export const createDrizzleSessionRepository = (
  db: Database
): SessionRepository => ({
  create: async (input) => {
    await db.insert(sessions).values(input);
  },

  findUser: async (sessionId) => {
    const [row] = await db
      .select({ user: users })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(
        and(eq(sessions.id, sessionId), gt(sessions.expiresAt, sql`now()`))
      )
      .limit(1);
    return row === undefined ? undefined : toUser(row.user);
  },

  delete: async (sessionId) => {
    await db.delete(sessions).where(eq(sessions.id, sessionId));
  },
});

export const createDrizzleHealthCheck = (db: Database): HealthCheck => ({
  ping: async () => {
    await db.execute(sql`SELECT 1`);
  },
});

export const createDrizzleJobRepository = (db: Database): JobRepository => ({
  enqueue: async (type, payload) => {
    await db.insert(jobs).values({ type, payload });
  },
});
