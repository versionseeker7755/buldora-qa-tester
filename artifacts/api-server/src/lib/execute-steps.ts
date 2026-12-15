import { randomUUID } from "node:crypto";
import type { Page } from "playwright";
import { isAllowedTarget } from "./allowed-target";

type ExecuteStepsResult = {
  logs: string;
  screenshotPath: string | null;
  stepsCompleted: number;
};

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 1000 : 2000));
      }
    }
  }
  throw lastError;
}

function safeNavigationUrl(raw: string, baseUrl: string): string | null {
  try {
    const resolved = new URL(raw, baseUrl);
    return isAllowedTarget(resolved.href) ? resolved.href : null;
  } catch {
    return null;
  }
}

async function collectInternalHrefs(page: Page): Promise<string[]> {
  const hrefs = await page.$$eval("a[href]", (anchors) =>
    anchors
      .map((anchor) => (anchor as HTMLAnchorElement).getAttribute("href") ?? "")
      .filter((href) => href.startsWith("/") && !href.startsWith("//")),
  );
  return [...new Set(hrefs)];
}

export async function executeSteps(
  page: Page,
  steps: string | string[],
  baseUrl: string,
): Promise<ExecuteStepsResult> {
  const lines = (Array.isArray(steps) ? steps : steps.split("\n"))
    .map((step) => step.trim())
    .filter(Boolean);
  const siteOrigin = new URL(baseUrl).origin;
  if (!isAllowedTarget(siteOrigin)) {
    throw new Error("Base URL is not an allowed target");
  }

  let logs = "";
  let screenshotPath: string | null = null;

  for (const line of lines) {
    const lower = line.toLowerCase();

    if (lower.startsWith("navigate to ") || lower.startsWith("go to ")) {
      const rawUrl = line.replace(/^(navigate to |go to )/i, "").trim();
      const url = safeNavigationUrl(rawUrl, siteOrigin);
      if (!url) {
        logs += `[BLOCKED] Navigation outside ${siteOrigin}: ${rawUrl}\n`;
        continue;
      }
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
        const actualText = (await page.textContent(selector)) ?? "";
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
      const currentUrl = page.url();
      if (!currentUrl.includes(expected)) {
        throw new Error(`Expected URL to contain "${expected}", got "${currentUrl}"`);
      }
      logs += `Asserted URL contains "${expected}"\n`;
    } else if (lower === "screenshot" || lower.startsWith("screenshot ")) {
      screenshotPath = `/tmp/screenshot-${Date.now()}-${randomUUID()}.png`;
      await page.screenshot({ path: screenshotPath, fullPage: false });
      logs += `Screenshot saved to ${screenshotPath}\n`;
    } else if (lower === "deep crawl" || lower === "deep crawl links") {
      const queue: Array<{ url: string; depth: number }> = [{ url: page.url(), depth: 0 }];
      const visited = new Set<string>();
      const maxPages = 50;
      while (queue.length > 0 && visited.size < maxPages) {
        const batch = queue.splice(0, 2);
        for (const { url, depth } of batch) {
          if (visited.has(url) || !isAllowedTarget(url) || visited.size >= maxPages) continue;
          visited.add(url);
          const crawlPage = await page.context().newPage();
          try {
            const response = await withRetry(() =>
              crawlPage.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 }),
            );
            const status = response?.status() ?? 0;
            logs += `  ${status >= 200 && status < 400 ? "✓" : "✗"} [d${depth}] ${url} → ${status}\n`;
            if (status >= 200 && status < 400 && depth < 3) {
              for (const href of await collectInternalHrefs(crawlPage)) {
                const nextUrl = new URL(href, siteOrigin).href;
                if (!visited.has(nextUrl)) queue.push({ url: nextUrl, depth: depth + 1 });
              }
            }
          } finally {
            await crawlPage.close().catch(() => undefined);
          }
        }
        if (queue.length > 0) await page.waitForTimeout(500);
      }
      logs += `Deep crawl complete: ${visited.size} pages visited (limit ${maxPages}).\n`;
    } else if (lower === "crawl links" || lower === "crawl internal links") {
      const hrefs = await collectInternalHrefs(page);
      logs += `Crawling ${hrefs.length} internal link(s).\n`;
      for (const href of hrefs) {
        const url = new URL(href, siteOrigin).href;
        if (!isAllowedTarget(url)) {
          logs += `[BLOCKED] Crawl target outside ${siteOrigin}: ${href}\n`;
          continue;
        }
        const crawlPage = await page.context().newPage();
        try {
          const response = await withRetry(() =>
            crawlPage.goto(url, { waitUntil: "domcontentloaded", timeout: 12000 }),
          );
          const status = response?.status() ?? 0;
          logs += `  ${status >= 200 && status < 400 ? "✓" : "✗"} ${href} → ${status}\n`;
        } finally {
          await crawlPage.close().catch(() => undefined);
        }
        await page.waitForTimeout(500);
      }
    } else if (lower.startsWith("wait ")) {
      const rawMs = Number.parseInt(line.replace(/^wait /i, "").replace(/ms$/i, "").trim(), 10);
      if (Number.isFinite(rawMs) && rawMs >= 0) {
        const ms = Math.min(rawMs, 30000);
        await page.waitForTimeout(ms);
        logs += `Waited ${ms}ms\n`;
      }
    } else {
      logs += `[SKIP] Unknown step: ${line}\n`;
    }
  }

  return { logs, screenshotPath, stepsCompleted: lines.length };
}
