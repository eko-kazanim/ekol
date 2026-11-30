CREATE TYPE "public"."bonus_status" AS ENUM('PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TABLE "bonus_request" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"student_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"points" integer NOT NULL,
	"reason" text NOT NULL,
	"status" "bonus_status" DEFAULT 'PENDING' NOT NULL,
	"proposed_by" text NOT NULL,
	"proposed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"decision_reason" text,
	CONSTRAINT "bonus_points_positive" CHECK ("bonus_request"."points" > 0),
	CONSTRAINT "bonus_decider_not_proposer" CHECK ("bonus_request"."decided_by" IS NULL OR "bonus_request"."decided_by" <> "bonus_request"."proposed_by")
);
--> statement-breakpoint
CREATE TABLE "bonus_setting" (
	"school_id" uuid PRIMARY KEY NOT NULL,
	"max_per_request" integer NOT NULL,
	"max_per_student_year" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "point_ledger" ADD COLUMN "bonus_request_id" uuid;--> statement-breakpoint
ALTER TABLE "bonus_request" ADD CONSTRAINT "bonus_request_student_id_student_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bonus_request" ADD CONSTRAINT "bonus_request_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bonus_request" ADD CONSTRAINT "bonus_request_proposed_by_user_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bonus_request" ADD CONSTRAINT "bonus_request_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bonus_setting" ADD CONSTRAINT "bonus_setting_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bonus_request_status_proposed_at_index" ON "bonus_request" USING btree ("status","proposed_at");--> statement-breakpoint
CREATE INDEX "bonus_request_academic_year_id_student_id_index" ON "bonus_request" USING btree ("academic_year_id","student_id");--> statement-breakpoint
ALTER TABLE "point_ledger" ADD CONSTRAINT "point_ledger_bonus_request_id_bonus_request_id_fk" FOREIGN KEY ("bonus_request_id") REFERENCES "public"."bonus_request"("id") ON DELETE no action ON UPDATE no action;