ALTER TABLE "markets" ADD COLUMN "cod_max_order_value" bigint;--> statement-breakpoint
ALTER TABLE "markets" ADD COLUMN "cod_excluded_locations" jsonb DEFAULT '[]'::jsonb NOT NULL;