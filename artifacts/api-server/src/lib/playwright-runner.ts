import { chromium } from "playwright";
import { spawn, execSync, type ChildProcess } from "node:child_process";
import { db } from "@workspace/db";
import {
  testRunsTable,
  testCaseResultsTable,
  testCasesTable,
  testSuitesTable,
} from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { logger } from "./logger";

function startXvfb(display: number): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const proc = spawn("Xvfb", [`:${display}`, "-screen", "0", "1920x1080x24", "-ac", "+extension", "GLX"], {
      detached: false,
      stdio: "ignore",
    });

    proc.on("error", (err) => reject(err));

    // Give Xvfb a moment to start before resolving
    setTimeout(() => resolve(proc), 800);
  });
}

function stopXvfb(proc: ChildProcess): void {
  try {
    proc.kill("SIGTERM");
  } catch {
    // ignore
  }
}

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

  // Pick a unique display number based on runId to avoid collisions
  const displayNum = 99 + (runId % 100);
  const displayEnv = `:${displayNum}`;

  let xvfbProc: ChildProcess | null = null;
  let browser;

  // Resolve system Chromium path (properly linked on NixOS with all deps)
  let systemChromiumPath: string | undefined;
  try {
    systemChromiumPath = execSync("which chromium", { encoding: "utf8" }).trim();
  } catch {
    logger.warn({ runId }, "System chromium not found, falling back to Playwright's bundled binary");
  }

  try {
    // Start virtual display
    xvfbProc = await startXvfb(displayNum);
    logger.info({ runId, display: displayEnv }, "Xvfb started");

    browser = await chromium.launch({
      headless: false,
      executablePath: systemChromiumPath,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
      env: {
        ...process.env,
        DISPLAY: displayEnv,
      },
    });

    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 1280, height: 720 },
    });

    for (const testCase of testCases) {
      const caseStart = Date.now();
      let status: "passed" | "failed" | "error" | "skipped" = "passed";
      let errorMessage: string | null = null;
      let logs = "";
      const page = await context.newPage();

      const consoleLogs: string[] = [];
      page.on("console", (msg) => {
        const entry = `[${msg.type()}] ${msg.text()}`;
        consoleLogs.push(entry);
        logger.debug({ runId, testCaseId: testCase.id }, `Browser log: ${msg.text()}`);
      });

      page.on("pageerror", (err) => {
        const entry = `[pageerror] ${err.message}`;
        consoleLogs.push(entry);
        logger.warn({ runId, testCaseId: testCase.id }, `Page error: ${err.message}`);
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
            const screenshotPath = `/tmp/screenshot-run${runId}-case${testCase.id}.png`;
            await page.screenshot({ path: screenshotPath });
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
    if (xvfbProc) {
      stopXvfb(xvfbProc);
      logger.info({ runId, display: displayEnv }, "Xvfb stopped");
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
