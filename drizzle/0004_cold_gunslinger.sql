ALTER TABLE "audit_jobs" ADD COLUMN "client" text;--> statement-breakpoint
CREATE INDEX "audit_jobs_client_idx" ON "audit_jobs" USING btree ("client","started_at");