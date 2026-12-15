import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  testSuitesTable,
  testCasesTable,
  testRunsTable,
  insertTestSuiteSchema,
} from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";
import { executeTestRun } from "../lib/playwright-runner";
import { requireKey } from "../middlewares/require-key";
import { isAllowedTarget, ALLOWED_SITE_ORIGIN } from "../lib/allowed-target";
import { tryAcquireRunSlot, releaseRunSlot, scheduleRun, runKey } from "../lib/run-coordinator";
import { markTestRunEnded } from "../lib/run-status";
import { z } from "zod";

const router: IRouter = Router();

router.get("/test-suites", async (req, res) => {
  const suites = await db.select().from(testSuitesTable).orderBy(desc(testSuitesTable.createdAt));
  const result = await Promise.all(
    suites.map(async (suite) => {
      const cases = await db.select().from(testCasesTable).where(eq(testCasesTable.suiteId, suite.id)).orderBy(testCasesTable.order);
      return { ...suite, testCases: cases };
    })
  );
  res.json(result);
});

router.get("/test-suites/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [suite] = await db.select().from(testSuitesTable).where(eq(testSuitesTable.id, id));
  if (!suite) return res.status(404).json({ error: "Not found" });

  const cases = await db.select().from(testCasesTable).where(eq(testCasesTable.suiteId, id)).orderBy(testCasesTable.order);
  res.json({ ...suite, testCases: cases });
});

const createSuiteSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().nullable(),
  targetUrl: z.string().url(),
  testCases: z.array(z.object({
    name: z.string().min(1),
    steps: z.string().min(1),
    order: z.number().int().default(0),
  })),
});

router.post("/test-suites", requireKey, async (req, res) => {
  const parsed = createSuiteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  if (!isAllowedTarget(parsed.data.targetUrl)) {
    return res.status(400).json({ error: `Target URL must be on ${ALLOWED_SITE_ORIGIN}` });
  }

  const { testCases, ...suiteData } = parsed.data;

  const [suite] = await db.insert(testSuitesTable).values({
    name: suiteData.name,
    description: suiteData.description ?? null,
    targetUrl: suiteData.targetUrl,
  }).returning();

  const cases = testCases.length > 0
    ? await db.insert(testCasesTable).values(
        testCases.map((tc) => ({ ...tc, suiteId: suite.id }))
      ).returning()
    : [];

  res.status(201).json({ ...suite, testCases: cases });
});

router.delete("/test-suites/:id", requireKey, async (req, res) => {
  const id = parseInt(String(req.params.id));
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  await db.delete(testSuitesTable).where(eq(testSuitesTable.id, id));
  res.status(204).end();
});

router.post("/test-suites/:id/run", requireKey, async (req, res) => {
  const id = parseInt(String(req.params.id));
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [suite] = await db.select().from(testSuitesTable).where(eq(testSuitesTable.id, id));
  if (!suite) return res.status(404).json({ error: "Not found" });
  if (!isAllowedTarget(suite.targetUrl)) {
    return res.status(400).json({ error: `Target URL must be on ${ALLOWED_SITE_ORIGIN}` });
  }

  if (!tryAcquireRunSlot()) return res.status(409).json({ error: "A run is already in progress" });

  try {
    const cases = await db.select().from(testCasesTable).where(eq(testCasesTable.suiteId, id));

    const [run] = await db.insert(testRunsTable).values({
      suiteId: id,
      suiteName: suite.name,
      status: "pending",
      totalCount: cases.length,
    }).returning();

    scheduleRun(
      runKey("test", run.id),
      () => executeTestRun(run.id, id),
      () => markTestRunEnded(run.id),
      () => markTestRunEnded(run.id),
    );

    return res.status(202).json({ ...run, suiteName: suite.name });
  } catch (err) {
    releaseRunSlot();
    throw err;
  }
});

export default router;
