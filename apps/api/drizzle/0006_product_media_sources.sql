ALTER TABLE "product_media" ADD COLUMN "width" integer;--> statement-breakpoint
ALTER TABLE "product_media" ADD COLUMN "height" integer;--> statement-breakpoint
ALTER TABLE "product_media" ADD COLUMN "sources" jsonb DEFAULT '[]'::jsonb NOT NULL;