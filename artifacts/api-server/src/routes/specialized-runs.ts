import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { testSuitesTable, testCasesTable, testRunsTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { PRESETS, getPreset } from "../lib/specialized-presets";
import { executeTestRun } from "../lib/playwright-runner";

const router: IRouter = Router();

// List all presets (for the frontend to know what's available)
router.get("/specialized-presets", (_req, res) => {
  res.json(PRESETS.map(({ testCases: _, ...p }) => p));
});

// Trigger a specialized run from a preset
router.post("/specialized-runs", async (req, res) => {
  const { presetId } = req.body ?? {};
  if (!presetId) return res.status(400).json({ error: "presetId is required" });

  const preset = getPreset(presetId);
  if (!preset) return res.status(404).json({ error: `Preset "${presetId}" not found` });

  // Create a dedicated test suite for this preset run
  const [suite] = await db.insert(testSuitesTable).values({
    name: `[Specialized] ${preset.name}`,
    description: preset.description,
    targetUrl: "https://buldorainvest.com",
  }).returning();

  // Insert all test cases
  for (let i = 0; i < preset.testCases.length; i++) {
    await db.insert(testCasesTable).values({
      suiteId: suite.id,
      name: preset.testCases[i].name,
      steps: preset.testCases[i].steps,
      order: i + 1,
    });
  }

  // Create the run record
  const [run] = await db.insert(testRunsTable).values({
    suiteId: suite.id,
    suiteName: suite.name,
    status: "pending",
  }).returning();

  // Fire and forget
  setImmediate(() => {
    executeTestRun(run.id, suite.id).catch((err) => {
      req.log?.error({ err, runId: run.id }, "Specialized run failed in background");
    });
  });

  res.status(202).json({ runId: run.id, suiteId: suite.id, presetId, presetName: preset.name });
});

export default router;
