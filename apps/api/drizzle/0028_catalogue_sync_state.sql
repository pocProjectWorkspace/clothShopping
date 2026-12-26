CREATE TABLE "catalogue_sync_state" (
	"product_id" uuid PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"emitted_at" timestamp with time zone NOT NULL,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "catalogue_sync_state" ADD CONSTRAINT "catalogue_sync_state_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;