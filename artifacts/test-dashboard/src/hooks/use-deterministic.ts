import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

async function apiFetch(path: string, opts?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as any).error ?? `HTTP ${res.status}`);
  }
  return res.json();
}

export type DeterministicRun = {
  id: number;
  runnerType: "jest" | "cypress";
  category: string;
  label: string;
  status: string;
  passedCount: number;
  failedCount: number;
  totalCount: number;
  durationMs: number | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
};

export type DeterministicResult = {
  id: number;
  runId: number;
  testName: string;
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
  completedAt: string | null;
};

export type DeterministicRunDetail = DeterministicRun & { results: DeterministicResult[] };

export function useDeterministicRuns(runnerType?: string) {
  return useQuery<DeterministicRun[]>({
    queryKey: ["deterministic-runs", runnerType],
    queryFn: () => apiFetch(`/api/deterministic-runs${runnerType ? `?runnerType=${runnerType}` : ""}`),
    refetchInterval: (query) => {
      const rows = (query.state.data as DeterministicRun[] | undefined);
      const hasRunning = rows?.some((r) => r.status === "running" || r.status === "pending");
      return hasRunning ? 2000 : 8000;
    },
  });
}

export function useDeterministicRunDetail(id: number) {
  return useQuery<DeterministicRunDetail>({
    queryKey: ["deterministic-run", id],
    queryFn: () => apiFetch(`/api/deterministic-runs/${id}`),
    enabled: id > 0,
    refetchInterval: (query) => {
      const d = query.state.data as DeterministicRunDetail | undefined;
      return d?.status === "running" || d?.status === "pending" ? 2000 : false;
    },
  });
}

export function useTriggerDeterministicRun() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args: { runnerType: string; category: string }) =>
      apiFetch("/api/deterministic-runs", { method: "POST", body: JSON.stringify(args) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["deterministic-runs"] });
    },
  });
}
