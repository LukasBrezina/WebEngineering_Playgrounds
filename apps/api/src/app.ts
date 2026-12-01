import Fastify, {
  type FastifyBaseLogger,
  type FastifyError,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
  type RawReplyDefaultExpression,
  type RawRequestDefaultExpression,
  type RawServerDefault,
} from 'fastify';
import { readFileSync } from 'node:fs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { STATUS_CODES } from 'node:http';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { z } from 'zod';
import { createCache } from './cache/cache.js';
import {
  commentCreated,
  commentDeleted,
  createCommentEventBus,
  startEventId,
  toSse,
} from './events/comments.js';
import { type Bear, BearSchema, BearsQuerySchema } from './models/bear.js';
import {
  type Comment,
  COMMENTS_LIMIT_MAX,
  CommentPageSchema,
  CommentSchema,
  CommentsQuerySchema,
  CreateCommentSchema,
  ReportResultSchema,
} from './models/comments.js';
import argon2 from 'argon2';
import { decodeCursor, encodeCursor } from './models/cursor.js';
import { type Problem, ProblemSchema } from './models/problem.js';
import {
  LoginSchema,
  RegisterSchema,
  ROLE_MODERATOR,
  type User,
  UserSchema,
} from './models/users.js';
import { assertCanDeleteComment } from './policies/comments.js';
import {
  ConflictError,
  ForbiddenError,
  HttpError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
  UnprocessableEntityError,
  UpstreamError,
} from './errors/errors.js';
import type { Repositories } from './repositories/types.js';
import { createCommentService } from './services/comments.js';

// app.repos is available in every handler
declare module 'fastify' {
  interface FastifyInstance {
    repos: Repositories;
    invalidateBearCache: () => void;
  }
}

export interface AppOptions {
  // injected implementation
  repos: Repositories;
  corsOrigins: string[];
  // Secure flag on the session cookie (production only, dev runs on http)
  secureCookies?: boolean;
  // behind nginx: client IP from X-Forwarded-For (otherwise all clients share one rate limit)
  trustProxy?: boolean;
  logger?: boolean;
  fetchUpstreamBears?: () => Promise<Bear[]>;
}

export type App = FastifyInstance<
  RawServerDefault,
  RawRequestDefaultExpression,
  RawReplyDefaultExpression,
  FastifyBaseLogger,
  ZodTypeProvider
>;

const SESSION_COOKIE = 'sid';
const HEARTBEAT_MS = 15 * 1000;
const BEAR_CACHE = { ttl: 60 * 1000, max: 500 }; // 60 s, at most 500 keys (q values / ids)
const WIKIPEDIA_CACHE = { ttl: 10 * 60 * 1000, max: 1 }; // 10 min, only one key
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
) as { version: string };

// only accept requestId of this pattern
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

function createFastify(logger: boolean, trustProxy: boolean): App {
  return Fastify({
    logger,
    // trust only hop 0 (nginx): req.ip = the IP nginx appends to X-Forwarded-For;
    // with `true` a client could send a fake X-Forwarded-For per request and bypass the rate limit
    trustProxy: trustProxy ? (_address, hop) => hop === 0 : false,
    bodyLimit: 10 * 1024, // 10 KB instead of 1 MB; larger bodies -> 413
    requestIdHeader: false,
    genReqId: (req) => {
      const incoming = req.headers['x-request-id'];
      return typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming)
        ? incoming
        : randomUUID();
    },
  }).withTypeProvider<ZodTypeProvider>();
}

