import { chromium } from "playwright";
import { spawn, execSync, type ChildProcess } from "node:child_process";
import { db } from "@workspace/db";
import { stressRunsTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { logger } from "./logger";

function startXvfb(display: number): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const proc = spawn("Xvfb", [`:${display}`, "-screen", "0", "1920x1080x24", "-ac", "+extension", "GLX"], {
      detached: false,
      stdio: "ignore",
    });
    proc.on("error", (err) => reject(err));
    setTimeout(() => resolve(proc), 800);
  });
}

function stopXvfb(proc: ChildProcess): void {
  try { proc.kill("SIGTERM"); } catch { /* ignore */ }
}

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

  const { targetUrl, concurrency } = stressRun;
  const startTime = Date.now();

  await db.update(stressRunsTable).set({
    status: "running",
    startedAt: new Date(),
  }).where(eq(stressRunsTable.id, stressRunId));

  const displayNum = 150 + (stressRunId % 50);
  const displayEnv = `:${displayNum}`;

  let systemChromiumPath: string | undefined;
  try {
    systemChromiumPath = execSync("which chromium", { encoding: "utf8" }).trim();
  } catch { /* fall back to Playwright bundled */ }

  let xvfbProc: ChildProcess | null = null;
  let browser;

  try {
    xvfbProc = await startXvfb(displayNum);
    logger.info({ stressRunId, display: displayEnv }, "Xvfb started for stress run");

    browser = await chromium.launch({
      headless: false,
      executablePath: systemChromiumPath,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
      env: { ...process.env, DISPLAY: displayEnv },
    });

    logger.info({ stressRunId, concurrency, targetUrl }, "Launching concurrent browser contexts");

    // Spin up all contexts in parallel — simulates concurrent users
    const tasks: Promise<ContextResult>[] = Array.from({ length: concurrency }, async (_, i) => {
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
