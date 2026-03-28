import { pgTable, serial, text, integer, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const intelligenceRunsTable = pgTable("intelligence_runs", {
  id: serial("id").primaryKey(),
  status: text("status").notNull().default("pending"),
  totalTests: integer("total_tests").notNull().default(0),
  passedTests: integer("passed_tests").notNull().default(0),
  failedTests: integer("failed_tests").notNull().default(0),
  maxIterations: integer("max_iterations").notNull().default(10),
  currentTarget: text("current_target"),
  model: text("model").notNull().default("claude-haiku-4-5"),
  summary: text("summary"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
});

export const intelligenceResultsTable = pgTable("intelligence_results", {
  id: serial("id").primaryKey(),
  runId: integer("run_id").notNull().references(() => intelligenceRunsTable.id),
  iterationNum: integer("iteration_num").notNull(),
  testName: text("test_name").notNull(),
  target: text("target").notNull(),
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
  aiReasoning: text("ai_reasoning"),
  aiCode: text("ai_code"),
  completedAt: timestamp("completed_at"),
});

export const testMemoryTable = pgTable("test_memory", {
  id: serial("id").primaryKey(),
  path: text("path").notNull().unique(),
  timesVisited: integer("times_visited").notNull().default(0),
  timesFailed: integer("times_failed").notNull().default(0),
  lastTestedAt: timestamp("last_tested_at"),
  avgDurationMs: integer("avg_duration_ms"),
  tags: jsonb("tags"),
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertIntelligenceRunSchema = createInsertSchema(intelligenceRunsTable).omit({ id: true, createdAt: true });
export const insertIntelligenceResultSchema = createInsertSchema(intelligenceResultsTable).omit({ id: true });
export const insertTestMemorySchema = createInsertSchema(testMemoryTable).omit({ id: true, createdAt: true });

export type IntelligenceRun = typeof intelligenceRunsTable.$inferSelect;
export type IntelligenceResult = typeof intelligenceResultsTable.$inferSelect;
export type TestMemory = typeof testMemoryTable.$inferSelect;
