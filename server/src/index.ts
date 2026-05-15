import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { env } from './env.js';
import { db } from './db/client.js';
import { scheduleCleanup } from './lib/cleanup.js';

const app = createApp();
const cleanup = scheduleCleanup(db);

const server = serve(
  {
    fetch: app.fetch,
    port: env.PORT,
  },
  (info) => {
    console.log(`🟢 Puzzle API listening on http://localhost:${info.port}`);
    console.log(`   NODE_ENV=${env.NODE_ENV}`);
    console.log(`   WEB_BASE_URL=${env.WEB_BASE_URL}`);
  },
);

function shutdown() {
  console.log('shutting down...');
  cleanup.cancel();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
