import { db } from "@workspace/db";
import {
  testRunsTable,
  testCaseResultsTable,
  testCasesTable,
  testSuitesTable,
} from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { logger } from "./logger";
import { launchBrowser, stopXvfb } from "./browser-launch";
import { executeSteps } from "./execute-steps";
import { isAllowedTarget } from "./allowed-target";
import { isRunTimedOut, runKey } from "./run-coordinator";
import type { Browser } from "playwright";
import type { ChildProcess } from "node:child_process";

export async function executeTestRun(runId: number, suiteId: number): Promise<void> {
  const startTime = Date.now();
  const key = runKey("test", runId);

  await db.update(testRunsTable).set({
    status: "running",
    startedAt: new Date(),
  }).where(eq(testRunsTable.id, runId));

  const testCases = await db.select()
    .from(testCasesTable)
    .where(eq(testCasesTable.suiteId, suiteId))
    .orderBy(testCasesTable.order);

  const [suite] = await db.select().from(testSuitesTable).where(eq(testSuitesTable.id, suiteId));
  const targetUrl = suite?.targetUrl ?? "";
  if (!isAllowedTarget(targetUrl)) {
    logger.warn({ runId, targetUrl }, "Blocked run: target must be on https://buldorainvest.com");
    await db.update(testRunsTable).set({
      status: "error",
      completedAt: new Date(),
    }).where(eq(testRunsTable.id, runId));
    return;
  }
  // Strip trailing slash for clean URL concatenation
  const baseUrl = new URL(targetUrl).origin;

  let passedCount = 0;
  let failedCount = 0;
  let browser: Browser | null = null;
  let xvfbProc: ChildProcess | null = null;
  const displayNum = 99 + (runId % 100);

  try {
    const launched = await launchBrowser(displayNum, `run-${runId}`, key);
    browser = launched.browser;
    xvfbProc = launched.xvfbProc;
    logger.info({ runId, headless: launched.headless }, "Browser launched");
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 1280, height: 720 },
      // ── RSC / Next.js App Router fix: bypass CDN and server-side caches ──
      extraHTTPHeaders: {
        "Cache-Control": "no-store",
        "Pragma": "no-cache",
      },
    });

    for (const testCase of testCases) {
      if (isRunTimedOut(key)) break;
      const caseStart = Date.now();
      let status: "passed" | "failed" | "error" | "skipped" = "passed";
      let errorMessage: string | null = null;
      let logs = "";
      let screenshotPath: string | null = null;
      let stepsCompleted = 0;
      let stepsFailed = 0;
      const page = await context.newPage();

      // All console messages (for full log storage)
      const consoleLogs: { type: string; text: string; timestamp: string }[] = [];
      // ── Signal vs noise: only real JS errors, not warnings ──────────────
      const consoleErrors: { text: string; timestamp: string }[] = [];
      const pageErrors: { message: string; stack?: string; timestamp: string }[] = [];

      page.on("console", (msg) => {
        const entry = { type: msg.type(), text: msg.text(), timestamp: new Date().toISOString() };
        consoleLogs.push(entry);
        // Only capture console.error() — not warn/log/info/debug
        if (msg.type() === "error") {
          consoleErrors.push({ text: msg.text(), timestamp: entry.timestamp });
          logger.warn({ runId, testCaseId: testCase.id }, `REAL ERROR: ${msg.text()}`);
        }
      });

      page.on("pageerror", (err) => {
        const entry = { message: err.message, stack: err.stack, timestamp: new Date().toISOString() };
        pageErrors.push(entry);
        logger.warn({ runId, testCaseId: testCase.id, err: err.message }, "Page JS error captured");
      });

      try {
        const execution = await executeSteps(page, testCase.steps, baseUrl);
        logs = execution.logs;
        screenshotPath = execution.screenshotPath;
        stepsCompleted = execution.stepsCompleted;
        passedCount++;
      } catch (err: any) {
        status = "failed";
        errorMessage = err?.message ?? String(err);
        stepsFailed = 1;
        failedCount++;
        logger.error({ runId, testCaseId: testCase.id, err: errorMessage }, "Test case failed");
      } finally {
        await page.close();
      }

      // ── Signal-only error reporting ─────────────────────────────────────
      if (consoleErrors.length > 0) {
        logs += `\nBrowser console.error() calls: ${consoleErrors.length}\n`;
        consoleErrors.forEach((e) => { logs += `  [error] ${e.text}\n`; });
      }
      if (pageErrors.length > 0) {
        logs += `\nPage JS exceptions: ${pageErrors.length}\n`;
        pageErrors.forEach((e) => { logs += `  ${e.message}\n`; });
      }

      logger.info(
        { runId, testCaseId: testCase.id, status, stepsCompleted, stepsFailed,
          consoleLogs: consoleLogs.length, pageErrors: pageErrors.length, screenshotPath },
        "Test case result saved to DB"
      );

      if (isRunTimedOut(key)) break;
      await db.insert(testCaseResultsTable).values({
        runId,
        testCaseId: testCase.id,
        status,
        durationMs: Date.now() - caseStart,
        errorMessage,
        screenshotPath,
        logs: logs || null,
        consoleLogs: consoleLogs.length > 0 ? (consoleLogs as any) : null,
        pageErrors: pageErrors.length > 0 ? (pageErrors as any) : null,
        stepsCompleted,
        stepsFailed,
        completedAt: new Date(),
      });
    }

    await context.close();
  } catch (err: any) {
    logger.error({ runId, err: err?.message }, "Test run fatal error");
    if (!isRunTimedOut(key)) await db.update(testRunsTable).set({
      status: "error",
      completedAt: new Date(),
      durationMs: Date.now() - startTime,
      passedCount,
      failedCount,
      totalCount: testCases.length,
    }).where(eq(testRunsTable.id, runId));
    return;
  } finally {
    if (browser) await browser.close();
    if (xvfbProc) {
      stopXvfb(xvfbProc);
      logger.info({ runId }, "Xvfb stopped");
    }
  }

  if (isRunTimedOut(key)) return;
  const finalStatus = failedCount === 0 ? "passed" : "failed";
  await db.update(testRunsTable).set({
    status: finalStatus,
    completedAt: new Date(),
    durationMs: Date.now() - startTime,
    passedCount,
    failedCount,
    totalCount: testCases.length,
  }).where(eq(testRunsTable.id, runId));

  logger.info({ runId, finalStatus, passedCount, failedCount }, "Test run completed");
}
