import { pgTable, text, serial, integer, timestamp, jsonb } from "drizzle-orm/pg-core";
import { testSuitesTable } from "./test-suites";

export const stressRunsTable = pgTable("stress_runs", {
  id: serial("id").primaryKey(),
  suiteId: integer("suite_id").notNull().references(() => testSuitesTable.id, { onDelete: "cascade" }),
  suiteName: text("suite_name").notNull(),
  targetUrl: text("target_url").notNull(),
  concurrency: integer("concurrency").notNull().default(20),
  status: text("status").notNull().default("pending"),
  successCount: integer("success_count").notNull().default(0),
  failedCount: integer("failed_count").notNull().default(0),
  avgDurationMs: integer("avg_duration_ms"),
  minDurationMs: integer("min_duration_ms"),
  maxDurationMs: integer("max_duration_ms"),
  results: jsonb("results"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type StressRun = typeof stressRunsTable.$inferSelect;
