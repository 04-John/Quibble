CREATE TABLE "index_token_bands" (
	"date" date NOT NULL,
	"mint" text NOT NULL,
	"band" text NOT NULL,
	"trade_count" integer NOT NULL,
	"median_total_pct" numeric NOT NULL,
	CONSTRAINT "index_token_bands_date_mint_band_pk" PRIMARY KEY("date","mint","band")
);
