CREATE TYPE "public"."listing_lifecycle_status" AS ENUM('ACTIVE', 'EXPIRED', 'TRASH', 'PURGED');--> statement-breakpoint
CREATE TYPE "public"."car_image_status" AS ENUM('ACTIVE', 'TRASH');--> statement-breakpoint
ALTER TABLE "car" ADD COLUMN "listing_status" "listing_lifecycle_status" DEFAULT 'ACTIVE' NOT NULL;--> statement-breakpoint
ALTER TABLE "car" ADD COLUMN "published_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "car" ADD COLUMN "trashed_at" timestamp;--> statement-breakpoint
UPDATE "car" SET "published_at" = COALESCE("created_at", now());--> statement-breakpoint
CREATE TABLE "car_image" (
	"id" text PRIMARY KEY NOT NULL,
	"car_id" text NOT NULL REFERENCES "car"("id") ON DELETE CASCADE,
	"status" "car_image_status" DEFAULT 'ACTIVE' NOT NULL,
	"trashed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX "car_image_car_id_idx" ON "car_image" USING btree ("car_id");--> statement-breakpoint
CREATE INDEX "car_listing_status_published_at_idx" ON "car" USING btree ("listing_status","published_at");
