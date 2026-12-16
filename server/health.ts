import type { Express } from "express";
import { sql } from "drizzle-orm";

export function registerHealthRoutes(app: Express): void {
  app.get("/health/live", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.get("/health/ready", async (_req, res) => {
    try {
      const { db } = await import("./db");
      await db.execute(sql`SELECT 1`);
      res.status(200).json({ status: "ok" });
    } catch (error) {
      console.error("[health] database check failed:", error instanceof Error ? error.message : "unavailable");
      res.status(503).json({ status: "unavailable" });
    }
  });
}
