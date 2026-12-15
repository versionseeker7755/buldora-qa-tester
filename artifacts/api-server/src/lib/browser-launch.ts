import { chromium, type Browser } from "playwright";
import { spawn, execSync, type ChildProcess } from "node:child_process";
import { logger } from "./logger";

// Stability flags that help in containerised / low-resource environments.
// NOTE: --single-process is intentionally omitted — it causes Chromium to die
// when the first page context is closed, preventing multi-test runs.
const CHROME_ARGS = [
  "--no-sandbox",
  "--disable-setuid-sandbox",
  "--disable-dev-shm-usage",
  "--disable-gpu",
  "--disable-software-rasterizer",
  "--no-first-run",
  "--no-zygote",
];

function resolveChromiumPath(): string | undefined {
  for (const cmd of ["chromium", "chromium-browser", "google-chrome"]) {
    try {
      return execSync(`which ${cmd}`, { encoding: "utf8" }).trim();
    } catch { /* try next */ }
  }
  return undefined;
}

function startXvfb(display: number): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      "Xvfb",
      [`:${display}`, "-screen", "0", "1920x1080x24", "-ac", "+extension", "GLX"],
      { detached: false, stdio: "ignore" }
    );
    proc.on("error", (err) => reject(err));
    setTimeout(() => resolve(proc), 800);
  });
}

function stopXvfb(proc: ChildProcess | null): void {
  if (!proc) return;
  try { proc.kill("SIGTERM"); } catch { /* ignore */ }
}

export type LaunchResult = {
  browser: Browser;
  xvfbProc: ChildProcess | null;
  headless: boolean;
};

const activeResources = new Map<string, { browser: Browser; xvfbProc: ChildProcess | null }>();

/**
 * Launches Chromium with a two-stage strategy:
 *   1. Try Xvfb + system Chromium (headful, real browser experience)
 *   2. On any failure, fall back to Playwright's bundled headless binary
 */
export async function launchBrowser(
  displayNum: number,
  label: string,
  runKey?: string,
): Promise<LaunchResult> {
  const systemChromiumPath = resolveChromiumPath();
  const displayEnv = `:${displayNum}`;

  // --- Attempt 1: headful via Xvfb + system Chromium ---
  if (systemChromiumPath) {
    let xvfbProc: ChildProcess | null = null;
    try {
      xvfbProc = await startXvfb(displayNum);
      logger.info({ label, display: displayEnv, binary: systemChromiumPath }, "Xvfb started, launching system Chromium");

      const browser = await chromium.launch({
        headless: false,
        executablePath: systemChromiumPath,
        args: CHROME_ARGS,
        env: { ...process.env, DISPLAY: displayEnv },
        timeout: 15000,
      });
      if (runKey !== undefined) activeResources.set(runKey, { browser, xvfbProc });
      return { browser, xvfbProc, headless: false };
    } catch (err: any) {
      logger.warn({ label, err: err?.message }, "Headful launch failed, falling back to headless");
      stopXvfb(xvfbProc);
    }
  } else {
    logger.warn({ label }, "No system Chromium found, going straight to headless");
  }

  // --- Fallback: Playwright bundled headless Chromium ---
  logger.info({ label }, "Launching Playwright bundled headless Chromium");
  const browser = await chromium.launch({
    headless: true,
    args: CHROME_ARGS,
    timeout: 15000,
  });
  if (runKey !== undefined) activeResources.set(runKey, { browser, xvfbProc: null });
  return { browser, xvfbProc: null, headless: true };
}

export { stopXvfb };

export async function closeRunBrowserResources(runKey: string): Promise<void> {
  const resources = activeResources.get(runKey);
  if (!resources) return;
  activeResources.delete(runKey);
  try {
    await resources.browser.close();
  } catch {
    // Browser may already be disconnected.
  }
  stopXvfb(resources.xvfbProc);
}
