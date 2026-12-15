import { logger } from "./logger";
import { closeRunBrowserResources } from "./browser-launch";

const RUN_TIMEOUT_MS = 10 * 60 * 1000;
let activeRun = false;
const timedOutRuns = new Set<number>();

export function tryAcquireRunSlot(): boolean {
  if (activeRun) return false;
  activeRun = true;
  return true;
}

export function releaseRunSlot(): void {
  activeRun = false;
}

export function isRunTimedOut(runId: number): boolean {
  return timedOutRuns.has(runId);
}

export function scheduleRun(
  runId: number,
  run: () => Promise<void>,
  markTimedOut: () => Promise<unknown>,
  markFailed: (error: unknown) => Promise<unknown>,
): void {
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    timedOutRuns.add(runId);
    void (async () => {
      await closeRunBrowserResources(runId);
      await markTimedOut();
      logger.error({ runId }, "Run timed out after 10 minutes");
      releaseRunSlot();
    })().catch((error) => {
      logger.error({ runId, error }, "Failed to finalize timed-out run");
      releaseRunSlot();
    });
  }, RUN_TIMEOUT_MS);

  void Promise.resolve()
    .then(run)
    .catch(async (error) => {
      logger.error({ runId, error }, "Background run failed");
      if (!timedOut) await markFailed(error);
    })
    .finally(() => {
      clearTimeout(timer);
      if (!timedOut) releaseRunSlot();
      timedOutRuns.delete(runId);
    });
}
