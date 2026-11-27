CREATE TYPE "public"."catalog_version_status" AS ENUM('DRAFT', 'ACTIVE', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."product_category" AS ENUM('book', 'toy', 'clothing');--> statement-breakpoint
CREATE TYPE "public"."item_event_type" AS ENUM('BRING', 'DELIVER', 'DROP', 'CORRECTION');--> statement-breakpoint
CREATE TYPE "public"."item_status" AS ENUM('IN_CENTER', 'DELIVERED', 'DROPPED');--> statement-breakpoint
CREATE TYPE "public"."eco_role" AS ENUM('BRINGER', 'RECEIVER');--> statement-breakpoint
CREATE TYPE "public"."point_kind" AS ENUM('BRING', 'TAKE', 'BONUS', 'CORRECTION');--> statement-breakpoint
CREATE TABLE "catalog_version" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"status" "catalog_version_status" DEFAULT 'DRAFT' NOT NULL,
	"uploaded_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"activated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "category_setting" (
	"school_id" uuid NOT NULL,
	"category" "product_category" NOT NULL,
	"weekly_bring_quota" integer NOT NULL,
	"weekly_take_quota" integer NOT NULL,
	CONSTRAINT "category_setting_school_id_category_pk" PRIMARY KEY("school_id","category")
);
--> statement-breakpoint
CREATE TABLE "environmental_reference" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"catalog_version_id" uuid NOT NULL,
	"reference_code" text NOT NULL,
	"category" "product_category" NOT NULL,
	"name" text NOT NULL,
	"attributes" jsonb NOT NULL,
	"isbn" text,
	"co2_kg" numeric(12, 3) NOT NULL,
	"water_liter" numeric(12, 3) NOT NULL,
	"energy_kwh" numeric(12, 3) NOT NULL,
	"waste_kg" numeric(12, 3) NOT NULL,
	"search_name" text GENERATED ALWAYS AS (lower(translate(name, 'ÇĞİIÖŞÜçğıöşü', 'CGIIOSUcgiosu'))) STORED NOT NULL,
	CONSTRAINT "environmental_reference_catalogVersionId_referenceCode_unique" UNIQUE("catalog_version_id","reference_code")
);
--> statement-breakpoint
CREATE TABLE "product_type_point_range" (
	"school_id" uuid NOT NULL,
	"reference_code" text NOT NULL,
	"bring_min" integer NOT NULL,
	"bring_max" integer NOT NULL,
	"take_min" integer NOT NULL,
	"take_max" integer NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_type_point_range_school_id_reference_code_pk" PRIMARY KEY("school_id","reference_code"),
	CONSTRAINT "point_range_valid" CHECK (0 <= "product_type_point_range"."bring_min" AND "product_type_point_range"."bring_min" <= "product_type_point_range"."bring_max" AND 0 <= "product_type_point_range"."take_min" AND "product_type_point_range"."take_min" <= "product_type_point_range"."take_max")
);
--> statement-breakpoint
CREATE TABLE "item_event" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"item_id" uuid NOT NULL,
	"type" "item_event_type" NOT NULL,
	"category" "product_category" NOT NULL,
	"student_id" uuid,
	"classroom_id" uuid,
	"academic_year_id" uuid NOT NULL,
	"actor_user_id" text NOT NULL,
	"reason" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_item" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"code" text NOT NULL,
	"school_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"category" "product_category" NOT NULL,
	"name" text NOT NULL,
	"attributes" jsonb NOT NULL,
	"reference_code" text NOT NULL,
	"catalog_version_id" uuid NOT NULL,
	"co2_kg" numeric(12, 3) NOT NULL,
	"water_liter" numeric(12, 3) NOT NULL,
	"energy_kwh" numeric(12, 3) NOT NULL,
	"waste_kg" numeric(12, 3) NOT NULL,
	"eco_edited" boolean DEFAULT false NOT NULL,
	"bring_points" integer NOT NULL,
	"take_points" integer NOT NULL,
	"point_range" jsonb NOT NULL,
	"status" "item_status" DEFAULT 'IN_CENTER' NOT NULL,
	"brought_by_student_id" uuid NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"label_printed_at" timestamp with time zone,
	CONSTRAINT "product_item_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "eco_ledger" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"student_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"classroom_id" uuid NOT NULL,
	"role" "eco_role" NOT NULL,
	"item_id" uuid NOT NULL,
	"co2_kg" numeric(12, 3) NOT NULL,
	"water_liter" numeric(12, 3) NOT NULL,
	"energy_kwh" numeric(12, 3) NOT NULL,
	"waste_kg" numeric(12, 3) NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "point_ledger" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"student_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"classroom_id" uuid NOT NULL,
	"kind" "point_kind" NOT NULL,
	"points" integer NOT NULL,
	"item_id" uuid,
	"actor_user_id" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "catalog_version" ADD CONSTRAINT "catalog_version_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_version" ADD CONSTRAINT "catalog_version_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_setting" ADD CONSTRAINT "category_setting_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environmental_reference" ADD CONSTRAINT "environmental_reference_catalog_version_id_catalog_version_id_fk" FOREIGN KEY ("catalog_version_id") REFERENCES "public"."catalog_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_type_point_range" ADD CONSTRAINT "product_type_point_range_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_type_point_range" ADD CONSTRAINT "product_type_point_range_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_event" ADD CONSTRAINT "item_event_item_id_product_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."product_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_event" ADD CONSTRAINT "item_event_student_id_student_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_event" ADD CONSTRAINT "item_event_classroom_id_classroom_id_fk" FOREIGN KEY ("classroom_id") REFERENCES "public"."classroom"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_event" ADD CONSTRAINT "item_event_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_event" ADD CONSTRAINT "item_event_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_item" ADD CONSTRAINT "product_item_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_item" ADD CONSTRAINT "product_item_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_item" ADD CONSTRAINT "product_item_brought_by_student_id_student_id_fk" FOREIGN KEY ("brought_by_student_id") REFERENCES "public"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_item" ADD CONSTRAINT "product_item_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eco_ledger" ADD CONSTRAINT "eco_ledger_student_id_student_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eco_ledger" ADD CONSTRAINT "eco_ledger_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eco_ledger" ADD CONSTRAINT "eco_ledger_classroom_id_classroom_id_fk" FOREIGN KEY ("classroom_id") REFERENCES "public"."classroom"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eco_ledger" ADD CONSTRAINT "eco_ledger_item_id_product_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."product_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "point_ledger" ADD CONSTRAINT "point_ledger_student_id_student_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "point_ledger" ADD CONSTRAINT "point_ledger_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "point_ledger" ADD CONSTRAINT "point_ledger_classroom_id_classroom_id_fk" FOREIGN KEY ("classroom_id") REFERENCES "public"."classroom"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "point_ledger" ADD CONSTRAINT "point_ledger_item_id_product_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."product_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "point_ledger" ADD CONSTRAINT "point_ledger_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "catalog_version_one_active_per_school" ON "catalog_version" USING btree ("school_id") WHERE "catalog_version"."status" = 'ACTIVE';--> statement-breakpoint
