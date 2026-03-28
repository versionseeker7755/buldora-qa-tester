import {
  useListTestRuns,
  useGetTestRun,
} from "@workspace/api-client-react";

export function useRuns(suiteId?: number, limit?: number) {
  return useListTestRuns(
    { suiteId, limit },
    {
      query: {
        // Poll list slightly if we want live updates on the dashboard, but mostly static is fine
        refetchInterval: 10000, 
      }
    }
  );
}

export function useRunDetail(id: number) {
  return useGetTestRun(id, {
    query: {
      // Aggressive polling when the test is running or pending
      refetchInterval: (query) => {
        const status = query.state.data?.status;
        if (status === "running" || status === "pending") {
          return 2000; // Poll every 2 seconds
        }
        return false; // Disable polling when complete
      },
    },
  });
}
