import { anthropic } from "@workspace/integrations-anthropic-ai";
import { db } from "@workspace/db";
import {
  intelligenceRunsTable,
  intelligenceResultsTable,
  testMemoryTable,
} from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";
import { mkdirSync } from "fs";
import type { ChildProcess } from "child_process";
import type { Browser } from "playwright";
import pino from "pino";
import { launchBrowser, stopXvfb } from "./browser-launch";
import { executeSteps } from "./execute-steps";
import { isRunTimedOut, runKey } from "./run-coordinator";

const logger = pino({ name: "intelligence-runner" });
const BASE = "https://buldorainvest.com";
const SCREENSHOT_DIR = "/tmp/intelligence-screenshots";
mkdirSync(SCREENSHOT_DIR, { recursive: true });

// All known routes on the site — seed for the AI
const SEED_PATHS = [
  "/", "/properties", "/partners", "/privacy-policy", "/terms",
  "/about", "/blog", "/contact", "/calculator",
  "/pt", "/es", "/pt/properties", "/es/properties",
  "/dashboard", "/login", "/register", "/signup",
  "/faq", "/how-it-works", "/invest",
];

type AIDecision = {
  target: string;
  testName: string;
  assertion: string;
  reasoning: string;
  checkType: "navigation" | "element" | "interaction" | "form" | "http";
  steps: string[];
};

/* The AI no longer writes JavaScript. It returns steps in the same plain command
   language the Playwright runner uses, and executeSteps() carries them out, only
   on buldorainvest.com. Nothing the model writes is executed as code. */
const STEP_PREFIXES = [
  "navigate to ", "go to ", "click ", "type ", "wait for ", "assert visible ",
  "assert text ", "assert title contains ", "assert url contains ", "screenshot", "wait ",
];
const MAX_STEPS = 15;

function validateDecision(raw: any): AIDecision {
  if (!raw || typeof raw !== "object") throw new Error("AI response is not an object");
  const target = String(raw.target ?? "");
  if (!target.startsWith("/")) throw new Error("target must be a path starting with /");
  if (!Array.isArray(raw.steps) || raw.steps.length === 0) throw new Error("steps must be a non-empty array");
  const steps = raw.steps
    .slice(0, MAX_STEPS)
    .map((step: unknown) => String(step).trim().slice(0, 300))
    .filter((step: string) => STEP_PREFIXES.some((p) => step.toLowerCase().startsWith(p)));
  if (steps.length === 0) throw new Error("no recognised steps");
  return {
    target,
    testName: String(raw.testName ?? "AI test").slice(0, 200),
    assertion: String(raw.assertion ?? "").slice(0, 500),
    reasoning: String(raw.reasoning ?? "").slice(0, 500),
    checkType: ["navigation", "element", "interaction", "form", "http"].includes(raw.checkType) ? raw.checkType : "navigation",
    steps,
  };
}

type MemorySnapshot = {
  paths: { path: string; timesVisited: number; timesFailed: number; lastTested: string | null }[];
  recentFailures: { path: string; testName: string; error: string }[];
  neverTested: string[];
};

async function loadMemory(): Promise<MemorySnapshot> {
  const rows = await db.select().from(testMemoryTable).orderBy(desc(testMemoryTable.timesVisited));

  const tested = rows.map((r) => ({
    path: r.path,
    timesVisited: r.timesVisited,
    timesFailed: r.timesFailed,
    lastTested: r.lastTestedAt ? r.lastTestedAt.toISOString() : null,
  }));

  const testedPaths = new Set(rows.map((r) => r.path));
  const neverTested = SEED_PATHS.filter((p) => !testedPaths.has(p));

  const recentResults = await db
    .select()
    .from(intelligenceResultsTable)
    .where(eq(intelligenceResultsTable.status, "failed"))
    .orderBy(desc(intelligenceResultsTable.completedAt))
    .limit(10);

  const recentFailures = recentResults.map((r) => ({
    path: r.target,
    testName: r.testName,
    error: r.errorMessage ?? r.logs ?? "unknown",
  }));

  return { paths: tested, recentFailures, neverTested };
}

