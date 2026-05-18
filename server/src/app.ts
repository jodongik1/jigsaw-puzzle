import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { env } from './env.js';
import { sessionMiddleware, HttpError } from './middleware/auth.js';
import { csrfGuard } from './middleware/csrf.js';
import authRoutes from './routes/auth.js';
import meRoutes from './routes/me.js';
import gameRoutes from './routes/games.js';
import rankingRoutes from './routes/rankings.js';
import imageRoutes from './routes/images.js';
import adminRoutes from './routes/admin.js';
import categoryRoutes from './routes/categories.js';
import googlePhotosRoutes from './routes/google-photos.js';
import discoverRoutes from './routes/discover.js';
import type { ApiError } from '../../shared/api-types.js';

export function createApp(): Hono {
  const app = new Hono();

  if (env.NODE_ENV !== 'test') {
    app.use('*', logger());
  }
  app.use(
    '*',
    cors({
      origin: env.WEB_BASE_URL,
      credentials: true,
    }),
  );
  app.use('*', sessionMiddleware);
  app.use('*', csrfGuard);

  app.get('/api/v1/health', (c) => c.json({ ok: true }));

  app.route('/api/v1/auth', authRoutes);
  app.route('/api/v1/me', meRoutes);
  app.route('/api/v1/games', gameRoutes);
  app.route('/api/v1/rankings', rankingRoutes);
  app.route('/api/v1/images', imageRoutes);
  app.route('/api/v1/admin', adminRoutes);
  app.route('/api/v1/admin/categories', categoryRoutes);
  app.route('/api/v1/categories', categoryRoutes);
  app.route('/api/v1/images/import-google-photos', googlePhotosRoutes);
  app.route('/api/v1/users', discoverRoutes);  // /users/discover
  app.route('/api/v1/me', discoverRoutes);     // /me/location, /me/matches

  app.notFound((c) => {
    const body: ApiError = { error: 'not found' };
    return c.json(body, 404);
  });

  app.onError((err, c) => {
    if (err instanceof HttpError) {
      const body: ApiError = { error: err.bodyMessage };
      if (err.details !== undefined) body.details = err.details;
      return c.json(body, err.status as 400 | 401 | 403 | 404 | 503);
    }
    console.error('Unhandled error:', err);
    const body: ApiError = { error: 'internal server error' };
    return c.json(body, 500);
  });

  return app;
}
