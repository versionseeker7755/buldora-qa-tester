import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const API = `${BASE}/api`;

export type IntelligenceRun = {
  id: number;
  status: string;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  maxIterations: number;
  currentTarget: string | null;
  model: string;
  summary: string | null;
  createdAt: string;
  completedAt: string | null;
};

export type IntelligenceResult = {
  id: number;
  runId: number;
  iterationNum: number;
  testName: string;
  target: string;
  assertion: string | null;
  status: string;
  durationMs: number | null;
  errorMessage: string | null;
  logs: string | null;
  screenshotPath: string | null;
  url: string | null;
  responseCode: number | null;
  jsErrors: { message: string; stack?: string }[] | null;
  consoleLogs: { type: string; text: string }[] | null;
  aiReasoning: string | null;
  aiCode: string | null;
  completedAt: string | null;
};

export type IntelligenceRunDetail = IntelligenceRun & { results: IntelligenceResult[] };

export type TestMemoryEntry = {
  id: number;
  path: string;
  timesVisited: number;
  timesFailed: number;
  lastTestedAt: string | null;
  avgDurationMs: number | null;
  createdAt: string;
};

export function useIntelligenceRuns() {
  return useQuery<IntelligenceRun[]>({
    queryKey: ["intelligence-runs"],
    queryFn: () => fetch(`${API}/intelligence-runs`).then((r) => r.json()),
    refetchInterval: (query) => {
      const data = query.state.data as IntelligenceRun[] | undefined;
      const hasLive = data?.some((r) => r.status === "running" || r.status === "pending");
      return hasLive ? 3000 : false;
    },
  });
}

export function useIntelligenceRunDetail(id: number | null) {
  return useQuery<IntelligenceRunDetail>({
    queryKey: ["intelligence-runs", id],
    queryFn: () => fetch(`${API}/intelligence-runs/${id}`).then((r) => r.json()),
    enabled: id !== null,
    refetchInterval: (query) => {
      const data = query.state.data as IntelligenceRunDetail | undefined;
      const live = data?.status === "running" || data?.status === "pending";
      return live ? 2500 : false;
    },
  });
}

export function useTestMemory() {
  return useQuery<TestMemoryEntry[]>({
    queryKey: ["test-memory"],
    queryFn: () => fetch(`${API}/test-memory`).then((r) => r.json()),
    refetchInterval: 10000,
  });
}

export function useTriggerIntelligenceRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { maxIterations: number }) =>
      fetch(`${API}/intelligence-runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).then((r) => r.json()),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["intelligence-runs"] });
    },
  });
}

export function useCancelIntelligenceRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      fetch(`${API}/intelligence-runs/${id}/cancel`, { method: "POST" }).then((r) => r.json()),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["intelligence-runs"] });
    },
  });
}

export function screenshotUrl(path: string | null): string | null {
  if (!path) return null;
  const filename = path.split("/").at(-1);
  if (!filename) return null;
  return `${BASE}/api/intelligence-screenshots/${filename}`;
}
