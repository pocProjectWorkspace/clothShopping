CREATE TABLE "courier_handovers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"courier" text NOT NULL,
	"parcel_count" integer NOT NULL,
	"handed_by" uuid NOT NULL,
	"handed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "handover_id" uuid;--> statement-breakpoint
ALTER TABLE "courier_handovers" ADD CONSTRAINT "courier_handovers_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_handovers" ADD CONSTRAINT "courier_handovers_handed_by_users_id_fk" FOREIGN KEY ("handed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "courier_handovers_warehouse_idx" ON "courier_handovers" USING btree ("warehouse_id","handed_at");--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_handover_id_courier_handovers_id_fk" FOREIGN KEY ("handover_id") REFERENCES "public"."courier_handovers"("id") ON DELETE no action ON UPDATE no action;