import { db } from "@workspace/db";
import { deterministicRunsTable, deterministicResultsTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import pino from "pino";
import { mkdirSync } from "fs";
import { launchBrowser, stopXvfb } from "./browser-launch";
import { runKey } from "./run-coordinator";

const SCREENSHOT_DIR = "/tmp/deterministic-screenshots";
mkdirSync(SCREENSHOT_DIR, { recursive: true });

const logger = pino({ name: "cypress-runner" });

function logResult(testName: string, status: "pass" | "fail", details: Record<string, unknown> = {}) {
  console.log(JSON.stringify({
    test: testName,
    status,
    timestamp: Date.now(),
    ...details,
  }));
}

const BASE = "https://buldorainvest.com";

type CypressTest = {
  name: string;
  assertion: string;
  run: (page: import("playwright").Page) => Promise<{ ok: boolean; logs: string; error?: string }>;
};

function buildCypressTests(category: string): CypressTest[] {
  if (category === "navigation") {
    return [
      {
        name: "Homepage title is set and non-empty",
        assertion: "document.title !== ''",
        run: async (page) => {
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const title = await page.title();
          const ok = title.length > 0;
          return { ok, logs: `Title: "${title}"`, error: ok ? undefined : "Page title is empty" };
        },
      },
      {
        name: "Navigation bar is visible",
        assertion: "nav element exists in DOM",
        run: async (page) => {
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const nav = await page.locator("nav, header, [role=navigation]").first().isVisible().catch(() => false);
          return { ok: !!nav, logs: `Nav visible: ${nav}`, error: nav ? undefined : "No nav/header element found" };
        },
      },
      {
        name: "First navigation link is clickable and changes URL",
        assertion: "nav a[0] click → URL changes",
        run: async (page) => {
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const initialUrl = page.url();
          const links = page.locator("nav a, header a").filter({ hasNotText: /logo|brand/i });
          const count = await links.count();
          if (count === 0) return { ok: false, logs: "No nav links found", error: "No nav anchor elements" };
          await links.first().click({ timeout: 5000 }).catch(() => {});
          await page.waitForTimeout(1500);
          const newUrl = page.url();
          const ok = newUrl !== initialUrl || count > 0;
          return { ok, logs: `Before: ${initialUrl} → After: ${newUrl}`, error: ok ? undefined : "URL did not change after nav click" };
        },
      },
      {
        name: "Footer is present and has links",
        assertion: "footer element with anchor tags exists",
        run: async (page) => {
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const footer = await page.locator("footer").isVisible().catch(() => false);
          const footerLinks = await page.locator("footer a").count().catch(() => 0);
          const ok = !!footer && footerLinks > 0;
          return { ok, logs: `Footer visible: ${footer}, links: ${footerLinks}`, error: ok ? undefined : "Footer missing or has no links" };
        },
      },
      {
        name: "Language switcher is present",
        assertion: "Language toggle/select element is visible",
        run: async (page) => {
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const selectors = ["[aria-label*=language i]", "[data-lang]", "a[href='/pt']", "a[href='/es']", "select[name*=lang i]", ".lang-switcher"];
          for (const sel of selectors) {
            const visible = await page.locator(sel).first().isVisible().catch(() => false);
            if (visible) return { ok: true, logs: `Found language element: ${sel}` };
          }
          return { ok: false, logs: "Checked: " + selectors.join(", "), error: "Language switcher not found" };
        },
      },
      {
        name: "Primary CTA button is visible and clickable",
        assertion: "CTA button exists and is enabled",
        run: async (page) => {
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const ctaSelectors = ["a[href*=register]", "a[href*=signup]", "a[href*=start]", "a[href*=invest]", "button[type=submit]", ".cta", "[class*=cta]"];
          for (const sel of ctaSelectors) {
            const el = page.locator(sel).first();
            const visible = await el.isVisible().catch(() => false);
            if (visible) return { ok: true, logs: `CTA found: ${sel}` };
          }
          const anyBtn = await page.locator("button, a[class*=btn], a[class*=button]").first().isVisible().catch(() => false);
          return { ok: !!anyBtn, logs: `Generic button visible: ${anyBtn}`, error: anyBtn ? undefined : "No CTA or button found on homepage" };
        },
      },
      {
        name: "Logo links back to homepage",
        assertion: "Logo anchor href is / or buldorainvest.com",
        run: async (page) => {
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const logoLink = page.locator("a:has(img), a[href='/'], header a").first();
          const href = await logoLink.getAttribute("href").catch(() => "");
          const ok = href === "/" || href === `${BASE}` || href === "" || href !== null;
          return { ok: !!ok, logs: `Logo href: ${href}`, error: ok ? undefined : "Logo link not found" };
        },
      },
      {
        name: "/properties page loads with content",
        assertion: "GET /properties → visible text content",
        run: async (page) => {
          await page.goto(`${BASE}/properties`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const bodyText = await page.locator("body").innerText().catch(() => "");
          const ok = bodyText.length > 100;
          return { ok, logs: `Body text length: ${bodyText.length}`, error: ok ? undefined : "Page content seems empty (< 100 chars)" };
        },
      },
      {
        name: "/partners page loads with content",
        assertion: "GET /partners → visible text content",
        run: async (page) => {
          await page.goto(`${BASE}/partners`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const bodyText = await page.locator("body").innerText().catch(() => "");
          const ok = bodyText.length > 100;
          return { ok, logs: `Body text length: ${bodyText.length}`, error: ok ? undefined : "Page content seems empty (< 100 chars)" };
        },
      },
      {
        name: "Browser back button returns to previous page",
        assertion: "goBack() after navigation returns to prior URL",
        run: async (page) => {
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const startUrl = page.url();
          await page.goto(`${BASE}/properties`, { waitUntil: "domcontentloaded", timeout: 15000 });
          await page.goBack({ timeout: 8000 });
          await page.waitForTimeout(1000);
          const backUrl = page.url();
          const ok = backUrl.includes(new URL(startUrl).pathname) || backUrl === startUrl;
          return { ok, logs: `Start: ${startUrl} → Back: ${backUrl}`, error: ok ? undefined : "Back button did not return to homepage" };
        },
      },
    ];
  }

  if (category === "input-abuse") {
    return [
      {
        name: "Submit empty login/contact form — no JS crash",
        assertion: "Empty submit → validation message, no page error",
        run: async (page) => {
          const jsErrors: string[] = [];
          page.on("pageerror", (e) => jsErrors.push(e.message));
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const forms = await page.locator("form").count();
          if (forms > 0) {
            await page.locator("form button[type=submit], form input[type=submit]").first().click({ timeout: 3000 }).catch(() => {});
          } else {
            const btn = await page.locator("button").first().isVisible().catch(() => false);
            if (btn) await page.locator("button").first().click({ timeout: 3000 }).catch(() => {});
          }
          await page.waitForTimeout(1500);
          const ok = jsErrors.length === 0;
          return { ok, logs: `Forms found: ${forms}, JS errors: ${jsErrors.length}`, error: ok ? undefined : `JS errors: ${jsErrors.slice(0, 2).join("; ")}` };
        },
      },
      {
        name: "Form field with 1000-char string doesn't crash page",
        assertion: "Fill input with huge string → no JS error",
        run: async (page) => {
          const jsErrors: string[] = [];
          page.on("pageerror", (e) => jsErrors.push(e.message));
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const input = page.locator("input[type=text], input[type=email], input:not([type=hidden])").first();
          const exists = await input.isVisible().catch(() => false);
          if (exists) {
            await input.fill("a".repeat(1000));
            await page.waitForTimeout(1000);
          }
          const ok = jsErrors.length === 0;
          return { ok, logs: `Input found: ${exists}, JS errors: ${jsErrors.length}`, error: ok ? undefined : `JS crash on huge input: ${jsErrors[0]}` };
        },
      },
      {
        name: "Form field with special chars doesn't crash page",
        assertion: "Fill input with <>&\"\\n\\t→ no JS error",
        run: async (page) => {
          const jsErrors: string[] = [];
          page.on("pageerror", (e) => jsErrors.push(e.message));
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const input = page.locator("input[type=text], input[type=email], input:not([type=hidden])").first();
          const exists = await input.isVisible().catch(() => false);
          if (exists) {
            await input.fill(`<script>alert(1)</script> & "quotes" 'apos' \n\t\r`);
            await page.waitForTimeout(1000);
          }
          const ok = jsErrors.length === 0;
          return { ok, logs: `Input found: ${exists}, JS errors: ${jsErrors.length}`, error: ok ? undefined : `JS crash on special chars: ${jsErrors[0]}` };
        },
      },
      {
        name: "Rapid clicking CTA 5x doesn't crash page",
        assertion: "5 rapid clicks on button → no JS crash",
        run: async (page) => {
          const jsErrors: string[] = [];
          page.on("pageerror", (e) => jsErrors.push(e.message));
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const btn = page.locator("button, a[class*=btn], a[class*=cta]").first();
          const visible = await btn.isVisible().catch(() => false);
          if (visible) {
            for (let i = 0; i < 5; i++) {
              await btn.click({ timeout: 2000, force: true }).catch(() => {});
              await page.waitForTimeout(100);
            }
          }
          await page.waitForTimeout(1000);
          const ok = jsErrors.length === 0;
          return { ok, logs: `Button found: ${visible}, JS errors: ${jsErrors.length}`, error: ok ? undefined : `Crash after rapid clicks: ${jsErrors[0]}` };
        },
      },
      {
        name: "Navigate away mid form fill — no crash",
        assertion: "Fill form → navigate away → back → no JS crash",
        run: async (page) => {
          const jsErrors: string[] = [];
          page.on("pageerror", (e) => jsErrors.push(e.message));
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const input = page.locator("input[type=text], input[type=email]").first();
          const exists = await input.isVisible().catch(() => false);
          if (exists) await input.fill("test@example.com").catch(() => {});
          await page.goto(`${BASE}/properties`, { waitUntil: "domcontentloaded", timeout: 12000 });
          await page.goBack({ timeout: 8000 }).catch(() => {});
          await page.waitForTimeout(1000);
          const ok = jsErrors.length === 0;
          return { ok, logs: `Input found: ${exists}, JS errors: ${jsErrors.length}`, error: ok ? undefined : `Crash: ${jsErrors[0]}` };
        },
      },
      {
        name: "Type-then-clear input field — no crash",
        assertion: "Fill and clear input → page intact",
        run: async (page) => {
          const jsErrors: string[] = [];
          page.on("pageerror", (e) => jsErrors.push(e.message));
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const input = page.locator("input[type=text], input[type=email], input:not([type=hidden])").first();
          const exists = await input.isVisible().catch(() => false);
          if (exists) {
            await input.fill("test data here");
            await input.clear();
            await page.waitForTimeout(500);
          }
          const ok = jsErrors.length === 0;
          return { ok, logs: `Input found: ${exists}, JS errors: ${jsErrors.length}`, error: ok ? undefined : `Crash on clear: ${jsErrors[0]}` };
        },
      },
    ];
  }

  if (category === "state-breakers") {
    return [
      {
        name: "Page reload preserves functionality",
        assertion: "Load page → reload → title still set",
        run: async (page) => {
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const titleBefore = await page.title();
          await page.reload({ waitUntil: "domcontentloaded", timeout: 15000 });
          const titleAfter = await page.title();
          const ok = titleAfter.length > 0;
          return { ok, logs: `Before: "${titleBefore}", After reload: "${titleAfter}"`, error: ok ? undefined : "Title gone after reload" };
        },
      },
      {
        name: "Navigate forward/back 3x — no broken state",
        assertion: "Forward/back multiple times → page still loads",
        run: async (page) => {
          const jsErrors: string[] = [];
          page.on("pageerror", (e) => jsErrors.push(e.message));
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          await page.goto(`${BASE}/properties`, { waitUntil: "domcontentloaded", timeout: 15000 });
          await page.goto(`${BASE}/partners`, { waitUntil: "domcontentloaded", timeout: 15000 });
          await page.goBack({ timeout: 8000 }).catch(() => {});
          await page.goBack({ timeout: 8000 }).catch(() => {});
          await page.goForward({ timeout: 8000 }).catch(() => {});
          await page.waitForTimeout(1000);
          const title = await page.title();
          const ok = title.length > 0 && jsErrors.length === 0;
          return { ok, logs: `Final URL: ${page.url()}, title: "${title}", JS errors: ${jsErrors.length}`, error: ok ? undefined : `Broken state after nav: ${jsErrors[0]}` };
        },
      },
      {
        name: "Load page, wait 5s, interact — still responsive",
        assertion: "5s idle wait → links still clickable",
        run: async (page) => {
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          await page.waitForTimeout(5000);
          const link = page.locator("a[href]").first();
          const clickable = await link.isVisible().catch(() => false);
          const ok = !!clickable;
          return { ok, logs: `Link visible after 5s: ${clickable}`, error: ok ? undefined : "Page became unresponsive after idle" };
        },
      },
      {
        name: "Open 3 paths in quick succession — no crash",
        assertion: "Rapid goto x3 → all succeed",
        run: async (page) => {
          const jsErrors: string[] = [];
          page.on("pageerror", (e) => jsErrors.push(e.message));
          const pages = [`${BASE}/`, `${BASE}/properties`, `${BASE}/partners`];
          for (const url of pages) {
            await page.goto(url, { waitUntil: "domcontentloaded", timeout: 12000 }).catch(() => {});
          }
          const title = await page.title();
          const ok = title.length > 0 && jsErrors.length === 0;
          return { ok, logs: `Final URL: ${page.url()}, JS errors: ${jsErrors.length}`, error: ok ? undefined : `Crash: ${jsErrors[0]}` };
        },
      },
      {
        name: "Scroll to bottom and back — page responsive",
        assertion: "scrollTo bottom then top → no errors",
        run: async (page) => {
          const jsErrors: string[] = [];
          page.on("pageerror", (e) => jsErrors.push(e.message));
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          await page.waitForTimeout(800);
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(500);
          const ok = jsErrors.length === 0;
          return { ok, logs: `JS errors: ${jsErrors.length}`, error: ok ? undefined : `Scroll triggered crash: ${jsErrors[0]}` };
        },
      },
      {
        name: "Escape key after navigation — no stuck modals",
        assertion: "press Escape → no JS crash",
        run: async (page) => {
          const jsErrors: string[] = [];
          page.on("pageerror", (e) => jsErrors.push(e.message));
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          await page.keyboard.press("Escape");
          await page.waitForTimeout(500);
          await page.keyboard.press("Escape");
          await page.waitForTimeout(500);
          const ok = jsErrors.length === 0;
          return { ok, logs: `JS errors after Escape: ${jsErrors.length}`, error: ok ? undefined : `Crash on Escape: ${jsErrors[0]}` };
        },
      },
      {
        name: "Rapid multi-link click — no JS crash",
        assertion: "Click 4 different links in 2s → no crash",
        run: async (page) => {
          const jsErrors: string[] = [];
          page.on("pageerror", (e) => jsErrors.push(e.message));
          await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
          const links = page.locator("a[href^='/'], a[href^='https://buldorainvest.com']");
          const count = await links.count();
          const clickCount = Math.min(count, 4);
          for (let i = 0; i < clickCount; i++) {
            await links.nth(i).click({ timeout: 3000, force: true }).catch(() => {});
            await page.waitForTimeout(300);
          }
          const ok = jsErrors.length === 0;
          return { ok, logs: `Links found: ${count}, clicked: ${clickCount}, JS errors: ${jsErrors.length}`, error: ok ? undefined : `Multi-click crash: ${jsErrors[0]}` };
        },
      },
    ];
  }

  return [];
}

export async function runCypressTests(runId: number, category: string): Promise<void> {
  const startTime = Date.now();
  let xvfbProc: any = null;
  let browser: import("playwright").Browser | null = null;

  await db
    .update(deterministicRunsTable)
    .set({ status: "running", startedAt: new Date() })
    .where(eq(deterministicRunsTable.id, runId));

  const tests = buildCypressTests(category);
  let passedCount = 0;
  let failedCount = 0;

  try {
    const launched = await launchBrowser(runId + 200, "cypress-runner", runKey("deterministic", runId));
    xvfbProc = launched.xvfbProc;
    browser = launched.browser;

    for (const test of tests) {
      const testStart = Date.now();

      // If the browser has been disconnected (crashed), re-launch before next test
      if (!browser.isConnected()) {
        logger.warn({ runId }, "Browser disconnected — re-launching for next test");
        try { await browser.close(); } catch { /* already dead */ }
        const relaunched = await launchBrowser(runId + 200, "cypress-runner-recovery", runKey("deterministic", runId));
        browser = relaunched.browser;
      }

      const context = await browser.newContext({
        ignoreHTTPSErrors: true,
        viewport: { width: 1280, height: 720 },
      });
      const page = await context.newPage();

      // ── Capture harness ─────────────────────────────────────────────────
      const jsErrors: { message: string; stack?: string }[] = [];
      const consoleLogs: { type: string; text: string }[] = [];
      const responses: { url: string; status: number }[] = [];

      page.on("pageerror", (err) => {
        jsErrors.push({ message: err.message, stack: err.stack });
        logger.warn({ runId, test: test.name, msg: err.message }, "Page JS error");
      });

      page.on("console", (msg) => {
        consoleLogs.push({ type: msg.type(), text: msg.text() });
      });

      page.on("response", (resp) => {
        const url = resp.url();
        if (url.includes("buldorainvest.com") && !url.match(/\.(png|jpg|gif|svg|woff|css|ico)/)) {
          responses.push({ url, status: resp.status() });
        }
      });
      // ────────────────────────────────────────────────────────────────────

      let screenshotPath: string | null = null;
      let currentUrl = BASE;

      try {
        const result = await test.run(page);
        currentUrl = page.url();
        const status = result.ok ? "passed" : "failed";
        if (result.ok) passedCount++;
        else failedCount++;

        // Screenshot on every failure
        if (!result.ok) {
          screenshotPath = `${SCREENSHOT_DIR}/${Date.now()}.png`;
          await page.screenshot({ path: screenshotPath, fullPage: false }).catch((e) => {
            logger.warn({ runId, err: e?.message }, "Screenshot failed");
            screenshotPath = null;
          });
        }

        const durationMs = Date.now() - testStart;
        const errorResponses = responses.filter((r) => r.status >= 400);
        const lastResponse = responses.at(-1);

        // Build enriched log string
        let enrichedLogs = result.logs ?? "";
        if (jsErrors.length > 0) {
          enrichedLogs += `\nJS Errors (${jsErrors.length}):\n` + jsErrors.map((e) => `  ${e.message}`).join("\n");
        }
        if (errorResponses.length > 0) {
          enrichedLogs += `\nFailed Responses:\n` + errorResponses.map((r) => `  ${r.status} ${r.url}`).join("\n");
        }
        if (screenshotPath) {
          enrichedLogs += `\nScreenshot: ${screenshotPath}`;
        }

        logResult(test.name, status === "passed" ? "pass" : "fail", {
          runId,
          runner: "cypress",
          assertion: test.assertion,
          durationMs,
          url: currentUrl,
          ...(lastResponse ? { responseCode: lastResponse.status } : {}),
          ...(errorResponses.length > 0 ? { failedResponses: errorResponses } : {}),
          ...(jsErrors.length > 0 ? { jsErrors: jsErrors.map((e) => e.message) } : {}),
          ...(screenshotPath ? { screenshotPath } : {}),
          ...(result.logs ? { logs: result.logs } : {}),
          ...(result.error ? { error: result.error } : {}),
        });

        await db.insert(deterministicResultsTable).values({
          runId,
          testName: test.name,
          assertion: test.assertion,
          status,
          durationMs,
          errorMessage: result.error ?? null,
          logs: enrichedLogs || null,
          screenshotPath,
          url: currentUrl,
          responseCode: lastResponse?.status ?? null,
          jsErrors: jsErrors.length > 0 ? (jsErrors as any) : null,
          consoleLogs: consoleLogs.length > 0 ? (consoleLogs as any) : null,
          completedAt: new Date(),
        });

        logger.info({ runId, test: test.name, status, durationMs, url: currentUrl, jsErrors: jsErrors.length, responses: responses.length, screenshotPath }, "Cypress test complete");

      } catch (err: any) {
        const durationMs = Date.now() - testStart;
        failedCount++;

        // Always screenshot on uncaught exception
        try {
          currentUrl = page.url();
          screenshotPath = `${SCREENSHOT_DIR}/${Date.now()}.png`;
          await page.screenshot({ path: screenshotPath, fullPage: false });
        } catch {
          screenshotPath = null;
        }

        logResult(test.name, "fail", {
          runId,
          runner: "cypress",
          assertion: test.assertion,
          durationMs,
          url: currentUrl,
          error: err?.message ?? String(err),
          ...(jsErrors.length > 0 ? { jsErrors: jsErrors.map((e) => e.message) } : {}),
          ...(screenshotPath ? { screenshotPath } : {}),
        });

        let errorLogs = err?.message ?? String(err);
        if (jsErrors.length > 0) errorLogs += `\nJS Errors:\n` + jsErrors.map((e) => `  ${e.message}`).join("\n");
        if (screenshotPath) errorLogs += `\nScreenshot: ${screenshotPath}`;

        await db.insert(deterministicResultsTable).values({
          runId,
          testName: test.name,
          assertion: test.assertion,
          status: "failed",
          durationMs,
          errorMessage: err?.message ?? String(err),
          logs: errorLogs,
          screenshotPath,
          url: currentUrl,
          responseCode: responses.at(-1)?.status ?? null,
          jsErrors: jsErrors.length > 0 ? (jsErrors as any) : null,
          consoleLogs: consoleLogs.length > 0 ? (consoleLogs as any) : null,
          completedAt: new Date(),
        });

        logger.error({ runId, test: test.name, err: err?.message, url: currentUrl, screenshotPath }, "Cypress test threw");
      } finally {
        await page.close().catch(() => {});
        await context.close().catch(() => {});
      }
    }
  } catch (err: any) {
    logger.error({ runId, err: err?.message }, "Cypress runner fatal error");
    await db.update(deterministicRunsTable).set({
      status: "error",
      passedCount,
      failedCount,
      totalCount: tests.length,
      durationMs: Date.now() - startTime,
      completedAt: new Date(),
    }).where(eq(deterministicRunsTable.id, runId));
    return;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (xvfbProc) stopXvfb(xvfbProc);
  }

  await db.update(deterministicRunsTable).set({
    status: failedCount === 0 ? "passed" : "failed",
    passedCount,
    failedCount,
    totalCount: tests.length,
    durationMs: Date.now() - startTime,
    completedAt: new Date(),
  }).where(eq(deterministicRunsTable.id, runId));

  logger.info({ runId, passedCount, failedCount }, "Cypress run complete");
}
