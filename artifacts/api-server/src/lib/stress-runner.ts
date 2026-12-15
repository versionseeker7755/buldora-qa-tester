import { db } from "@workspace/db";
import { stressRunsTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { logger } from "./logger";
import { launchBrowser, stopXvfb } from "./browser-launch";
import { isAllowedTarget } from "./allowed-target";
import { isRunTimedOut, runKey } from "./run-coordinator";

const MAX_CONCURRENCY = 20;

type ContextResult = {
  contextId: number;
  status: "ok" | "failed";
  statusCode: number | null;
  durationMs: number;
  error: string | null;
};

export async function executeStressRun(stressRunId: number): Promise<void> {
  const [stressRun] = await db.select().from(stressRunsTable).where(eq(stressRunsTable.id, stressRunId));
  if (!stressRun) return;

  const { targetUrl } = stressRun;
  const concurrency = Math.min(Math.max(stressRun.concurrency, 1), MAX_CONCURRENCY);
  const key = runKey("stress", stressRunId);
  if (!isAllowedTarget(targetUrl)) {
    logger.warn({ stressRunId, targetUrl }, "Blocked stress run: target must be on https://buldorainvest.com");
    await db.update(stressRunsTable).set({ status: "error", completedAt: new Date() }).where(eq(stressRunsTable.id, stressRunId));
    return;
  }

  await db.update(stressRunsTable).set({
    status: "running",
    startedAt: new Date(),
  }).where(eq(stressRunsTable.id, stressRunId));

  const displayNum = 150 + (stressRunId % 50);
  const { browser, xvfbProc, headless } = await launchBrowser(displayNum, `stress-${stressRunId}`, key);
  logger.info({ stressRunId, headless, concurrency, targetUrl }, "Browser launched for stress run");

  try {
    logger.info({ stressRunId, concurrency, targetUrl }, "Launching concurrent browser contexts");

    // Spin up all contexts in parallel — simulates concurrent users
    const tasks: Promise<ContextResult>[] = Array.from({ length: concurrency }, async (_, i): Promise<ContextResult> => {
      const context = await browser!.newContext({ ignoreHTTPSErrors: true });
      const page = await context.newPage();
      const t0 = Date.now();

      try {
        const response = await page.goto(targetUrl, {
          waitUntil: "domcontentloaded",
          timeout: 20000,
        });
        const statusCode = response?.status() ?? 0;
        const ok = statusCode >= 200 && statusCode < 400;
        const durationMs = Date.now() - t0;

        logger.debug({ stressRunId, contextId: i, statusCode, durationMs }, "Context done");
        return { contextId: i, status: ok ? "ok" : "failed", statusCode, durationMs, error: null };
      } catch (err: any) {
        return { contextId: i, status: "failed", statusCode: null, durationMs: Date.now() - t0, error: err?.message ?? "error" };
      } finally {
        await context.close();
      }
    });

    const results = await Promise.all(tasks);
    if (isRunTimedOut(key)) return; // the timeout handler already recorded the outcome

    const successful = results.filter((r) => r.status === "ok");
    const failed = results.filter((r) => r.status === "failed");
    const durations = successful.map((r) => r.durationMs);
    const avgDurationMs = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;
    const minDurationMs = durations.length ? Math.min(...durations) : null;
    const maxDurationMs = durations.length ? Math.max(...durations) : null;

    logger.info({ stressRunId, successCount: successful.length, failedCount: failed.length, avgDurationMs }, "Stress run complete");

    await db.update(stressRunsTable).set({
      status: "completed",
      successCount: successful.length,
      failedCount: failed.length,
      avgDurationMs,
      minDurationMs,
      maxDurationMs,
      results: results as any,
      completedAt: new Date(),
    }).where(eq(stressRunsTable.id, stressRunId));

  } catch (err: any) {
    logger.error({ stressRunId, err: err?.message }, "Stress run fatal error");
    await db.update(stressRunsTable).set({
      status: "error",
      completedAt: new Date(),
    }).where(eq(stressRunsTable.id, stressRunId));
  } finally {
    if (browser) await browser.close();
    if (xvfbProc) stopXvfb(xvfbProc);
    logger.info({ stressRunId }, "Xvfb stopped for stress run");
  }
}
