import { logger } from "./logger";
import { closeRunBrowserResources } from "./browser-launch";

/**
 * One run at a time, with a hard 10-minute limit.
 * Runs are identified by a key such as "test:12" or "ai:4", because each run
 * type has its own table and ids overlap between them.
 */
export const RUN_TIMEOUT_MS = 10 * 60 * 1000;

let activeRun: string | null = null;
const timedOutRuns = new Set<string>();

export function runKey(kind: "test" | "stress" | "deterministic" | "ai", id: number): string {
  return `${kind}:${id}`;
}

export function activeRunKey(): string | null {
  return activeRun;
}

export function tryAcquireRunSlot(): boolean {
  if (activeRun) return false;
  activeRun = "starting";
  return true;
}

export function releaseRunSlot(): void {
  activeRun = null;
}

export function isRunTimedOut(key: string): boolean {
  return timedOutRuns.has(key);
}

/**
 * Starts a run in the background after the slot was acquired. On timeout it
 * closes the run's browser, calls markTimedOut, and frees the slot even if the
 * run itself is still stuck.
 */
export function scheduleRun(
  key: string,
  run: () => Promise<void>,
  markTimedOut: () => Promise<unknown>,
  markFailed: (error: unknown) => Promise<unknown>,
): void {
  activeRun = key;
  let finished = false;

  const timer = setTimeout(() => {
    if (finished) return;
    timedOutRuns.add(key);
    void (async () => {
      await closeRunBrowserResources(key);
      await markTimedOut();
      logger.error({ key }, "Run timed out after 10 minutes");
    })()
      .catch((error) => logger.error({ key, error }, "Failed to finalize timed-out run"))
      .finally(() => {
        if (activeRun === key) releaseRunSlot();
      });
  }, RUN_TIMEOUT_MS);

  void Promise.resolve()
    .then(run)
    .catch(async (error) => {
      logger.error({ key, error }, "Background run failed");
      if (!timedOutRuns.has(key)) await markFailed(error).catch(() => undefined);
    })
    .finally(() => {
      finished = true;
      clearTimeout(timer);
      if (activeRun === key) releaseRunSlot();
      // Keep the timed-out marker briefly so late writes from the stuck run are skipped.
      setTimeout(() => timedOutRuns.delete(key), 60_000);
    });
}
