CREATE TABLE IF NOT EXISTS "games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"piece_count" integer NOT NULL,
	"elapsed_ms" integer NOT NULL,
	"stars" smallint NOT NULL,
	"score" integer NOT NULL,
	"played_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ranking_date" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"google_sub" text,
	"email" text,
	"display_name" text NOT NULL,
	"avatar_url" text,
	"is_anonymous" boolean DEFAULT false NOT NULL,
	"device_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_google_sub_unique" UNIQUE("google_sub")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "games" ADD CONSTRAINT "games_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "games_ranking_idx" ON "games" USING btree ("ranking_date","piece_count","score");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "games_user_idx" ON "games" USING btree ("user_id","played_at");