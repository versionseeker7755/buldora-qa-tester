import { pgTable, text, serial, integer, timestamp, jsonb } from "drizzle-orm/pg-core";

export const deterministicRunsTable = pgTable("deterministic_runs", {
  id: serial("id").primaryKey(),
  runnerType: text("runner_type").notNull(),
  category: text("category").notNull(),
  label: text("label").notNull(),
  status: text("status").notNull().default("pending"),
  passedCount: integer("passed_count").notNull().default(0),
  failedCount: integer("failed_count").notNull().default(0),
  totalCount: integer("total_count").notNull().default(0),
  durationMs: integer("duration_ms"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const deterministicResultsTable = pgTable("deterministic_results", {
  id: serial("id").primaryKey(),
  runId: integer("run_id")
    .notNull()
    .references(() => deterministicRunsTable.id, { onDelete: "cascade" }),
  testName: text("test_name").notNull(),
  assertion: text("assertion"),
  status: text("status").notNull(),
  durationMs: integer("duration_ms"),
  errorMessage: text("error_message"),
  logs: text("logs"),
  screenshotPath: text("screenshot_path"),
  url: text("url"),
  responseCode: integer("response_code"),
  jsErrors: jsonb("js_errors"),
  consoleLogs: jsonb("console_logs"),
  completedAt: timestamp("completed_at"),
});

export type DeterministicRun = typeof deterministicRunsTable.$inferSelect;
export type DeterministicResult = typeof deterministicResultsTable.$inferSelect;
