import { randomUUID } from 'node:crypto';
import type { Bear } from '../../models/bear.js';
import type { Comment } from '../../models/comments.js';
import { ROLE_USER, type User } from '../../models/users.js';
import {
  type BearRepository,
  type CommentKey,
  type CommentRepository,
  type HealthCheck,
  type JobRepository,
  type NewSession,
  type ReportState,
  type SessionRepository,
  type UserRepository,
  toCommentPage,
} from '../types.js';

// In-memory implementations (Map, Playground 4) – used by tests
export const createMemoryBearRepository = (
  initial: Bear[] = []
): BearRepository => {
  const bears = [...initial].sort((a, b) => a.name.localeCompare(b.name));
  return {
    list: async ({ q } = {}) => {
      const term = q?.toLowerCase();
      return bears.filter(
        (b) => term === undefined || b.name.toLowerCase().includes(term)
      );
    },
    findById: async (id) => bears.find((b) => b.id === id),
    upsertMany: async (rows) => {
      for (const bear of rows) {
        const index = bears.findIndex((b) => b.id === bear.id);
        if (index === -1) bears.push(bear);
        else bears[index] = bear;
      }
      bears.sort((a, b) => a.name.localeCompare(b.name));
    },
  };
};

const compareKey = (a: CommentKey, b: CommentKey): number =>
  a.createdAt === b.createdAt
    ? a.id.localeCompare(b.id)
    : a.createdAt.localeCompare(b.createdAt);

export const createMemoryCommentRepository = (): CommentRepository => {
  const comments = new Map<string, Comment>();
  const reports = new Map<string, ReportState>();
  const idempotency = new Map<
    string,
    { fingerprint: string; comment: Comment }
  >();

  const findReportState = async (
    id: string
  ): Promise<ReportState | undefined> => {
    if (!comments.has(id)) return undefined;
    return reports.get(id) ?? { id, reportCount: 0, hiddenAt: null };
  };

  const repository: CommentRepository = {
    listByBear: async (bearId, { limit, after }) => {
      const rows = [...comments.values()]
        .filter((c) => c.bearId === bearId)
        .filter((c) => (reports.get(c.id)?.hiddenAt ?? null) === null)
        .filter((c) => after === undefined || compareKey(c, after) > 0)
        .sort(compareKey)
        .slice(0, limit + 1);
      return toCommentPage(rows, limit);
    },

    create: async (input) => {
      const comment: Comment = {
        id: randomUUID(),
        ...input,
        createdAt: new Date().toISOString(),
      };
      comments.set(comment.id, comment);
      return comment;
    },

    createIdempotent: async ({ userId, key, fingerprint, input }) => {
      const stored = idempotency.get(`${userId}:${key}`);
      if (stored !== undefined)
        return stored.fingerprint === fingerprint
          ? { kind: 'replay', comment: stored.comment }
          : { kind: 'mismatch' };
      const comment = await repository.create(input);
      idempotency.set(`${userId}:${key}`, { fingerprint, comment });
      return { kind: 'created', comment };
    },

    findById: async (id) => comments.get(id),

    delete: async (id) => {
      reports.delete(id);
      return comments.delete(id);
    },

    findReportState,
    findReportStateForUpdate: findReportState,

    saveReportState: async (state) => {
      reports.set(state.id, state);
    },

    transaction: async (fn) => await fn(repository),
  };
  return repository;
};

export const createMemoryAuthRepositories = (): {
  users: UserRepository;
  sessions: SessionRepository;
} => {
  const users = new Map<string, { user: User; passwordHash: string }>(); // key: email
  const sessions = new Map<string, NewSession>();

  return {
    users: {
      create: async ({ email, passwordHash }) => {
        if (users.has(email)) return undefined;
        const user: User = {
          id: randomUUID(),
          email,
          role: ROLE_USER,
          createdAt: new Date().toISOString(),
        };
        users.set(email, { user, passwordHash });
        return user;
      },
      findCredentialsByEmail: async (email) => users.get(email),
    },
    sessions: {
      create: async (input) => {
        sessions.set(input.id, input);
      },
      findUser: async (sessionId) => {
        const session = sessions.get(sessionId);
        if (session === undefined || session.expiresAt <= new Date())
          return undefined;
        return [...users.values()].find((u) => u.user.id === session.userId)
          ?.user;
      },
      delete: async (sessionId) => {
        sessions.delete(sessionId);
      },
    },
  };
};

export const createMemoryHealthCheck = (): HealthCheck => ({
  ping: async () => {},
});

export const createMemoryJobRepository = (): JobRepository & {
  enqueued: Array<{ type: string; payload: Record<string, unknown> }>;
} => {
  const enqueued: Array<{ type: string; payload: Record<string, unknown> }> =
    [];
  return {
    enqueued,
    enqueue: async (type, payload) => {
      enqueued.push({ type, payload });
    },
  };
};
