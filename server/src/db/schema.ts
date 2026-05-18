import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  smallint,
  boolean,
  index,
  primaryKey,
  bigint,
  real,
} from 'drizzle-orm/pg-core';

export type MatchStatus =
  | 'pending'
  | 'rejected'
  | 'expired'
  | 'active'
  | 'completed'
  | 'abandoned';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  googleSub: text('google_sub').unique(),
  email: text('email'),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url'),
  isAnonymous: boolean('is_anonymous').notNull().default(false),
  isAdmin: boolean('is_admin').notNull().default(false),
  deviceId: text('device_id'),
  lastLat: real('last_lat'),
  lastLng: real('last_lng'),
  locationVisible: boolean('location_visible').notNull().default(false),
  locationUpdatedAt: timestamp('location_updated_at', { mode: 'date', withTimezone: true }),
  createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp('last_seen_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
});

export const imageCategories = pgTable('image_categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  displayOrder: integer('display_order').notNull().default(0),
  createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
});

export const puzzleImages = pgTable(
  'puzzle_images',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    uploaderId: uuid('uploader_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sha256: text('sha256').notNull(),
    storagePath: text('storage_path').notNull(),
    originalName: text('original_name'),
    contentType: text('content_type').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    byteSize: integer('byte_size').notNull(),
    isShared: boolean('is_shared').notNull().default(false),
    isDeleted: boolean('is_deleted').notNull().default(false),
    categoryId: uuid('category_id').references(() => imageCategories.id, { onDelete: 'set null' }),
    hashtags: text('hashtags').array(),
    isOfficial: boolean('is_official').notNull().default(false),
    playCount: integer('play_count').notNull().default(0),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uploaderIdx: index('puzzle_images_uploader_idx').on(t.uploaderId, t.createdAt),
    sharedIdx: index('puzzle_images_shared_idx').on(t.isShared, t.createdAt),
    sharedPopularIdx: index('puzzle_images_popular_idx').on(t.isShared, t.playCount),
    categoryIdx: index('puzzle_images_category_idx').on(t.categoryId),
  }),
);

export const imageLikes = pgTable(
  'image_likes',
  {
    imageId: uuid('image_id')
      .notNull()
      .references(() => puzzleImages.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.imageId, t.userId] }),
    byUserIdx: index('image_likes_by_user_idx').on(t.userId),
  }),
);

export const imageFavorites = pgTable(
  'image_favorites',
  {
    imageId: uuid('image_id')
      .notNull()
      .references(() => puzzleImages.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.imageId, t.userId] }),
    byUserIdx: index('image_favorites_by_user_idx').on(t.userId, t.createdAt),
  }),
);

export const games = pgTable(
  'games',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    imageId: uuid('image_id').references(() => puzzleImages.id, { onDelete: 'set null' }),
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
    imageIdx: index('games_image_idx').on(t.imageId),
  }),
);

export const matches = pgTable(
  'matches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    requesterId: uuid('requester_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    opponentId: uuid('opponent_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    imageId: uuid('image_id')
      .notNull()
      .references(() => puzzleImages.id, { onDelete: 'cascade' }),
    pieceCount: integer('piece_count').notNull(),
    seed: bigint('seed', { mode: 'number' }).notNull(),
    status: text('status').$type<MatchStatus>().notNull().default('pending'),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp('started_at', { mode: 'date', withTimezone: true }),
    endedAt: timestamp('ended_at', { mode: 'date', withTimezone: true }),
    winnerUserId: uuid('winner_user_id').references(() => users.id, { onDelete: 'set null' }),
    requesterElapsedMs: integer('requester_elapsed_ms'),
    opponentElapsedMs: integer('opponent_elapsed_ms'),
    requesterScore: integer('requester_score'),
    opponentScore: integer('opponent_score'),
  },
  (t) => ({
    requesterIdx: index('matches_requester_idx').on(t.requesterId, t.createdAt),
    opponentIdx: index('matches_opponent_idx').on(t.opponentId, t.createdAt),
    statusIdx: index('matches_status_idx').on(t.status, t.createdAt),
  }),
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type GameRow = typeof games.$inferSelect;
export type NewGameRow = typeof games.$inferInsert;
export type PuzzleImageRow = typeof puzzleImages.$inferSelect;
export type NewPuzzleImageRow = typeof puzzleImages.$inferInsert;
export type ImageLikeRow = typeof imageLikes.$inferSelect;
export type ImageFavoriteRow = typeof imageFavorites.$inferSelect;
export type ImageCategoryRow = typeof imageCategories.$inferSelect;
export type NewImageCategoryRow = typeof imageCategories.$inferInsert;
export type MatchRow = typeof matches.$inferSelect;
export type NewMatchRow = typeof matches.$inferInsert;