CREATE INDEX "environmental_reference_catalog_version_id_isbn_index" ON "environmental_reference" USING btree ("catalog_version_id","isbn");--> statement-breakpoint
CREATE INDEX "environmental_reference_search_name_index" ON "environmental_reference" USING gin ("search_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "item_event_student_id_type_category_at_index" ON "item_event" USING btree ("student_id","type","category","at");--> statement-breakpoint
CREATE INDEX "item_event_item_id_index" ON "item_event" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "product_item_status_category_index" ON "product_item" USING btree ("status","category");--> statement-breakpoint
CREATE INDEX "product_item_brought_by_student_id_index" ON "product_item" USING btree ("brought_by_student_id");--> statement-breakpoint
CREATE INDEX "product_item_created_at_index" ON "product_item" USING btree ("created_at") WHERE "product_item"."label_printed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "eco_ledger_academic_year_id_student_id_index" ON "eco_ledger" USING btree ("academic_year_id","student_id");--> statement-breakpoint
CREATE INDEX "eco_ledger_academic_year_id_role_index" ON "eco_ledger" USING btree ("academic_year_id","role");--> statement-breakpoint
CREATE INDEX "point_ledger_academic_year_id_student_id_index" ON "point_ledger" USING btree ("academic_year_id","student_id");--> statement-breakpoint
CREATE INDEX "point_ledger_academic_year_id_classroom_id_index" ON "point_ledger" USING btree ("academic_year_id","classroom_id");