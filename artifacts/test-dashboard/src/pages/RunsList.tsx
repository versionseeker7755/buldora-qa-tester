import { useRuns } from "@/hooks/use-test-runs";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/StatusBadge";
import { Link } from "wouter";
import { formatDistanceToNow, format } from "date-fns";
import { formatDuration } from "@/lib/utils";
import { ChevronRight, FileX } from "lucide-react";
import { motion } from "framer-motion";

export default function RunsList() {
  const { data: runs, isLoading } = useRuns();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-display font-bold">Execution History</h1>
        <p className="text-muted-foreground mt-1">Review past test runs and their outcomes.</p>
      </div>

      {isLoading ? (
        <div className="animate-pulse space-y-2">
          {[1, 2, 3, 4, 5].map(i => (
            <div key={i} className="h-16 bg-card rounded-xl border border-border"></div>
          ))}
        </div>
      ) : runs?.length === 0 ? (
        <Card className="border-dashed border-2 bg-transparent text-center p-12">
          <FileX className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
          <h3 className="text-lg font-bold">No runs recorded</h3>
          <p className="text-muted-foreground mt-2">Trigger a suite to see results here.</p>
        </Card>
      ) : (
        <div className="bg-card rounded-2xl border border-border overflow-x-auto shadow-xl shadow-black/10">
          {/* min width keeps the columns readable on phones; the table scrolls sideways instead */}
          <div className="min-w-[640px]">
          <div className="grid grid-cols-12 gap-4 p-4 border-b border-border bg-secondary/30 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <div className="col-span-1 text-center">ID</div>
            <div className="col-span-4">Suite Name</div>
            <div className="col-span-2">Status</div>
            <div className="col-span-2">Results</div>
            <div className="col-span-2">Date</div>
            <div className="col-span-1"></div>
          </div>
          
          <div className="divide-y divide-border">
            {runs?.map((run, i) => (
              <Link key={run.id} href={`/runs/${run.id}`}>
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: i * 0.03 }}
                  className="grid grid-cols-12 gap-4 p-4 items-center hover:bg-secondary/40 transition-colors cursor-pointer group"
                >
                  <div className="col-span-1 text-center font-mono text-sm text-muted-foreground">
                    #{run.id}
                  </div>
                  <div className="col-span-4 font-medium text-foreground truncate">
                    {run.suiteName}
                  </div>
                  <div className="col-span-2">
                    <StatusBadge status={run.status} />
                  </div>
                  <div className="col-span-2 flex items-center gap-2 text-sm">
                    <span className="text-success font-medium">{run.passedCount}</span>
                    <span className="text-muted-foreground">/</span>
                    <span className="text-destructive font-medium">{run.failedCount}</span>
                    <span className="text-muted-foreground text-xs ml-2">({run.totalCount})</span>
                  </div>
                  <div className="col-span-2 text-sm text-muted-foreground flex flex-col">
                    <span>{run.createdAt ? formatDistanceToNow(new Date(run.createdAt), { addSuffix: true }) : '-'}</span>
                    <span className="text-xs">{formatDuration(run.durationMs)}</span>
                  </div>
                  <div className="col-span-1 flex justify-end">
                    <ChevronRight className="w-5 h-5 text-muted-foreground group-hover:text-primary transition-colors" />
                  </div>
                </motion.div>
              </Link>
            ))}
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
