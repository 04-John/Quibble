CREATE TABLE "audit_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"wallet" text NOT NULL,
	"status" text NOT NULL,
	"progress" jsonb NOT NULL,
	"started_at" integer NOT NULL,
	"updated_at" integer NOT NULL,
	"audit_created_at" integer,
	"error" jsonb,
	"timings" jsonb
);
--> statement-breakpoint
CREATE INDEX "audit_jobs_wallet_idx" ON "audit_jobs" USING btree ("wallet","started_at");