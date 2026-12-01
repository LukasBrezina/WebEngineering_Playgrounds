import { and, eq, isNull } from 'drizzle-orm';
import type { Database } from '../db.js';
import { comments } from '../db/schema.js';

export type JobHandler = (
  db: Database,
  payload: Record<string, unknown>
) => Promise<void>;

export const BLOCK_LIST = ['web', 'testBlock'];

const containsBlockedWord = (text: string): boolean =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .some((word) =>
      BLOCK_LIST.some((blocked) => blocked.toLowerCase() === word)
    );

// demo: slow job, to be able to kill the worker in the middle of it
const JOB_DELAY_MS = Number(process.env.WORKER_JOB_DELAY_MS ?? 0);

export const handlers: Record<string, JobHandler> = {
  'moderate-comment': async (db, payload) => {
    const commentId = String(payload.commentId);
    if (JOB_DELAY_MS > 0)
      await new Promise((resolve) => setTimeout(resolve, JOB_DELAY_MS));
    const [comment] = await db
      .select({ text: comments.text })
      .from(comments)
      .where(eq(comments.id, commentId));
    if (comment === undefined) return;
    if (!containsBlockedWord(comment.text)) return;
    await db
      .update(comments)
      .set({ hiddenAt: new Date() })
      .where(and(eq(comments.id, commentId), isNull(comments.hiddenAt)));
  },

  // demo: ends in 'dead' after three attempts
  'always-fail': async () => {
    throw new Error('this job always fails');
  },
};
