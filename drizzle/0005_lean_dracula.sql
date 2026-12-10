CREATE TABLE "pool_ranges" (
	"pool_id" integer NOT NULL,
	"from_ts" integer NOT NULL,
	"to_ts" integer NOT NULL,
	"fetched_at" integer NOT NULL,
	CONSTRAINT "pool_ranges_pool_id_from_ts_to_ts_fetched_at_pk" PRIMARY KEY("pool_id","from_ts","to_ts","fetched_at")
);
--> statement-breakpoint
ALTER TABLE "audit_jobs" ADD COLUMN "runs" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_jobs" ADD COLUMN "lease_until" integer;--> statement-breakpoint
ALTER TABLE "audit_jobs" ADD COLUMN "state" jsonb;