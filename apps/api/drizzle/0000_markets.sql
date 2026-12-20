CREATE TYPE "public"."tax_kind" AS ENUM('gst', 'vat');--> statement-breakpoint
CREATE TABLE "markets" (
	"code" char(2) PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"currency" char(3) NOT NULL,
	"locale" text NOT NULL,
	"tax_kind" "tax_kind" NOT NULL,
	"tax_slabs" jsonb NOT NULL,
	"store_tax_id" text,
	"free_delivery_threshold" bigint NOT NULL,
	"delivery_fee" bigint NOT NULL,
	"return_window_days" integer NOT NULL,
	"cod_available" boolean DEFAULT true NOT NULL,
	"delivery_days_min" integer NOT NULL,
	"delivery_days_max" integer NOT NULL,
	"default_location" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