export async function buildApp({
  repos,
  corsOrigins,
  secureCookies = false,
  trustProxy = false,
  logger = true,
  fetchUpstreamBears = async () =>
    await (await import('./source/bears.js')).fetchBearsFromWikipedia(),
}: AppOptions): Promise<App> {
  const app = createFastify(logger, trustProxy);

  // Server-side caches (cache-aside, TTL + max size, request coalescing) ---------------
  const bearListCache = createCache(
    async (q) => await repos.bears.list({ q: q === '' ? undefined : q }),
    BEAR_CACHE
  );
  const bearByIdCache = createCache(
    async (id) => await repos.bears.findById(id),
    BEAR_CACHE
  );
  const wikipediaCache = createCache(
    async () => await fetchUpstreamBears(),
    WIKIPEDIA_CACHE
  );

  const invalidateBearCache = (): void => {
    bearListCache.clear();
    bearByIdCache.clear();
  };

  // attaches the injected repositories to the Fastify instance (handlers use app.repos);
  // bear reads go through the cache, a write (seed/refresh) invalidates it
  app.decorate('repos', {
    ...repos,
    bears: {
      list: async ({ q } = {}) => (await bearListCache.get(q ?? '')) ?? [],
      findById: async (id) => await bearByIdCache.get(id),
      upsertMany: async (rows) => {
        await repos.bears.upsertMany(rows);
        invalidateBearCache();
      },
    },
  });
  // also called by server.ts when another process (the seed) changes the bears
  app.decorate('invalidateBearCache', invalidateBearCache);

  // validates params/body before the handler runs (failure -> err.validation -> 400)
  // and checks every response against its zod schema before it is sent.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // App registrations -----------------------------------------------------------

  // register() loads a plugin (hooks/routes); await = ready before the routes below are defined.
  await app.register(cors, {
    origin: corsOrigins, // fixed list, never '*'
    credentials: true, // allowed origins may send the session cookie and read the response; never with origin '*'
    methods: ['GET', 'POST', 'DELETE'],
    allowedHeaders: ['content-type', 'x-request-id', 'idempotency-key'],
    exposedHeaders: ['x-request-id', 'location'],
    maxAge: 600,
  });

  // helmet adds multiple security headers to each answer from the API
  // ex. Content-Security-Policy, Strict-Transport-Security, X-Content-Type-Options: nosniff, etc...
  await app.register(helmet);

  // only routes with config.rateLimit are limited
  await app.register(rateLimit, { global: false });

  // parses the Cookie header into req.cookies, adds reply.setCookie / clearCookie
  await app.register(cookie);

  await app.register(swagger, {
    openapi: { openapi: '3.1.0', info: { title: 'Bears API', version } },
    transform: jsonSchemaTransform,
    transformObject: jsonSchemaTransformObject,
  });
  await app.register(swaggerUi, { routePrefix: '/api/docs' });

  // runs first for every request -> puts the request id into the x-request-id header & and per default do not cache
  app.addHook('onRequest', async (req, reply) => {
    void reply.header('x-request-id', req.id);
    void reply.header('cache-control', 'private, no-store');
  });

  app.setNotFoundHandler(async (req) => {
    throw new NotFoundError(`Route ${req.method} ${req.url}`);
  });

  // Central error handler: turns every error into RFC 9457 Problem Details (application/problem+json).
  // Status from HttpError / validation (400) / Fastify (max 500); logs with reqId; field errors in `errors`.
  // Unexpected errors only get a generic "Internal Server Error", details stay in the log.
  app.setErrorHandler((err: FastifyError | HttpError, req, reply) => {
    const validation = 'validation' in err ? err.validation : undefined;
    const status =
      err instanceof HttpError
        ? err.status
        : validation !== undefined
          ? 400
          : Math.min(err.statusCode ?? 500, 500);

    (status >= 500 ? req.log.error : req.log.warn).call(
      req.log,
      { err },
      'request failed'
    );

    const errors = validation?.map((v) => ({
      pointer: v.instancePath,
      message: v.message ?? 'Invalid value',
    }));

    let detail = 'Internal Server Error';
    if (errors !== undefined) detail = errors.map((e) => e.message).join('; ');
    else if (status < 500 || err instanceof HttpError) detail = err.message;

    const problem: Problem = {
      type: 'about:blank',
      title:
        err instanceof HttpError ? err.title : (STATUS_CODES[status] ?? ''),
      status,
      detail,
      instance: `urn:request:${req.id}`,
      errors,
    };
    return reply.code(status).type('application/problem+json').send(problem);
  });

  // Shared helpers and config for the routes -----------------------------------------------------------

  const authRateLimit = {
    rateLimit: { max: 5, timeWindow: '1 minute' }, // 5 attempts per IP and minute
  };

  const cookieOptions = {
    httpOnly: true, // not readable from JavaScript (XSS)
    secure: secureCookies, // HTTPS only in production
    sameSite: 'lax' as const, // not sent on cross-site POSTs (CSRF)
    path: '/api', // only sent to the API
  };

  // 401 Problem without a valid session cookie
  const requireUser = async (req: FastifyRequest): Promise<User> => {
    const sessionId = req.cookies[SESSION_COOKIE];
    const user =
      sessionId === undefined
        ? undefined
        : await app.repos.sessions.findUser(sessionId);
    if (user === undefined) throw new UnauthorizedError();
    return user;
  };

  const requireBear = async (id: string): Promise<void> => {
    if ((await app.repos.bears.findById(id)) === undefined)
      throw new NotFoundError('Bear');
  };

  const BearParams = z.object({ id: z.string() });

  // Cache-Control + ETag (hash of the body); matching If-None-Match -> 304 without body (no new data available)
  const sendCacheable = async <T>(
    req: FastifyRequest,
    reply: FastifyReply,
    data: T
  ): Promise<T | FastifyReply> => {
    const etag = `"${createHash('sha1').update(JSON.stringify(data)).digest('base64url')}"`;
    void reply
      .header('cache-control', 'public, max-age=60, stale-while-revalidate=300')
      .header('etag', etag);
    const ifNoneMatch = req.headers['if-none-match'];
    if (
      ifNoneMatch !== undefined &&
      ifNoneMatch.split(',').some((tag) => tag.trim() === etag)
    )
      return await reply.code(304).send();
    return data;
  };

  const HealthSchema = z.object({
    status: z.literal('ok'),
    version: z.string(),
    uptime: z.number(),
  });
  const health = async (): Promise<z.infer<typeof HealthSchema>> => ({
    status: 'ok',
    version,
    uptime: process.uptime(),
  });

  const commentService = createCommentService(app.repos.comments);
  const commentEvents = createCommentEventBus();

  // ROUTES ---------------------------------------------------------------------------

  app.get(
    '/health',
    { schema: { tags: ['health'], response: { 200: HealthSchema } } },
    health
  );
  app.get(
    '/api/health',
    { schema: { tags: ['health'], response: { 200: HealthSchema } } },
    health
  );

  app.get(
    '/health/ready',
    {
      schema: {
        tags: ['health'],
        response: {
          200: z.object({ status: z.literal('ready') }),
          503: ProblemSchema,
        },
      },
    },
    async () => {
      try {
        await app.repos.health.ping();
      } catch {
        throw new ServiceUnavailableError('Database not reachable');
      }
      return { status: 'ready' as const };
    }
  );

  app.get(
    '/api/bears',
    {
      schema: {
        tags: ['bears'],
        querystring: BearsQuerySchema,
        response: { 200: z.array(BearSchema), 400: ProblemSchema },
      },
    },
    async (req, reply) => {
      const bears = await app.repos.bears.list({
        q:
          req.query.q === undefined || req.query.q === ''
            ? undefined
            : req.query.q,
      });
      return await sendCacheable(req, reply, bears);
    }
  );

  app.get(
    '/api/bears/:id',
    {
      schema: {
        tags: ['bears'],
        params: BearParams,
        response: { 200: BearSchema, 404: ProblemSchema },
      },
    },
    async (req, reply) => {
      const bear = await app.repos.bears.findById(req.params.id);
      if (bear === undefined) throw new NotFoundError('Bear');
      return await sendCacheable(req, reply, bear);
    }
  );

  app.get(
    '/api/bears/:id/comments',
    {
      schema: {
        tags: ['comments'],
        params: BearParams,
        querystring: CommentsQuerySchema,
        response: {
          200: CommentPageSchema,
          400: ProblemSchema,
          404: ProblemSchema,
        },
      },
    },
    async ({ params, query }) => {
      const after =
        query.cursor === undefined ? undefined : decodeCursor(query.cursor);
      await requireBear(params.id);
      const page = await app.repos.comments.listByBear(params.id, {
        limit: query.limit,
        after,
      });
      return {
        items: page.items,
        nextCursor: page.next === null ? null : encodeCursor(page.next),
      };
    }
  );

  app.post(
    '/api/bears/:id/comments',
    {
      schema: {
        tags: ['comments'],
        params: BearParams,
        body: CreateCommentSchema,
        response: {
          201: CommentSchema,
          400: ProblemSchema,
          401: ProblemSchema,
          404: ProblemSchema,
          422: ProblemSchema,
        },
      },
    },
    async (req, reply) => {
      const user = await requireUser(req);
      await requireBear(req.params.id);
      const input = {
        bearId: req.params.id,
        author: req.body.author,
        authorId: user.id,
        text: req.body.text,
      };
      const key = req.headers['idempotency-key'];

      let comment;
      if (typeof key === 'string' && key !== '') {
        const fingerprint = createHash('sha256')
          .update(JSON.stringify({ bearId: req.params.id, body: req.body }))
          .digest('hex');
        const result = await app.repos.comments.createIdempotent({
          userId: user.id,
          key,
          fingerprint,
          input,
        });
        if (result.kind === 'mismatch')
          throw new UnprocessableEntityError(
            'Idempotency-Key was already used with a different request'
          );
        comment = result.comment;
        if (result.kind === 'replay')
          return await reply
            .code(201)
            .header('Location', `/api/comments/${comment.id}`)
            .send(comment);
      } else {
        comment = await app.repos.comments.create(input);
      }

      commentEvents.publish(commentCreated(comment));
      await app.repos.jobs.enqueue('moderate-comment', {
        commentId: comment.id,
      });
      return await reply
        .code(201)
        .header('Location', `/api/comments/${comment.id}`)
        .send(comment);
    }
  );

  // Server-Sent Events: comment.created / comment.deleted for one bear, heartbeat every 15 s.
  // A reconnecting client sends Last-Event-ID
  app.get(
    '/api/bears/:id/comments/stream',
    { schema: { tags: ['comments'], params: BearParams } },
    async (req, reply) => {
      const bearId = req.params.id;
      await requireBear(bearId);

      const lastEventId = req.headers['last-event-id'];
      let missed: Comment[] = [];
      if (typeof lastEventId === 'string') {
        try {
          const page = await app.repos.comments.listByBear(bearId, {
            limit: COMMENTS_LIMIT_MAX,
            after: decodeCursor(lastEventId),
          });
          missed = page.items;
        } catch {
          // no catch-up für invalid Last-Event-ID
        }
      }

      void reply.hijack(); // we write the response ourselves
      const res = reply.raw;
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
        'x-request-id': req.id,
      });
      res.write('retry: 1000\n\n');
      if (typeof lastEventId === 'string') {
        for (const comment of missed) res.write(toSse(commentCreated(comment)));
      } else {
        // first connect: start id = now, after restart browser sends Last-Event-ID and gets every comment created since then
        res.write(`event: ready\nid: ${startEventId()}\ndata: {}\n\n`);
      }

      const unsubscribe = commentEvents.subscribe((event) => {
        if (event.bearId === bearId) res.write(toSse(event));
      });
      const heartbeat = setInterval(() => {
        res.write(': heartbeat\n\n');
      }, HEARTBEAT_MS);

      req.raw.on('close', () => {
        clearInterval(heartbeat);
        unsubscribe();
      });
    }
  );

  app.delete(
    '/api/comments/:commentId',
    {
      schema: {
        tags: ['comments'],
        params: z.object({ commentId: z.uuid() }),
        response: {
          204: z.undefined(),
          401: ProblemSchema,
          403: ProblemSchema,
          404: ProblemSchema,
        },
      },
    },
    async (req, reply) => {
      const user = await requireUser(req);
      const comment = await app.repos.comments.findById(req.params.commentId);
      if (comment === undefined) throw new NotFoundError('Comment');
      assertCanDeleteComment(user, comment);
      if (!(await app.repos.comments.delete(comment.id)))
        throw new NotFoundError('Comment');
      commentEvents.publish(commentDeleted(comment));
      return await reply.code(204).send();
    }
  );

  app.post(
    '/api/comments/:commentId/report',
    {
      schema: {
        tags: ['comments'],
        params: z.object({ commentId: z.uuid() }),
        response: { 200: ReportResultSchema, 404: ProblemSchema },
      },
    },
    async ({ params }) => {
      const state = await commentService.report(params.commentId);
      // use this for the naive version
      // const state = await commentService.reportNaive(params.commentId);
      return {
        id: state.id,
        reportCount: state.reportCount,
        hiddenAt: state.hiddenAt === null ? null : state.hiddenAt.toISOString(),
      };
    }
  );

  app.post(
    '/api/auth/register',
    {
      config: authRateLimit,
      schema: {
        tags: ['auth'],
        body: RegisterSchema,
        response: { 201: UserSchema, 400: ProblemSchema, 409: ProblemSchema },
      },
    },
    async ({ body }, reply) => {
      // only store hashed password
      const passwordHash = await argon2.hash(body.password, {
        type: argon2.argon2id,
      });
      const user = await app.repos.users.create({
        email: body.email,
        passwordHash,
      });
      if (user === undefined)
        throw new ConflictError('Email is already registered');
      return await reply.code(201).send(user);
    }
  );

  app.post(
    '/api/auth/login',
    {
      config: authRateLimit,
      schema: {
        tags: ['auth'],
        body: LoginSchema,
        response: { 200: UserSchema, 400: ProblemSchema, 401: ProblemSchema },
      },
    },
    async ({ body }, reply) => {
      const credentials = await app.repos.users.findCredentialsByEmail(
        body.email
      );
      if (
        credentials === undefined ||
        !(await argon2.verify(credentials.passwordHash, body.password))
      )
        throw new UnauthorizedError('Invalid email or password');

      const sessionId = randomBytes(32).toString('base64url');
      await app.repos.sessions.create({
        id: sessionId,
        userId: credentials.user.id,
        expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
      });
      return await reply
        .setCookie(SESSION_COOKIE, sessionId, {
          ...cookieOptions,
          maxAge: SESSION_TTL_SECONDS,
        })
        .send(credentials.user);
    }
  );

  app.post(
    '/api/auth/logout',
    { schema: { tags: ['auth'], response: { 204: z.undefined() } } },
    async (req, reply) => {
      const sessionId = req.cookies[SESSION_COOKIE];
      if (sessionId !== undefined) await app.repos.sessions.delete(sessionId);
      return await reply
        .clearCookie(SESSION_COOKIE, cookieOptions)
        .code(204)
        .send();
    }
  );

  app.get(
    '/api/auth/me',
    {
      schema: {
        tags: ['auth'],
        response: { 200: UserSchema, 401: ProblemSchema },
      },
    },
    async (req) => {
      const sessionId = req.cookies[SESSION_COOKIE];
      const user =
        sessionId === undefined
          ? undefined
          : await app.repos.sessions.findUser(sessionId);
      if (user === undefined) throw new UnauthorizedError();
      return user;
    }
  );

  // reloads bears from Wikipedia and invalidates cache
  app.post(
    '/api/bears/refresh',
    {
      schema: {
        tags: ['bears'],
        response: {
          200: z.object({ count: z.number() }),
          401: ProblemSchema,
          403: ProblemSchema,
          502: ProblemSchema,
        },
      },
    },
    async (req) => {
      const user = await requireUser(req);
      if (user.role !== ROLE_MODERATOR)
        throw new ForbiddenError('Only a moderator can refresh the bears');
      const bears = await wikipediaCache.get('bears');
      if (bears === undefined)
        throw new UpstreamError('No bears from Wikipedia');
      await app.repos.bears.upsertMany(bears);
      return { count: bears.length };
    }
  );

  const MetricsSchema = z.object({ hits: z.number(), misses: z.number() });
  app.get(
    '/metrics',
    {
      schema: {
        tags: ['health'],
        response: {
          200: z.object({
            bearList: MetricsSchema,
            bearById: MetricsSchema,
            wikipedia: MetricsSchema,
          }),
        },
      },
    },
    async () => ({
      bearList: bearListCache.metrics(),
      bearById: bearByIdCache.metrics(),
      wikipedia: wikipediaCache.metrics(),
    })
  );

  // demonstration purpose (provoked 500)
  app.get('/api/debug/provoke', { schema: { hide: true } }, async () => {
    throw new Error('Provoked 500');
  });

  return app;
}
