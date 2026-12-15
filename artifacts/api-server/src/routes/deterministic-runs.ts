import { Router, type IRouter } from "express";
import { createReadStream, existsSync } from "fs";
import { db } from "@workspace/db";
import { deterministicRunsTable, deterministicResultsTable } from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";
import { runJestTests } from "../lib/jest-runner";
import { runCypressTests } from "../lib/cypress-runner";
import { requireKey } from "../middlewares/require-key";
import { tryAcquireRunSlot, releaseRunSlot, scheduleRun, runKey } from "../lib/run-coordinator";
import { markDeterministicRunEnded } from "../lib/run-status";

const SCREENSHOT_DIR = "/tmp/deterministic-screenshots";

const router: IRouter = Router();

const SUITE_LABELS: Record<string, Record<string, string>> = {
  jest: {
    navigation: "Navigation Map",
    "input-abuse": "Input Abuse Testing",
    "state-breakers": "State Breakers",
  },
  cypress: {
    navigation: "Navigation Map",
    "input-abuse": "Input Abuse Testing",
    "state-breakers": "State Breakers",
  },
};

router.get("/deterministic-runs", async (req, res) => {
  const { runnerType, category } = req.query as Record<string, string>;
  let query = db
    .select()
    .from(deterministicRunsTable)
    .orderBy(desc(deterministicRunsTable.createdAt))
    .limit(50);

  const rows = await query;
  const filtered = rows.filter((r) => {
    if (runnerType && r.runnerType !== runnerType) return false;
    if (category && r.category !== category) return false;
    return true;
  });

  res.json(filtered);
});

router.get("/deterministic-runs/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [run] = await db
    .select()
    .from(deterministicRunsTable)
    .where(eq(deterministicRunsTable.id, id));

  if (!run) return res.status(404).json({ error: "Not found" });

  const results = await db
    .select()
    .from(deterministicResultsTable)
    .where(eq(deterministicResultsTable.runId, id));

  res.json({ ...run, results });
});

router.get("/deterministic-screenshots/:filename", (req, res) => {
  const { filename } = req.params;
  if (!/^\d+\.png$/.test(filename)) return res.status(400).json({ error: "Invalid filename" });
  const filePath = `${SCREENSHOT_DIR}/${filename}`;
  if (!existsSync(filePath)) return res.status(404).json({ error: "Screenshot not found" });
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=86400");
  createReadStream(filePath).pipe(res);
});

router.post("/deterministic-runs", requireKey, async (req, res) => {
  const { runnerType, category } = req.body ?? {};

  if (!runnerType || !category) {
    return res.status(400).json({ error: "runnerType and category are required" });
  }
  if (!["jest", "cypress"].includes(runnerType)) {
    return res.status(400).json({ error: "runnerType must be 'jest' or 'cypress'" });
  }
  const validCategories = ["navigation", "input-abuse", "state-breakers"];
  if (!validCategories.includes(category)) {
    return res.status(400).json({ error: `category must be one of: ${validCategories.join(", ")}` });
  }

  const label = SUITE_LABELS[runnerType]?.[category] ?? category;

  if (!tryAcquireRunSlot()) return res.status(409).json({ error: "A run is already in progress" });

  try {
    const [run] = await db.insert(deterministicRunsTable).values({
      runnerType,
      category,
      label,
      status: "pending",
    }).returning();

    scheduleRun(
      runKey("deterministic", run.id),
      () => (runnerType === "jest" ? runJestTests(run.id, category) : runCypressTests(run.id, category)),
      () => markDeterministicRunEnded(run.id),
      () => markDeterministicRunEnded(run.id),
    );

    return res.status(202).json({ runId: run.id, runnerType, category, label });
  } catch (err) {
    releaseRunSlot();
    throw err;
  }
});

export default router;
