import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { env } from './env.js';
import { db } from './db/client.js';
import { promoteConfiguredAdmins, scheduleCleanup } from './lib/cleanup.js';
import { seedDefaultCategories } from './lib/seed.js';
import { attachWebSocketServer } from './ws/server.js';

const app = createApp();
const cleanup = scheduleCleanup(db);

// 부트 시 ADMIN_EMAILS 환경변수에 매칭되는 사용자를 즉시 어드민으로 승격
promoteConfiguredAdmins(db)
  .then(({ promoted }) => {
    if (promoted > 0) {
      console.log(`👑 ${promoted}명의 사용자가 어드민으로 승격되었습니다`);
    }
  })
  .catch((err) => console.error('admin 승격 실패:', err));

// 기본 카테고리 시드 (한 번만 채워짐)
seedDefaultCategories(db)
  .then(({ seeded }) => {
    if (seeded > 0) {
      console.log(`🌱 기본 카테고리 ${seeded}개 시드`);
    }
  })
  .catch((err) => console.error('카테고리 시드 실패:', err));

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
) as unknown as import('node:http').Server;

// WebSocket 서버 — 같은 HTTP 서버에 upgrade 핸들러 attach
attachWebSocketServer(server);

function shutdown() {
  console.log('shutting down...');
  cleanup.cancel();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
