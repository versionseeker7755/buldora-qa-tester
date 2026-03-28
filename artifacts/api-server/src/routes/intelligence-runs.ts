import { Router, type IRouter } from "express";
import { createReadStream, existsSync } from "fs";
import { db } from "@workspace/db";
import {
  intelligenceRunsTable,
  intelligenceResultsTable,
  testMemoryTable,
} from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";
import { runIntelligenceLoop, cancelIntelligenceRun } from "../lib/intelligence-runner";

const router: IRouter = Router();
const SCREENSHOT_DIR = "/tmp/intelligence-screenshots";

// ── List runs ──────────────────────────────────────────────────────────────
router.get("/intelligence-runs", async (_req, res) => {
  const runs = await db
    .select()
    .from(intelligenceRunsTable)
    .orderBy(desc(intelligenceRunsTable.createdAt))
    .limit(30);
  res.json(runs);
});

// ── Run detail ─────────────────────────────────────────────────────────────
router.get("/intelligence-runs/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [run] = await db
    .select()
    .from(intelligenceRunsTable)
    .where(eq(intelligenceRunsTable.id, id));

  if (!run) return res.status(404).json({ error: "Not found" });

  const results = await db
    .select()
    .from(intelligenceResultsTable)
    .where(eq(intelligenceResultsTable.runId, id))
    .orderBy(intelligenceResultsTable.iterationNum);

  res.json({ ...run, results });
});

// ── Start run ──────────────────────────────────────────────────────────────
router.post("/intelligence-runs", async (req, res) => {
  const maxIterations = Math.min(Math.max(Number(req.body?.maxIterations) || 10, 3), 50);

  const [run] = await db
    .insert(intelligenceRunsTable)
    .values({ status: "pending", maxIterations, model: "claude-haiku-4-5" })
    .returning();

  // Fire-and-forget
  setImmediate(() => runIntelligenceLoop(run.id, maxIterations));

  res.status(202).json({ runId: run.id, maxIterations });
});

// ── Cancel run ─────────────────────────────────────────────────────────────
router.post("/intelligence-runs/:id/cancel", async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  cancelIntelligenceRun(id);
  await db
    .update(intelligenceRunsTable)
    .set({ status: "cancelled", completedAt: new Date() })
    .where(eq(intelligenceRunsTable.id, id));
  res.json({ ok: true });
});

// ── Test memory ────────────────────────────────────────────────────────────
router.get("/test-memory", async (_req, res) => {
  const rows = await db
    .select()
    .from(testMemoryTable)
    .orderBy(desc(testMemoryTable.timesVisited));
  res.json(rows);
});

// ── Intelligence screenshots ───────────────────────────────────────────────
router.get("/intelligence-screenshots/:filename", (req, res) => {
  const { filename } = req.params;
  if (!/^\d+\.png$/.test(filename)) return res.status(400).json({ error: "Invalid filename" });
  const filePath = `${SCREENSHOT_DIR}/${filename}`;
  if (!existsSync(filePath)) return res.status(404).json({ error: "Screenshot not found" });
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=86400");
  createReadStream(filePath).pipe(res);
});

export default router;
