import { Hono } from 'hono';
import { requireUser } from '../middleware/auth.js';
import type { ApiMeResponse } from '../../../shared/api-types.js';

const router = new Hono();

router.get('/', (c) => {
  const user = requireUser(c);
  const response: ApiMeResponse = {
    user: {
      id: user.id,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      isAnonymous: user.isAnonymous,
    },
  };
  return c.json(response);
});

export default router;
