import { buildApp } from './app.js';
import { config } from './config.js';
import { db, pool } from './db.js';
import {
  BEARS_CHANGED_CHANNEL,
  createDrizzleBearRepository,
  createDrizzleCommentRepository,
  createDrizzleHealthCheck,
  createDrizzleJobRepository,
  createDrizzleSessionRepository,
  createDrizzleUserRepository,
} from './repositories/drizzle.js';

const app = await buildApp({
  repos: {
    bears: createDrizzleBearRepository(db),
    comments: createDrizzleCommentRepository(db),
    users: createDrizzleUserRepository(db),
    sessions: createDrizzleSessionRepository(db),
    jobs: createDrizzleJobRepository(db),
    health: createDrizzleHealthCheck(db),
  },
  corsOrigins: config.CORS_ORIGINS,
  secureCookies: config.NODE_ENV === 'production',
  trustProxy: config.TRUST_PROXY,
});

// the seed runs in its own process: it sends NOTIFY after writing the bears,
// this connection receives it and clears the bear cache (event-based invalidation)
const listener = await pool.connect();
listener.on('notification', () => {
  app.log.info('bears changed, clearing bear cache');
  app.invalidateBearCache();
});
await listener.query(`LISTEN ${BEARS_CHANGED_CHANNEL}`);

app.addHook('onClose', async () => {
  listener.release();
  await pool.end();
});

await app.listen({ port: config.PORT, host: config.HOST });
