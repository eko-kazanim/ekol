CREATE TYPE "public"."goal_scope" AS ENUM('STUDENT', 'CLASS');--> statement-breakpoint
CREATE TABLE "goal" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"scope" "goal_scope" NOT NULL,
	"title" text NOT NULL,
	"target_points" integer NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"threshold_percent" integer DEFAULT 75 NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goal_target_positive" CHECK ("goal"."target_points" > 0),
	CONSTRAINT "goal_threshold_range" CHECK ("goal"."threshold_percent" BETWEEN 1 AND 99),
	CONSTRAINT "goal_dates_ordered" CHECK ("goal"."starts_on" <= "goal"."ends_on")
);
--> statement-breakpoint
ALTER TABLE "goal" ADD CONSTRAINT "goal_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal" ADD CONSTRAINT "goal_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goal_academic_year_id_ends_on_index" ON "goal" USING btree ("academic_year_id","ends_on");--> statement-breakpoint
CREATE INDEX "point_ledger_academic_year_id_at_index" ON "point_ledger" USING btree ("academic_year_id","at");