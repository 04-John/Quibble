CREATE TABLE "index_tokens" (
	"date" date NOT NULL,
	"mint" text NOT NULL,
	"symbol" text,
	"main_dex" text,
	"pools" integer NOT NULL,
	"trade_count" integer NOT NULL,
	"median_total_pct" numeric,
	"median_unexplained_pct" numeric,
	"p90_unexplained_pct" numeric,
	"share_c_or_worse" numeric,
	"high_share" numeric,
	CONSTRAINT "index_tokens_date_mint_pk" PRIMARY KEY("date","mint")
);
--> statement-breakpoint
ALTER TABLE "index_daily" ADD COLUMN "median_total_pct" numeric;--> statement-breakpoint
ALTER TABLE "index_daily" ADD COLUMN "p90_unexplained_pct" numeric;--> statement-breakpoint
ALTER TABLE "index_daily" ADD COLUMN "share_c_or_worse" numeric;--> statement-breakpoint
ALTER TABLE "index_daily" ADD COLUMN "high_share" numeric;--> statement-breakpoint
ALTER TABLE "index_daily" ADD COLUMN "pools" integer;