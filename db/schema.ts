import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// Field reports submitted from the "Mobile Hotspot Mitigation App" panel.
export const hotspotReports = pgTable("hotspot_reports", {
  id: serial().primaryKey(),
  zone: text().notNull(),
  issue: text().notNull(),
  action: text().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