async function askAI(memory: MemorySnapshot, iterationNum: number, runId: number): Promise<AIDecision> {

  const testedSummary = memory.paths
    .slice(0, 20)
    .map((p) => `  ${p.path}: visited ${p.timesVisited}x, failed ${p.timesFailed}x`)
    .join("\n");

  const failureSummary = memory.recentFailures
    .slice(0, 8)
    .map((f) => `  ${f.path} — "${f.testName}": ${f.error.slice(0, 100)}`)
    .join("\n");

  const neverTestedList = memory.neverTested.slice(0, 12).join(", ");

  const prompt = `You are an autonomous QA engineer exploring https://buldorainvest.com.
This is iteration ${iterationNum} of an automated test run (runId=${runId}).

TESTED PATHS (so far):
${testedSummary || "  (none yet)"}

NEVER TESTED PATHS:
  ${neverTestedList || "(all paths explored)"}

RECENT FAILURES:
${failureSummary || "  (none)"}

STRATEGY GUIDELINES:
- Prioritise never-tested paths first
- Revisit high-failure paths to confirm regressions
- Mix navigation, element presence, interaction, and HTTP checks
- After visiting a page, check something specific on it — not just that it loads
- Explore i18n routes (/pt, /es) if not tested
- Look for forms, CTAs, carousels, or interactive elements to verify

Return ONLY valid JSON (no markdown, no explanation), with this exact structure:
{
  "target": "/path-to-test",
  "testName": "Short descriptive test name",
  "assertion": "Human-readable: what you expect to be true",
  "reasoning": "1-2 sentences: why this test is valuable right now",
  "checkType": "navigation",
  "steps": ["navigate to /path-to-test", "assert visible h1", "assert title contains Buldora"]
}

Rules for steps (a list of plain commands, one action each, at most ${MAX_STEPS}):
- navigate to <path>          (paths only, for example /pt/properties; only ${BASE} is reachable)
- click <css selector>
- type <text> in <css selector>
- wait for <css selector>
- assert visible <css selector>
- assert text <css selector> contains <text>
- assert title contains <text>
- assert url contains <text>
- screenshot
- wait <milliseconds>         (up to 30000)
- The first step must be "navigate to" the target path.
- A test fails when an assertion fails or an element isn't found.
- Never submit forms, sign up, log in, or create, change or delete anything on the site. Reading and navigating only.`;

  let retries = 0;
  while (retries < 3) {
    try {
      const msg = await anthropic.messages.create({
        model: "claude-haiku-4-5",
        max_tokens: 1024,
        messages: [{ role: "user", content: prompt }],
      });

      const text = msg.content[0].type === "text" ? msg.content[0].text.trim() : "";
      // Strip any accidental markdown fences
      const clean = text.replace(/^```(?:json)?\n?/m, "").replace(/```$/m, "").trim();
      const decision = validateDecision(JSON.parse(clean));
      logger.info({ runId, iterationNum, target: decision.target, testName: decision.testName }, "AI decision made");
      return decision;
    } catch (err: any) {
      retries++;
      logger.warn({ runId, iterationNum, attempt: retries, err: err?.message }, "AI call failed, retrying");
      if (retries >= 3) throw new Error(`AI failed after 3 attempts: ${err?.message}`);
      await new Promise((r) => setTimeout(r, 1000 * retries));
    }
  }
  throw new Error("Unreachable");
}

async function upsertMemory(path: string, failed: boolean, durationMs: number) {
  const existing = await db.select().from(testMemoryTable).where(eq(testMemoryTable.path, path)).limit(1);

  if (existing.length === 0) {
    await db.insert(testMemoryTable).values({
      path,
      timesVisited: 1,
      timesFailed: failed ? 1 : 0,
      lastTestedAt: new Date(),
      avgDurationMs: durationMs,
    });
  } else {
    const row = existing[0];
    const newVisits = row.timesVisited + 1;
    const newFails = row.timesFailed + (failed ? 1 : 0);
    const newAvg = Math.round(((row.avgDurationMs ?? durationMs) * row.timesVisited + durationMs) / newVisits);
    await db
      .update(testMemoryTable)
      .set({
        timesVisited: newVisits,
        timesFailed: newFails,
        lastTestedAt: new Date(),
        avgDurationMs: newAvg,
      })
      .where(eq(testMemoryTable.id, row.id));
  }
}

function logResult(testName: string, status: "pass" | "fail", details: Record<string, unknown> = {}) {
  process.stdout.write(
    JSON.stringify({ test: testName, status, timestamp: Date.now(), ...details }) + "\n"
  );
}

// Active runs registry for cancellation
const activeRuns = new Map<number, { cancelled: boolean }>();

export function cancelIntelligenceRun(runId: number) {
  const handle = activeRuns.get(runId);
  if (handle) handle.cancelled = true;
}

