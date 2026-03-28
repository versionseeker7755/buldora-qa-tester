import { useQueryClient } from "@tanstack/react-query";
import {
  useListTestSuites,
  useCreateTestSuite,
  useDeleteTestSuite,
  useRunTestSuite,
  getListTestSuitesQueryKey,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";

export function useSuites() {
  return useListTestSuites();
}

export function useCreateSuite() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useCreateTestSuite({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListTestSuitesQueryKey() });
        toast({
          title: "Suite Created",
          description: "Test suite has been successfully created.",
        });
      },
      onError: (err: any) => {
        toast({
          variant: "destructive",
          title: "Failed to create suite",
          description: err.message || "An unexpected error occurred.",
        });
      }
    }
  });
}

export function useDeleteSuite() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useDeleteTestSuite({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListTestSuitesQueryKey() });
        toast({
          title: "Suite Deleted",
          description: "Test suite has been removed.",
        });
      }
    }
  });
}

export function useTriggerSuiteRun() {
  const { toast } = useToast();

  return useRunTestSuite({
    mutation: {
      onSuccess: () => {
        toast({
          title: "Run Triggered",
          description: "Test suite execution has started.",
        });
      },
      onError: (err: any) => {
        toast({
          variant: "destructive",
          title: "Failed to trigger run",
          description: err.message || "An unexpected error occurred.",
        });
      }
    }
  });
}
