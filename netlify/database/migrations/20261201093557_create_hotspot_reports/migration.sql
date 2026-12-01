CREATE TABLE "hotspot_reports" (
	"id" serial PRIMARY KEY,
	"zone" text NOT NULL,
	"issue" text NOT NULL,
	"action" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
