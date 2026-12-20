ALTER TABLE "users" DROP CONSTRAINT "users_phone_e164";--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "phone" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "markets" ADD COLUMN "address_rules" jsonb DEFAULT '{"regionLabel":"State","regions":[],"areaRequired":false,"postalCode":{"required":false}}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_phone_e164" CHECK ("users"."phone" IS NULL OR "users"."phone" ~ '^\+[1-9][0-9]{7,14}$');