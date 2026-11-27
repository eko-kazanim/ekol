CREATE TABLE "quota_exception" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"student_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"category" "product_category" NOT NULL,
	"reason" text NOT NULL,
	"granted_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"used_at" timestamp with time zone,
	"used_for_item_id" uuid
);
--> statement-breakpoint
ALTER TABLE "quota_exception" ADD CONSTRAINT "quota_exception_student_id_student_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quota_exception" ADD CONSTRAINT "quota_exception_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quota_exception" ADD CONSTRAINT "quota_exception_granted_by_user_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quota_exception" ADD CONSTRAINT "quota_exception_used_for_item_id_product_item_id_fk" FOREIGN KEY ("used_for_item_id") REFERENCES "public"."product_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quota_exception_unused" ON "quota_exception" USING btree ("student_id","category") WHERE "quota_exception"."used_at" IS NULL;