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

  const [suite] = await db.select().from(testSuitesTable).where(eq(testSuitesTable.id, suiteId));
  const targetUrl = suite?.targetUrl ?? "";
  // Strip trailing slash for clean URL concatenation
  const baseUrl = targetUrl.replace(/\/$/, "");

  let passedCount = 0;
  let failedCount = 0;

  const displayNum = 99 + (runId % 100);
  const { browser, xvfbProc, headless } = await launchBrowser(displayNum, `run-${runId}`);
  logger.info({ runId, headless }, "Browser launched");

  try {
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 1280, height: 720 },
    });

    for (const testCase of testCases) {
      const caseStart = Date.now();
      let status: "passed" | "failed" | "error" | "skipped" = "passed";
      let errorMessage: string | null = null;
      let logs = "";
      let screenshotPath: string | null = null;
      let stepsCompleted = 0;
      let stepsFailed = 0;
      const page = await context.newPage();

      const consoleLogs: { type: string; text: string; timestamp: string }[] = [];
      const pageErrors: { message: string; stack?: string; timestamp: string }[] = [];

      page.on("console", (msg) => {
        const entry = { type: msg.type(), text: msg.text(), timestamp: new Date().toISOString() };
        consoleLogs.push(entry);
        logger.debug({ runId, testCaseId: testCase.id, type: msg.type() }, `Browser log: ${msg.text()}`);
      });

      page.on("pageerror", (err) => {
        const entry = { message: err.message, stack: err.stack, timestamp: new Date().toISOString() };
        pageErrors.push(entry);
        logger.warn({ runId, testCaseId: testCase.id, err: err.message }, "Page JS error captured");
      });

      try {
        const stepsText = testCase.steps;
        const lines = stepsText.split("\n").map((l) => l.trim()).filter(Boolean);

        for (const line of lines) {
          const lower = line.toLowerCase();
          const stepStart = Date.now();

          if (lower.startsWith("navigate to ") || lower.startsWith("go to ")) {
            const url = line.replace(/^(navigate to |go to )/i, "").trim();
            await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
            logs += `Navigated to ${url}\n`;

          } else if (lower.startsWith("click ")) {
            const selector = line.replace(/^click /i, "").trim();
            await page.waitForSelector(selector, { timeout: 8000, state: "visible" });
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
            await page.waitForSelector(selector, { timeout: 8000, state: "visible" });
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
            screenshotPath = `/tmp/screenshot-run${runId}-case${testCase.id}.png`;
            await page.screenshot({ path: screenshotPath, fullPage: false });
            logs += `Screenshot saved to ${screenshotPath}\n`;

          } else if (lower.startsWith("wait ")) {
            const ms = parseInt(line.replace(/^wait /i, "").replace("ms", "").trim());
            if (!isNaN(ms)) {
              await page.waitForTimeout(ms);
              logs += `Waited ${ms}ms\n`;
            }

          } else if (lower === "deep crawl" || lower === "deep crawl links") {
            const visited = new Set<string>();
            const results: { url: string; status: "ok" | "failed"; detail: string }[] = [];

            async function explore(url: string, depth: number): Promise<void> {
              if (visited.has(url)) return;
              visited.add(url);

              try {
                const response = await page.goto(url, {
                  waitUntil: "domcontentloaded",
                  timeout: 15000,
                });
                const statusCode = response?.status() ?? 0;
                const ok = statusCode >= 200 && statusCode < 400;
                results.push({ url, status: ok ? "ok" : "failed", detail: `HTTP ${statusCode}` });
                logs += `  ${ok ? "✓" : "✗"} [depth ${depth}] ${url}  →  ${statusCode}\n`;
                logger.debug({ runId, url, statusCode, depth }, "Deep crawl visited");

                if (ok) {
                  const hrefs = await page.$$eval("a[href]", (anchors) =>
                    anchors
                      .map((a) => (a as HTMLAnchorElement).getAttribute("href") ?? "")
                      .filter((href) => href.startsWith("/"))
                  );
                  for (const href of [...new Set(hrefs)]) {
                    await explore(`${baseUrl}${href}`, depth + 1);
                  }
                }
              } catch (e: any) {
                results.push({ url, status: "failed", detail: e?.message ?? "error" });
                logs += `  ✗ [depth ${depth}] ${url}  →  ${e?.message ?? "error"}\n`;
                logger.warn({ runId, url, err: e?.message, depth }, "Deep crawl failed");
              }
            }

            const startUrl = page.url();
            logs += `Deep crawling from ${startUrl}...\n`;
            logger.info({ runId, testCaseId: testCase.id, startUrl }, "Starting deep crawl");

            await explore(startUrl, 0);

            const failed = results.filter((r) => r.status === "failed");
            logs += `\nDeep crawl complete: ${results.length} pages visited, ${failed.length} failed\n`;
            logger.info({ runId, total: results.length, failed: failed.length }, "Deep crawl complete");

            if (failed.length > 0) {
              throw new Error(
                `${failed.length} of ${results.length} page(s) failed during deep crawl:\n` +
                  failed.map((r) => `  ${r.url}: ${r.detail}`).join("\n")
              );
            }

          } else if (lower === "crawl links" || lower === "crawl internal links") {
            // Collect all <a> hrefs that start with "/" (relative paths)
            const hrefs = await page.$$eval("a[href]", (anchors) =>
              anchors
                .map((a) => (a as HTMLAnchorElement).getAttribute("href") ?? "")
                .filter((href) => href.startsWith("/"))
            );

            // Deduplicate
            const uniqueHrefs = [...new Set(hrefs)];
            logs += `Crawling ${uniqueHrefs.length} internal link(s) found on page...\n`;
            logger.info({ runId, testCaseId: testCase.id, count: uniqueHrefs.length }, "Crawling internal links");

            const crawlResults: { href: string; status: "ok" | "failed"; detail: string }[] = [];

            for (const href of uniqueHrefs) {
              const fullUrl = `${baseUrl}${href}`;
              try {
                const response = await page.goto(fullUrl, {
                  waitUntil: "domcontentloaded",
                  timeout: 12000,
                });
                const statusCode = response?.status() ?? 0;
                const ok = statusCode >= 200 && statusCode < 400;
                crawlResults.push({ href, status: ok ? "ok" : "failed", detail: `HTTP ${statusCode}` });
                logs += `  ${ok ? "✓" : "✗"} ${href}  →  ${statusCode}\n`;
                logger.debug({ runId, href, statusCode }, `Crawled ${href}`);
              } catch (e: any) {
                crawlResults.push({ href, status: "failed", detail: e?.message ?? "timeout/error" });
                logs += `  ✗ ${href}  →  ${e?.message ?? "error"}\n`;
                logger.warn({ runId, href, err: e?.message }, `Failed to crawl ${href}`);
              }
            }

            const failedLinks = crawlResults.filter((r) => r.status === "failed");
            if (failedLinks.length > 0) {
              throw new Error(
                `${failedLinks.length} of ${uniqueHrefs.length} internal link(s) failed:\n` +
                  failedLinks.map((r) => `  ${r.href}: ${r.detail}`).join("\n")
              );
            }
            logs += `All ${uniqueHrefs.length} internal links OK\n`;

          } else {
            logs += `[SKIP] Unknown step: ${line}\n`;
          }
        }

        stepsCompleted = lines.length;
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

      const consoleErrors = consoleLogs.filter((e) => e.type === "error" || e.type === "warning");
      if (consoleErrors.length > 0) {
        logs += `\nBrowser console errors/warnings: ${consoleErrors.length}\n`;
        consoleErrors.forEach((e) => { logs += `  [${e.type}] ${e.text}\n`; });
      }
      if (pageErrors.length > 0) {
        logs += `\nPage JS errors: ${pageErrors.length}\n`;
        pageErrors.forEach((e) => { logs += `  ${e.message}\n`; });
      }

      logger.info(
        { runId, testCaseId: testCase.id, status, stepsCompleted, stepsFailed,
          consoleLogs: consoleLogs.length, pageErrors: pageErrors.length, screenshotPath },
        "Test case result saved to DB"
      );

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
    if (xvfbProc) {
      stopXvfb(xvfbProc);
      logger.info({ runId }, "Xvfb stopped");
    }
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
