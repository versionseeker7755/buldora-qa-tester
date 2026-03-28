import { chromium } from "playwright";
import { db } from "@workspace/db";
import {
  testRunsTable,
  testCaseResultsTable,
  testCasesTable,
} from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { logger } from "./logger";

export async function executeTestRun(runId: number, suiteId: number): Promise<void> {
  const startTime = Date.now();

  await db.update(testRunsTable).set({
    status: "running",
    startedAt: new Date(),
  }).where(eq(testRunsTable.id, runId));

  const testCases = await db.select()
    .from(testCasesTable)
    .where(eq(testCasesTable.suiteId, suiteId))
    .orderBy(testCasesTable.order);

  let passedCount = 0;
  let failedCount = 0;

  let browser;
  try {
    browser = await chromium.launch({ headless: false });
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
    });

    for (const testCase of testCases) {
      const caseStart = Date.now();
      let status: "passed" | "failed" | "error" | "skipped" = "passed";
      let errorMessage: string | null = null;
      let logs = "";
      const page = await context.newPage();

      const consoleLogs: string[] = [];
      page.on("console", (msg) => {
        consoleLogs.push(`[${msg.type()}] ${msg.text()}`);
      });

      try {
        const stepsText = testCase.steps;
        const lines = stepsText.split("\n").map((l) => l.trim()).filter(Boolean);

        for (const line of lines) {
          const lower = line.toLowerCase();

          if (lower.startsWith("navigate to ") || lower.startsWith("go to ")) {
            const url = line.replace(/^(navigate to |go to )/i, "").trim();
            await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
            logs += `Navigated to ${url}\n`;

          } else if (lower.startsWith("click ")) {
            const selector = line.replace(/^click /i, "").trim();
            await page.click(selector, { timeout: 8000 });
            logs += `Clicked: ${selector}\n`;

          } else if (lower.startsWith("type ") && lower.includes(" in ")) {
            const match = line.match(/^type (.+) in (.+)$/i);
            if (match) {
              const text = match[1].trim();
              const selector = match[2].trim();
              await page.fill(selector, text, { timeout: 8000 });
              logs += `Typed "${text}" in ${selector}\n`;
            }

          } else if (lower.startsWith("wait for ")) {
            const selector = line.replace(/^wait for /i, "").trim();
            await page.waitForSelector(selector, { timeout: 8000 });
            logs += `Waited for: ${selector}\n`;

          } else if (lower.startsWith("assert visible ")) {
            const selector = line.replace(/^assert visible /i, "").trim();
            const el = await page.$(selector);
            if (!el) throw new Error(`Element not visible: ${selector}`);
            logs += `Asserted visible: ${selector}\n`;

          } else if (lower.startsWith("assert text ") && lower.includes(" contains ")) {
            const match = line.match(/^assert text (.+) contains (.+)$/i);
            if (match) {
              const selector = match[1].trim();
              const expectedText = match[2].trim();
              const actualText = await page.textContent(selector) ?? "";
              if (!actualText.includes(expectedText)) {
                throw new Error(`Expected "${expectedText}" in "${selector}", got "${actualText}"`);
              }
              logs += `Asserted text "${expectedText}" in ${selector}\n`;
            }

          } else if (lower.startsWith("assert title contains ")) {
            const expected = line.replace(/^assert title contains /i, "").trim();
            const title = await page.title();
            if (!title.toLowerCase().includes(expected.toLowerCase())) {
              throw new Error(`Expected title to contain "${expected}", got "${title}"`);
            }
            logs += `Asserted title contains "${expected}": "${title}"\n`;

          } else if (lower.startsWith("assert url contains ")) {
            const expected = line.replace(/^assert url contains /i, "").trim();
            const url = page.url();
            if (!url.includes(expected)) {
              throw new Error(`Expected URL to contain "${expected}", got "${url}"`);
            }
            logs += `Asserted URL contains "${expected}"\n`;

          } else if (lower.startsWith("screenshot")) {
            await page.screenshot({ path: `/tmp/screenshot-${runId}-${testCase.id}.png` });
            logs += `Screenshot taken\n`;

          } else if (lower.startsWith("wait ")) {
            const ms = parseInt(line.replace(/^wait /i, "").replace("ms", "").trim());
            if (!isNaN(ms)) {
              await page.waitForTimeout(ms);
              logs += `Waited ${ms}ms\n`;
            }

          } else {
            logs += `[SKIP] Unknown step: ${line}\n`;
          }
        }

        passedCount++;
      } catch (err: any) {
        status = "failed";
        errorMessage = err?.message ?? String(err);
        failedCount++;
        logger.error({ runId, testCaseId: testCase.id, err: errorMessage }, "Test case failed");
      } finally {
        await page.close();
      }

      if (consoleLogs.length > 0) {
        logs += `\nConsole:\n${consoleLogs.join("\n")}\n`;
      }

      await db.insert(testCaseResultsTable).values({
        runId,
        testCaseId: testCase.id,
        status,
        durationMs: Date.now() - caseStart,
        errorMessage,
        logs: logs || null,
      });
    }

    await context.close();
  } catch (err: any) {
    logger.error({ runId, err: err?.message }, "Test run fatal error");
    await db.update(testRunsTable).set({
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
  }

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
