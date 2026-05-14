import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { env } from './env.js';

const app = createApp();
serve(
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
