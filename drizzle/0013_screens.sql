CREATE TYPE "public"."eco_metric" AS ENUM('co2Kg', 'waterLiter', 'energyKwh', 'wasteKg');--> statement-breakpoint
CREATE TYPE "public"."screen_name_mode" AS ENUM('INITIALS', 'NUMBER');--> statement-breakpoint
CREATE TABLE "display_device" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"classroom_id" uuid,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "display_device_tokenHash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "eco_equivalent" (
	"school_id" uuid NOT NULL,
	"metric" "eco_metric" NOT NULL,
	"label" text NOT NULL,
	"factor" numeric(14, 6) NOT NULL,
	"source" text NOT NULL,
	CONSTRAINT "eco_equivalent_school_id_metric_pk" PRIMARY KEY("school_id","metric")
);
--> statement-breakpoint
CREATE TABLE "screen_setting" (
	"school_id" uuid PRIMARY KEY NOT NULL,
	"name_mode" "screen_name_mode" DEFAULT 'INITIALS' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "display_device" ADD CONSTRAINT "display_device_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "display_device" ADD CONSTRAINT "display_device_classroom_id_classroom_id_fk" FOREIGN KEY ("classroom_id") REFERENCES "public"."classroom"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "display_device" ADD CONSTRAINT "display_device_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eco_equivalent" ADD CONSTRAINT "eco_equivalent_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "screen_setting" ADD CONSTRAINT "screen_setting_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;