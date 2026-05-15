CREATE TABLE IF NOT EXISTS "image_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "image_categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "image_favorites" (
	"image_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "image_favorites_image_id_user_id_pk" PRIMARY KEY("image_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "puzzle_images" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "puzzle_images" ADD COLUMN "hashtags" text[];--> statement-breakpoint
ALTER TABLE "puzzle_images" ADD COLUMN "is_official" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "puzzle_images" ADD COLUMN "play_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "image_favorites" ADD CONSTRAINT "image_favorites_image_id_puzzle_images_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."puzzle_images"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "image_favorites" ADD CONSTRAINT "image_favorites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "image_favorites_by_user_idx" ON "image_favorites" USING btree ("user_id","created_at");--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "puzzle_images" ADD CONSTRAINT "puzzle_images_category_id_image_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."image_categories"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "puzzle_images_popular_idx" ON "puzzle_images" USING btree ("is_shared","play_count");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "puzzle_images_category_idx" ON "puzzle_images" USING btree ("category_id");