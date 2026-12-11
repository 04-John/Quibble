CREATE TABLE "audit_peers" (
	"wallet" text NOT NULL,
	"created_at" integer NOT NULL,
	"tx_hash" text NOT NULL,
	"leg_order" integer NOT NULL,
	"data" jsonb NOT NULL,
	CONSTRAINT "audit_peers_wallet_created_at_tx_hash_leg_order_pk" PRIMARY KEY("wallet","created_at","tx_hash","leg_order")
);
