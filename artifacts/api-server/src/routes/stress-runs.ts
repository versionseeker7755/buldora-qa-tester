import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { stressRunsTable, testSuitesTable } from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";
import { executeStressRun } from "../lib/stress-runner";

const router: IRouter = Router();

router.post("/test-suites/:id/stress", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [suite] = await db.select().from(testSuitesTable).where(eq(testSuitesTable.id, id));
  if (!suite) return res.status(404).json({ error: "Suite not found" });

  const concurrency = parseInt(req.body?.concurrency ?? "20");

  const [run] = await db.insert(stressRunsTable).values({
    suiteId: id,
    suiteName: suite.name,
    targetUrl: suite.targetUrl,
    concurrency: isNaN(concurrency) ? 20 : concurrency,
    status: "pending",
  }).returning();

  setImmediate(() => {
    executeStressRun(run.id).catch((err) => {
      req.log?.error({ err, stressRunId: run.id }, "Stress run failed in background");
    });
  });

  res.status(202).json(run);
});

router.get("/stress-runs", async (req, res) => {
  const suiteId = req.query.suiteId ? parseInt(req.query.suiteId as string) : undefined;
  const limit = req.query.limit ? parseInt(req.query.limit as string) : 50;

  const query = db.select().from(stressRunsTable).orderBy(desc(stressRunsTable.createdAt)).limit(limit);
  const runs = suiteId
    ? await db.select().from(stressRunsTable).where(eq(stressRunsTable.suiteId, suiteId)).orderBy(desc(stressRunsTable.createdAt)).limit(limit)
    : await query;

  res.json(runs);
});

router.get("/stress-runs/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [run] = await db.select().from(stressRunsTable).where(eq(stressRunsTable.id, id));
  if (!run) return res.status(404).json({ error: "Not found" });

  res.json(run);
});

export default router;
