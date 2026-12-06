CREATE TYPE "public"."correction_status" AS ENUM('PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TABLE "correction_request" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"item_id" uuid NOT NULL,
	"before" jsonb NOT NULL,
	"after" jsonb NOT NULL,
	"reason" text NOT NULL,
	"status" "correction_status" DEFAULT 'PENDING' NOT NULL,
	"requested_by" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"decision_reason" text,
	CONSTRAINT "correction_decider_not_requester" CHECK ("correction_request"."decided_by" IS NULL OR "correction_request"."decided_by" <> "correction_request"."requested_by")
);
--> statement-breakpoint
ALTER TABLE "product_item" ADD COLUMN "received_by_student_id" uuid;--> statement-breakpoint
ALTER TABLE "correction_request" ADD CONSTRAINT "correction_request_item_id_product_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."product_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "correction_request" ADD CONSTRAINT "correction_request_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "correction_request" ADD CONSTRAINT "correction_request_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "correction_one_pending_per_item" ON "correction_request" USING btree ("item_id") WHERE "correction_request"."status" = 'PENDING';--> statement-breakpoint
CREATE INDEX "correction_request_status_requested_at_index" ON "correction_request" USING btree ("status","requested_at");--> statement-breakpoint
ALTER TABLE "product_item" ADD CONSTRAINT "product_item_received_by_student_id_student_id_fk" FOREIGN KEY ("received_by_student_id") REFERENCES "public"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Backfill: delivered items get their receiver from the DELIVER event (one per delivered item).
UPDATE "product_item" i SET "received_by_student_id" = e."student_id" FROM "item_event" e WHERE e."item_id" = i."id" AND e."type" = 'DELIVER' AND i."status" = 'DELIVERED';