export async function runIntelligenceLoop(runId: number, maxIterations: number) {
  let xvfbProc: ChildProcess | null = null;
  let browser: Browser | null = null;

  const handle = { cancelled: false };
  activeRuns.set(runId, handle);

  await db
    .update(intelligenceRunsTable)
    .set({ status: "running" })
    .where(eq(intelligenceRunsTable.id, runId));

  try {
    const key = runKey("ai", runId);
    const launched = await launchBrowser(runId + 300, "intelligence-runner", key);
    xvfbProc = launched.xvfbProc;
    browser = launched.browser;

    let passedCount = 0;
    let failedCount = 0;

    for (let i = 1; i <= maxIterations; i++) {
      if (isRunTimedOut(key)) break;
      if (handle.cancelled) {
        logger.info({ runId }, "Run cancelled by user");
        break;
      }

      // Update current iteration status
      await db
        .update(intelligenceRunsTable)
        .set({ currentTarget: `Thinking… (iteration ${i}/${maxIterations})` })
        .where(eq(intelligenceRunsTable.id, runId));

      // Load fresh memory each iteration
      const memory = await loadMemory();

      // Ask AI what to test
      let decision: AIDecision;
      try {
        decision = await askAI(memory, i, runId);
      } catch (err: any) {
        logger.error({ runId, i, err: err?.message }, "AI decision failed, skipping iteration");
        continue;
      }

      await db
        .update(intelligenceRunsTable)
        .set({ currentTarget: decision.target })
        .where(eq(intelligenceRunsTable.id, runId));

      // Re-launch browser if it crashed
      if (browser && !browser.isConnected()) {
        logger.warn({ runId }, "Browser disconnected, re-launching");
        try { await browser.close(); } catch { }
        const rel = await launchBrowser(runId + 300, "intelligence-runner-recovery", key);
        browser = rel.browser;
      }

      const context = await browser!.newContext({
        ignoreHTTPSErrors: true,
        viewport: { width: 1280, height: 720 },
      });
      const page = await context.newPage();

      const jsErrors: { message: string; stack?: string }[] = [];
      const consoleLogs: { type: string; text: string }[] = [];
      const responses: { url: string; status: number }[] = [];

      page.on("pageerror", (err) => jsErrors.push({ message: err.message, stack: err.stack }));
      page.on("console", (msg) => consoleLogs.push({ type: msg.type(), text: msg.text() }));
      page.on("response", (resp) => {
        const url = resp.url();
        if (url.includes("buldorainvest.com") && !url.match(/\.(png|jpg|gif|svg|woff|css|ico)/)) {
          responses.push({ url, status: resp.status() });
        }
      });

      let screenshotPath: string | null = null;
      let currentUrl = BASE;
      const testStart = Date.now();

      try {
        // Carry out the AI's plain-text steps (no code execution). A failed
        // assertion or missing element throws and is recorded below as a failure.
        const execution = await executeSteps(page, decision.steps, BASE);
        const result = { ok: true, logs: execution.logs };
        currentUrl = page.url();
        const durationMs = Date.now() - testStart;
        const status = result.ok ? "passed" : "failed";

        if (!result.ok) {
          screenshotPath = `${SCREENSHOT_DIR}/${Date.now()}.png`;
          await page.screenshot({ path: screenshotPath, fullPage: false }).catch(() => { screenshotPath = null; });
        }

        if (result.ok) passedCount++; else failedCount++;

        const lastResponse = responses.at(-1);
        const errorResponses = responses.filter((r) => r.status >= 400);
        let enrichedLogs = result.logs ?? "";
        if (jsErrors.length > 0) enrichedLogs += `\nJS Errors: ${jsErrors.map((e) => e.message).join("; ")}`;
        if (errorResponses.length > 0) enrichedLogs += `\nHTTP Errors: ${errorResponses.map((r) => `${r.status} ${r.url}`).join("; ")}`;

        logResult(decision.testName, status === "passed" ? "pass" : "fail", {
          runId, runner: "intelligence", iteration: i,
          target: decision.target, checkType: decision.checkType,
          durationMs, url: currentUrl, reasoning: decision.reasoning,
          ...(lastResponse ? { responseCode: lastResponse.status } : {}),
          ...(screenshotPath ? { screenshotPath } : {}),
        });

        await db.insert(intelligenceResultsTable).values({
          runId, iterationNum: i,
          testName: decision.testName,
          target: decision.target,
          assertion: decision.assertion,
          status,
          durationMs,
          errorMessage: null,
          logs: enrichedLogs || null,
          screenshotPath,
          url: currentUrl,
          responseCode: lastResponse?.status ?? null,
          jsErrors: jsErrors.length > 0 ? (jsErrors as any) : null,
          consoleLogs: consoleLogs.length > 0 ? (consoleLogs as any) : null,
          aiReasoning: decision.reasoning,
          aiCode: decision.steps.join("\n"),
          completedAt: new Date(),
        });

        await db
          .update(intelligenceRunsTable)
          .set({ totalTests: i, passedTests: passedCount, failedTests: failedCount })
          .where(eq(intelligenceRunsTable.id, runId));

        await upsertMemory(decision.target, !result.ok, durationMs);
        logger.info({ runId, i, target: decision.target, status, durationMs }, "Intelligence test complete");

      } catch (err: any) {
        const durationMs = Date.now() - testStart;
        failedCount++;

        try {
          currentUrl = page.url();
          screenshotPath = `${SCREENSHOT_DIR}/${Date.now()}.png`;
          await page.screenshot({ path: screenshotPath, fullPage: false });
        } catch { screenshotPath = null; }

        logResult(decision.testName, "fail", {
          runId, runner: "intelligence", iteration: i,
          target: decision.target, durationMs, error: err?.message,
        });

        await db.insert(intelligenceResultsTable).values({
          runId, iterationNum: i,
          testName: decision.testName,
          target: decision.target,
          assertion: decision.assertion,
          status: "failed",
          durationMs,
          errorMessage: err?.message ?? String(err),
          logs: null,
          screenshotPath,
          url: currentUrl,
          responseCode: null,
          jsErrors: jsErrors.length > 0 ? (jsErrors as any) : null,
          consoleLogs: consoleLogs.length > 0 ? (consoleLogs as any) : null,
          aiReasoning: decision.reasoning,
          aiCode: decision.steps.join("\n"),
          completedAt: new Date(),
        });

        await db
          .update(intelligenceRunsTable)
          .set({ totalTests: i, passedTests: passedCount, failedTests: failedCount })
          .where(eq(intelligenceRunsTable.id, runId));

        await upsertMemory(decision.target, true, durationMs);
        logger.error({ runId, i, target: decision.target, err: err?.message }, "Intelligence test threw");
      } finally {
        await page.close().catch(() => { });
        await context.close().catch(() => { });
      }
    }

    // Generate final summary via AI
    const memory = await loadMemory();
    const totalRan = passedCount + failedCount;
    const summaryPrompt = `You are a QA analyst. Summarise this test run in 2 sentences for a dashboard.
Run: ${totalRan} tests, ${passedCount} passed, ${failedCount} failed.
Failures: ${memory.recentFailures.slice(0, 5).map((f) => f.testName).join(", ") || "none"}
Be concise and technical. Mention specific patterns or failures if notable.`;

    let summary = `${totalRan} tests run — ${passedCount} passed, ${failedCount} failed.`;
    try {
      const msg = await anthropic.messages.create({
        model: "claude-haiku-4-5",
        max_tokens: 200,
        messages: [{ role: "user", content: summaryPrompt }],
      });
      if (msg.content[0].type === "text") summary = msg.content[0].text.trim();
    } catch { /* use default summary */ }

    if (isRunTimedOut(key)) return; // the timeout handler already recorded the outcome
    const finalStatus = handle.cancelled ? "cancelled" : "completed";
    await db
      .update(intelligenceRunsTable)
      .set({
        status: finalStatus,
        totalTests: passedCount + failedCount,
        passedTests: passedCount,
        failedTests: failedCount,
        currentTarget: null,
        summary,
        completedAt: new Date(),
      })
      .where(eq(intelligenceRunsTable.id, runId));

    logger.info({ runId, passedCount, failedCount, summary }, "Intelligence run complete");

  } catch (err: any) {
    logger.error({ runId, err: err?.message }, "Intelligence runner fatal error");
    if (!isRunTimedOut(runKey("ai", runId))) {
      await db
        .update(intelligenceRunsTable)
        .set({ status: "error", summary: `Run failed: ${err?.message ?? "unknown error"}`, completedAt: new Date() })
        .where(eq(intelligenceRunsTable.id, runId));
    }
  } finally {
    activeRuns.delete(runId);
    if (browser) { try { await browser.close(); } catch { } }
    stopXvfb(xvfbProc);
  }
}
