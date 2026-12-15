import { db } from "@workspace/db";
import {
  testRunsTable,
  stressRunsTable,
  deterministicRunsTable,
  intelligenceRunsTable,
} from "@workspace/db/schema";
import { and, eq, inArray, lt } from "drizzle-orm";
import { logger } from "./logger";
import { RUN_TIMEOUT_MS } from "./run-coordinator";

export const TIMEOUT_MESSAGE = "Timed out after 10 minutes";
const OPEN = ["pending", "running"];

/* Marks a single run as ended with an error (timeout or crash). Only runs that are
   still pending or running are touched, so a finished result is never overwritten. */

export function markTestRunEnded(id: number) {
  return db.update(testRunsTable)
    .set({ status: "error", completedAt: new Date() })
    .where(and(eq(testRunsTable.id, id), inArray(testRunsTable.status, OPEN)));
}

export function markStressRunEnded(id: number) {
  return db.update(stressRunsTable)
    .set({ status: "error", completedAt: new Date() })
    .where(and(eq(stressRunsTable.id, id), inArray(stressRunsTable.status, OPEN)));
}

export function markDeterministicRunEnded(id: number) {
  return db.update(deterministicRunsTable)
    .set({ status: "error", completedAt: new Date() })
    .where(and(eq(deterministicRunsTable.id, id), inArray(deterministicRunsTable.status, OPEN)));
}

export function markAiRunEnded(id: number, message: string) {
  return db.update(intelligenceRunsTable)
    .set({ status: "error", summary: message, currentTarget: null, completedAt: new Date() })
    .where(and(eq(intelligenceRunsTable.id, id), inArray(intelligenceRunsTable.status, OPEN)));
}

/**
 * On startup, any run still "pending" or "running" from more than 10 minutes ago
 * can't finish (the process that ran it is gone), so mark it as an error.
 */
export async function cleanupStaleRuns(): Promise<void> {
  const cutoff = new Date(Date.now() - RUN_TIMEOUT_MS);
  try {
    const tests = await db.update(testRunsTable)
      .set({ status: "error", completedAt: new Date() })
      .where(and(inArray(testRunsTable.status, OPEN), lt(testRunsTable.createdAt, cutoff)))
      .returning({ id: testRunsTable.id });
    const stress = await db.update(stressRunsTable)
      .set({ status: "error", completedAt: new Date() })
      .where(and(inArray(stressRunsTable.status, OPEN), lt(stressRunsTable.createdAt, cutoff)))
      .returning({ id: stressRunsTable.id });
    const deterministic = await db.update(deterministicRunsTable)
      .set({ status: "error", completedAt: new Date() })
      .where(and(inArray(deterministicRunsTable.status, OPEN), lt(deterministicRunsTable.createdAt, cutoff)))
      .returning({ id: deterministicRunsTable.id });
    const ai = await db.update(intelligenceRunsTable)
      .set({ status: "error", summary: TIMEOUT_MESSAGE, currentTarget: null, completedAt: new Date() })
      .where(and(inArray(intelligenceRunsTable.status, OPEN), lt(intelligenceRunsTable.createdAt, cutoff)))
      .returning({ id: intelligenceRunsTable.id });
    const total = tests.length + stress.length + deterministic.length + ai.length;
    if (total > 0) {
      logger.warn(
        { tests: tests.map((r) => r.id), stress: stress.map((r) => r.id), deterministic: deterministic.map((r) => r.id), ai: ai.map((r) => r.id) },
        "Marked stale runs as error",
      );
    }
  } catch (err) {
    logger.error({ err }, "Stale run cleanup failed");
  }
}
