import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  testRunsTable,
  testCaseResultsTable,
  testCasesTable,
  testSuitesTable,
} from "@workspace/db/schema";
import { eq, desc, and } from "drizzle-orm";

const router: IRouter = Router();

router.get("/test-runs", async (req, res) => {
  const suiteId = req.query.suiteId ? parseInt(req.query.suiteId as string) : undefined;
  const limit = req.query.limit ? parseInt(req.query.limit as string) : 50;

  let query = db
    .select({
      id: testRunsTable.id,
      suiteId: testRunsTable.suiteId,
      suiteName: testSuitesTable.name,
      status: testRunsTable.status,
      passedCount: testRunsTable.passedCount,
      failedCount: testRunsTable.failedCount,
      totalCount: testRunsTable.totalCount,
      durationMs: testRunsTable.durationMs,
      startedAt: testRunsTable.startedAt,
      completedAt: testRunsTable.completedAt,
      createdAt: testRunsTable.createdAt,
    })
    .from(testRunsTable)
    .innerJoin(testSuitesTable, eq(testRunsTable.suiteId, testSuitesTable.id))
    .orderBy(desc(testRunsTable.createdAt))
    .limit(limit);

  const runs = suiteId
    ? await db
        .select({
          id: testRunsTable.id,
          suiteId: testRunsTable.suiteId,
          suiteName: testSuitesTable.name,
          status: testRunsTable.status,
          passedCount: testRunsTable.passedCount,
          failedCount: testRunsTable.failedCount,
          totalCount: testRunsTable.totalCount,
          durationMs: testRunsTable.durationMs,
          startedAt: testRunsTable.startedAt,
          completedAt: testRunsTable.completedAt,
          createdAt: testRunsTable.createdAt,
        })
        .from(testRunsTable)
        .innerJoin(testSuitesTable, eq(testRunsTable.suiteId, testSuitesTable.id))
        .where(eq(testRunsTable.suiteId, suiteId))
        .orderBy(desc(testRunsTable.createdAt))
        .limit(limit)
    : await query;

  res.json(runs);
});

router.get("/test-runs/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [run] = await db
    .select({
      id: testRunsTable.id,
      suiteId: testRunsTable.suiteId,
      suiteName: testSuitesTable.name,
      status: testRunsTable.status,
      passedCount: testRunsTable.passedCount,
      failedCount: testRunsTable.failedCount,
      totalCount: testRunsTable.totalCount,
      durationMs: testRunsTable.durationMs,
      startedAt: testRunsTable.startedAt,
      completedAt: testRunsTable.completedAt,
      createdAt: testRunsTable.createdAt,
    })
    .from(testRunsTable)
    .innerJoin(testSuitesTable, eq(testRunsTable.suiteId, testSuitesTable.id))
    .where(eq(testRunsTable.id, id));

  if (!run) return res.status(404).json({ error: "Not found" });

  const rawResults = await db
    .select({
      id: testCaseResultsTable.id,
      runId: testCaseResultsTable.runId,
      testCaseId: testCaseResultsTable.testCaseId,
      testCaseName: testCasesTable.name,
      status: testCaseResultsTable.status,
      durationMs: testCaseResultsTable.durationMs,
      errorMessage: testCaseResultsTable.errorMessage,
      screenshotPath: testCaseResultsTable.screenshotPath,
      logs: testCaseResultsTable.logs,
      consoleLogs: testCaseResultsTable.consoleLogs,
      pageErrors: testCaseResultsTable.pageErrors,
      stepsCompleted: testCaseResultsTable.stepsCompleted,
      stepsFailed: testCaseResultsTable.stepsFailed,
      completedAt: testCaseResultsTable.completedAt,
    })
    .from(testCaseResultsTable)
    .innerJoin(testCasesTable, eq(testCaseResultsTable.testCaseId, testCasesTable.id))
    .where(eq(testCaseResultsTable.runId, id));

  res.json({ ...run, results: rawResults });
});

export default router;
