import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  smallint,
  boolean,
  index,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  googleSub: text('google_sub').unique(),
  email: text('email'),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url'),
  isAnonymous: boolean('is_anonymous').notNull().default(false),
  deviceId: text('device_id'),
  createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp('last_seen_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
});

export const games = pgTable(
  'games',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    pieceCount: integer('piece_count').notNull(),
    elapsedMs: integer('elapsed_ms').notNull(),
    stars: smallint('stars').notNull(),
    score: integer('score').notNull(),
    playedAt: timestamp('played_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
    rankingDate: text('ranking_date').notNull(),
  },
  (t) => ({
    rankingIdx: index('games_ranking_idx').on(t.rankingDate, t.pieceCount, t.score),
    userIdx: index('games_user_idx').on(t.userId, t.playedAt),
  }),
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type GameRow = typeof games.$inferSelect;
export type NewGameRow = typeof games.$inferInsert;
