import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { stressRunsTable, testSuitesTable } from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";
import { executeStressRun } from "../lib/stress-runner";
import { requireKey } from "../middlewares/require-key";
import { isAllowedTarget, ALLOWED_SITE_ORIGIN } from "../lib/allowed-target";
import { tryAcquireRunSlot, releaseRunSlot, scheduleRun, runKey } from "../lib/run-coordinator";
import { markStressRunEnded } from "../lib/run-status";

const MAX_CONCURRENCY = 20;

const router: IRouter = Router();

router.post("/test-suites/:id/stress", requireKey, async (req, res) => {
  const id = parseInt(String(req.params.id));
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [suite] = await db.select().from(testSuitesTable).where(eq(testSuitesTable.id, id));
  if (!suite) return res.status(404).json({ error: "Suite not found" });
  if (!isAllowedTarget(suite.targetUrl)) {
    return res.status(400).json({ error: `Target URL must be on ${ALLOWED_SITE_ORIGIN}` });
  }

  const requested = parseInt(String(req.body?.concurrency ?? "20"), 10);
  const concurrency = Math.min(Math.max(isNaN(requested) ? 20 : requested, 1), MAX_CONCURRENCY);

  if (!tryAcquireRunSlot()) return res.status(409).json({ error: "A run is already in progress" });

  try {
    const [run] = await db.insert(stressRunsTable).values({
      suiteId: id,
      suiteName: suite.name,
      targetUrl: suite.targetUrl,
      concurrency,
      status: "pending",
    }).returning();

    scheduleRun(
      runKey("stress", run.id),
      () => executeStressRun(run.id),
      () => markStressRunEnded(run.id),
      () => markStressRunEnded(run.id),
    );

    return res.status(202).json(run);
  } catch (err) {
    releaseRunSlot();
    throw err;
  }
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
