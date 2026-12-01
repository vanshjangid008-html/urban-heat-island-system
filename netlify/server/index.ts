// Netlify port of the Flask API in app.py (/api/telemetry and /api/report_hotspot).
// Flask can't run on Netlify, so the simulated sensor network is computed per
// request instead of by a background thread, and field reports are persisted
// in Netlify Database instead of an in-memory list.
import type { Config, Context } from "@netlify/server";
import { desc } from "drizzle-orm";
import { db } from "../../db/index.ts";
import { hotspotReports } from "../../db/schema.ts";

const NODES = [
  { id: "NODE-01", zone: "Industrial District", baseTemp: 38.5, baseAqi: 165 },
  { id: "NODE-02", zone: "Downtown Core", baseTemp: 37.2, baseAqi: 140 },
  { id: "NODE-03", zone: "Central Park", baseTemp: 29.4, baseAqi: 55 },
  { id: "NODE-04", zone: "Highway Junction", baseTemp: 39.1, baseAqi: 185 },
  { id: "NODE-05", zone: "Residential North", baseTemp: 32.0, baseAqi: 80 },
  { id: "NODE-06", zone: "Tech Hub", baseTemp: 34.8, baseAqi: 110 },
];

const CYCLE_SECONDS = 3;

const uniform = (min: number, max: number) => min + Math.random() * (max - min);
const round = (n: number, digits: number) => Number(n.toFixed(digits));

// Same fault-tolerant validation filter as app.py
const isValidPayload = (temp: number, hum: number, aqi: number) =>
  temp >= -10 && temp <= 65 && hum >= 0 && hum <= 100 && aqi >= 0 && aqi <= 1000;

function telemetryNodes() {
  const cycle = Math.floor(Date.now() / 1000 / CYCLE_SECONDS);
  const nodes = [];
  for (const node of NODES) {
    const temp = round(node.baseTemp + uniform(-0.8, 1.2), 2);
    const hum = round(uniform(35, 65), 2);
    const aqi = round(node.baseAqi + uniform(-10, 15), 1);
    if (!isValidPayload(temp, hum, aqi)) continue;
    // Fault simulation: NODE-04 drops power every 5th cycle
    const offline = node.id === "NODE-04" && cycle % 5 === 0;
    nodes.push({
      node_id: node.id,
      zone: node.zone,
      temperature: temp,
      aqi,
      status: offline ? "OFFLINE (FAILOVER)" : "ONLINE",
    });
  }
  return nodes;
}

const formatTimestamp = (d: Date) => `${d.toISOString().slice(11, 19)} UTC`;

const field = (value: unknown, fallback: string) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, 200) : fallback;

export default async (req: Request, _context: Context) => {
  const { pathname } = new URL(req.url);

  if (pathname === "/api/telemetry" && req.method === "GET") {
    // Last 5 reports, oldest first (matches memory_reports[-5:] in app.py)
    // Sensor data is still served if the report store is unavailable.
    let reports: { zone: string; issue: string; action: string; timestamp: string }[] = [];
    try {
      const rows = await db.select().from(hotspotReports).orderBy(desc(hotspotReports.id)).limit(5);
      reports = rows.reverse().map((r) => ({
        zone: r.zone,
        issue: r.issue,
        action: r.action,
        timestamp: formatTimestamp(r.createdAt),
      }));
    } catch (error) {
      console.error("Failed to load hotspot reports", error);
    }
    return Response.json({ nodes: telemetryNodes(), reports });
  }

  if (pathname === "/api/report_hotspot" && req.method === "POST") {
    let data: Record<string, unknown> = {};
    try {
      data = (await req.json()) ?? {};
    } catch {
      return Response.json({ status: "error", message: "Invalid JSON body" }, { status: 400 });
    }
    const [row] = await db
      .insert(hotspotReports)
      .values({
        zone: field(data.zone, "Unknown"),
        issue: field(data.issue, "High Asphalt Heat"),
        action: field(data.action, "Deploy Mobile Mist"),
      })
      .returning();
    const report = {
      zone: row.zone,
      issue: row.issue,
      action: row.action,
      timestamp: formatTimestamp(row.createdAt),
    };
    return Response.json({ status: "success", report });
  }

  return Response.json({ status: "error", message: "Not found" }, { status: 404 });
};

export const config: Config = { path: "/api/*" };
