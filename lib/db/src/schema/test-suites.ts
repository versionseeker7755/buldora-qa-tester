import { pgTable, text, serial, integer, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const testSuitesTable = pgTable("test_suites", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  targetUrl: text("target_url").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const testCasesTable = pgTable("test_cases", {
  id: serial("id").primaryKey(),
  suiteId: integer("suite_id").notNull().references(() => testSuitesTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  steps: text("steps").notNull(),
  order: integer("order").notNull().default(0),
});

export const testRunsTable = pgTable("test_runs", {
  id: serial("id").primaryKey(),
  suiteId: integer("suite_id").notNull().references(() => testSuitesTable.id, { onDelete: "cascade" }),
  suiteName: text("suite_name"),
  status: text("status").notNull().default("pending"),
  passedCount: integer("passed_count").notNull().default(0),
  failedCount: integer("failed_count").notNull().default(0),
  totalCount: integer("total_count").notNull().default(0),
  durationMs: integer("duration_ms"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const testCaseResultsTable = pgTable("test_case_results", {
  id: serial("id").primaryKey(),
  runId: integer("run_id").notNull().references(() => testRunsTable.id, { onDelete: "cascade" }),
  testCaseId: integer("test_case_id").notNull().references(() => testCasesTable.id, { onDelete: "cascade" }),
  status: text("status").notNull(),
  durationMs: integer("duration_ms"),
  errorMessage: text("error_message"),
  screenshotPath: text("screenshot_path"),
  logs: text("logs"),
  consoleLogs: jsonb("console_logs"),
  pageErrors: jsonb("page_errors"),
  stepsCompleted: integer("steps_completed").notNull().default(0),
  stepsFailed: integer("steps_failed").notNull().default(0),
  completedAt: timestamp("completed_at"),
});

export const insertTestSuiteSchema = createInsertSchema(testSuitesTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertTestCaseSchema = createInsertSchema(testCasesTable).omit({ id: true });
export const insertTestRunSchema = createInsertSchema(testRunsTable).omit({ id: true, createdAt: true });
export const insertTestCaseResultSchema = createInsertSchema(testCaseResultsTable).omit({ id: true });

export type TestSuite = typeof testSuitesTable.$inferSelect;
export type InsertTestSuite = z.infer<typeof insertTestSuiteSchema>;
export type TestCase = typeof testCasesTable.$inferSelect;
export type InsertTestCase = z.infer<typeof insertTestCaseSchema>;
export type TestRun = typeof testRunsTable.$inferSelect;
export type InsertTestRun = z.infer<typeof insertTestRunSchema>;
export type TestCaseResult = typeof testCaseResultsTable.$inferSelect;
export type InsertTestCaseResult = z.infer<typeof insertTestCaseResultSchema>;
