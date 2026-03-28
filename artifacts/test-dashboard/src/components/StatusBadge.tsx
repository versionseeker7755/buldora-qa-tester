import { Badge } from "@/components/ui/badge";
import { CheckCircle2, XCircle, Clock, AlertCircle, PlayCircle } from "lucide-react";

type Status = "pending" | "running" | "passed" | "failed" | "error" | "skipped";

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const config = {
    passed: { variant: "success" as const, icon: CheckCircle2, label: "Passed" },
    failed: { variant: "destructive" as const, icon: XCircle, label: "Failed" },
    error: { variant: "destructive" as const, icon: AlertCircle, label: "Error" },
    running: { variant: "running" as const, icon: PlayCircle, label: "Running" },
    pending: { variant: "warning" as const, icon: Clock, label: "Pending" },
    skipped: { variant: "secondary" as const, icon: Clock, label: "Skipped" },
  };

  const { variant, icon: Icon, label } = config[status] || config.pending;

  return (
    <Badge variant={variant} className={className}>
      <Icon className="w-3 h-3 mr-1.5" />
      {label}
    </Badge>
  );
}
