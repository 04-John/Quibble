CREATE TYPE "public"."fee_source" AS ENUM('pool', 'name', 'onchain', 'program-fixed', 'default', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."side" AS ENUM('buy', 'sell');--> statement-breakpoint
CREATE TABLE "api_calls" (
	"day" date NOT NULL,
	"source" text NOT NULL,
	"endpoint" text NOT NULL,
	"status" smallint NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "api_calls_day_source_endpoint_status_pk" PRIMARY KEY("day","source","endpoint","status")
);
--> statement-breakpoint
CREATE TABLE "audits" (
	"wallet" text NOT NULL,
	"created_at" integer NOT NULL,
	"window_start" integer NOT NULL,
	"window_end" integer NOT NULL,
	"summary" jsonb NOT NULL,
	"legs" jsonb NOT NULL,
	CONSTRAINT "audits_wallet_created_at_pk" PRIMARY KEY("wallet","created_at")
);
--> statement-breakpoint
CREATE TABLE "collector_runs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "collector_runs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"started_at" integer NOT NULL,
	"finished_at" integer,
	"trigger" text NOT NULL,
	"pools_run" integer DEFAULT 0 NOT NULL,
	"trades_inserted" integer DEFAULT 0 NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL,
	"errors" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "collector_state" (
	"pool_address" text PRIMARY KEY NOT NULL,
	"last_timestamp" integer,
	"last_run_at" integer,
	"last_error" text
);
--> statement-breakpoint
CREATE TABLE "index_daily" (
	"date" date NOT NULL,
	"group_type" text NOT NULL,
	"group_value" text NOT NULL,
	"median_unexplained_pct" numeric,
	"trade_count" integer NOT NULL,
	CONSTRAINT "index_daily_date_group_type_group_value_pk" PRIMARY KEY("date","group_type","group_value")
);
--> statement-breakpoint
CREATE TABLE "pool_fits" (
	"pool_address" text NOT NULL,
	"hour" integer NOT NULL,
	"slope_k" numeric,
	"trade_count" integer NOT NULL,
	"median_trade_size_usd" numeric,
	CONSTRAINT "pool_fits_pool_address_hour_pk" PRIMARY KEY("pool_address","hour")
);
--> statement-breakpoint
CREATE TABLE "pools" (
	"address" text PRIMARY KEY NOT NULL,
	"id" integer GENERATED ALWAYS AS IDENTITY (sequence name "pools_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"dex" text NOT NULL,
	"name" text,
	"base_mint" text NOT NULL,
	"quote_mint" text NOT NULL,
	"fee_pct" numeric,
	"fee_source" "fee_source" DEFAULT 'unknown' NOT NULL,
	"fee_is_lower_bound" boolean DEFAULT false NOT NULL,
	"reserve_usd" numeric,
	"tracked" boolean DEFAULT false NOT NULL,
	"tier" smallint,
	"poll_minutes" smallint,
	"updated_at" integer NOT NULL,
	CONSTRAINT "pools_id_unique" UNIQUE("id")
);
--> statement-breakpoint
CREATE TABLE "tokens" (
	"mint" text PRIMARY KEY NOT NULL,
	"symbol" text,
	"name" text,
	"image" text,
	"decimals" smallint
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"pool_id" integer NOT NULL,
	"timestamp" integer NOT NULL,
	"tx_hash" "bytea" NOT NULL,
	"side" "side" NOT NULL,
	"base_amount" numeric NOT NULL,
	"quote_amount" numeric NOT NULL,
	"block_number" bigint NOT NULL,
	"sender" "bytea" NOT NULL,
	"price_quote" numeric NOT NULL,
	"volume_usd" numeric NOT NULL,
	CONSTRAINT "trades_pool_id_timestamp_tx_hash_side_base_amount_pk" PRIMARY KEY("pool_id","timestamp","tx_hash","side","base_amount")
);
--> statement-breakpoint
CREATE INDEX "collector_state_last_run_idx" ON "collector_state" USING btree ("last_run_at");