import { useRunDetail } from "@/hooks/use-test-runs";
import { useParams, Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDuration } from "@/lib/utils";
import { ArrowLeft, Clock, Calendar, CheckCircle2, XCircle, Terminal, AlertTriangle, MonitorX, ListChecks } from "lucide-react";
import { format } from "date-fns";

type ConsoleEntry = { type: string; text: string; timestamp: string };
type PageError = { message: string; stack?: string; timestamp: string };

export default function RunDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: run, isLoading, error } = useRunDetail(parseInt(id!));

  if (isLoading) return <div className="p-12 text-center animate-pulse text-muted-foreground">Loading run details...</div>;
  if (error || !run) return <div className="p-12 text-center text-destructive">Failed to load run details.</div>;

  const isRunning = run.status === "running" || run.status === "pending";

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/runs" className="p-2 hover:bg-secondary rounded-full transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-display font-bold">Run #{run.id}</h1>
            <StatusBadge status={run.status} className="text-sm px-3 py-1" />
          </div>
          <p className="text-muted-foreground mt-1 font-medium">{run.suiteName}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="md:col-span-1 bg-secondary/20">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-background flex items-center justify-center">
              <Calendar className="w-5 h-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">Started</p>
              <p className="text-sm font-medium">{run.startedAt ? format(new Date(run.startedAt), "MMM d, HH:mm:ss") : '-'}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="md:col-span-1 bg-secondary/20">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-background flex items-center justify-center">
              <Clock className="w-5 h-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">Duration</p>
              <p className="text-sm font-medium">{isRunning ? 'Running...' : formatDuration(run.durationMs)}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="md:col-span-2 bg-secondary/20 border-l-4 border-l-primary">
          <CardContent className="p-4 flex items-center justify-around h-full">
            <div className="text-center">
              <p className="text-2xl font-display font-bold">{run.totalCount}</p>
              <p className="text-xs text-muted-foreground uppercase">Total</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-display font-bold text-success">{run.passedCount}</p>
              <p className="text-xs text-muted-foreground uppercase">Passed</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-display font-bold text-destructive">{run.failedCount}</p>
              <p className="text-xs text-muted-foreground uppercase">Failed</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {isRunning && (
        <Card className="border-primary/50 bg-primary/5 relative overflow-hidden">
          <div className="absolute top-0 left-0 h-1 bg-primary w-1/3 animate-[pulse_2s_ease-in-out_infinite] blur-[2px]"></div>
          <CardContent className="p-8 text-center">
            <div className="w-12 h-12 border-4 border-primary/20 border-t-primary rounded-full animate-spin mx-auto mb-4"></div>
            <h3 className="text-lg font-bold text-primary">Execution in progress</h3>
            <p className="text-sm text-muted-foreground mt-1">Playwright is navigating and running assertions in headless mode...</p>
          </CardContent>
        </Card>
      )}

      {!isRunning && run.results.length === 0 && (
        <Card>
          <CardContent className="p-8 text-center text-muted-foreground">
            No test results recorded for this run.
          </CardContent>
        </Card>
      )}

      {run.results.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-xl font-bold font-display px-2">Test Cases</h3>
          {run.results.map((result) => {
            const consoleLogs = (result.consoleLogs as ConsoleEntry[] | null) ?? [];
            const pageErrors = (result.pageErrors as PageError[] | null) ?? [];
            const errorLogs = consoleLogs.filter(e => e.type === "error" || e.type === "warning");
            return (
              <Card key={result.id} className={`overflow-hidden border-l-4 ${result.status === 'passed' ? 'border-l-success' : result.status === 'failed' ? 'border-l-destructive' : 'border-l-secondary'}`}>
                <div className="p-4 flex items-start justify-between bg-card">
                  <div className="flex items-start gap-3">
                    {result.status === 'passed' ? (
                      <CheckCircle2 className="w-5 h-5 text-success mt-0.5 shrink-0" />
                    ) : result.status === 'failed' ? (
                      <XCircle className="w-5 h-5 text-destructive mt-0.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-muted-foreground mt-0.5 shrink-0" />
                    )}
                    <div>
                      <h4 className="font-semibold text-base">{result.testCaseName}</h4>
                      <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-muted-foreground">
                        <StatusBadge status={result.status} />
                        <span>{formatDuration(result.durationMs)}</span>
                        {result.stepsCompleted != null && (
                          <span className="flex items-center gap-1">
                            <ListChecks className="w-3 h-3" />
                            {result.stepsCompleted} step{result.stepsCompleted !== 1 ? "s" : ""} completed
                          </span>
                        )}
                        {pageErrors.length > 0 && (
                          <span className="flex items-center gap-1 text-destructive">
                            <MonitorX className="w-3 h-3" />
                            {pageErrors.length} JS error{pageErrors.length !== 1 ? "s" : ""}
                          </span>
                        )}
                        {errorLogs.length > 0 && (
                          <span className="flex items-center gap-1 text-yellow-500">
                            <AlertTriangle className="w-3 h-3" />
                            {errorLogs.length} console warning{errorLogs.length !== 1 ? "s" : ""}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {(result.errorMessage || result.logs || pageErrors.length > 0 || errorLogs.length > 0) && (
                  <div className="border-t border-border bg-[#050505] p-4 text-sm space-y-4">
                    {result.errorMessage && (
                      <div>
                        <h5 className="text-destructive font-semibold flex items-center mb-2 text-xs uppercase tracking-wider">
                          <AlertTriangle className="w-3 h-3 mr-1" /> Error Trace
                        </h5>
                        <pre className="terminal-text text-red-400 whitespace-pre-wrap">{result.errorMessage}</pre>
                      </div>
                    )}

                    {pageErrors.length > 0 && (
                      <div>
                        <h5 className="text-red-400 font-semibold flex items-center mb-2 text-xs uppercase tracking-wider">
                          <MonitorX className="w-3 h-3 mr-1" /> Page JS Errors ({pageErrors.length})
                        </h5>
                        <div className="space-y-2">
                          {pageErrors.map((e, i) => (
                            <div key={i} className="border border-red-900/40 rounded p-2">
                              <p className="terminal-text text-red-400">{e.message}</p>
                              {e.stack && <pre className="terminal-text text-red-900 text-[10px] mt-1 whitespace-pre-wrap">{e.stack}</pre>}
                              <p className="text-[10px] text-muted-foreground mt-1">{e.timestamp}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {errorLogs.length > 0 && (
                      <div>
                        <h5 className="text-yellow-500 font-semibold flex items-center mb-2 text-xs uppercase tracking-wider">
                          <Terminal className="w-3 h-3 mr-1" /> Console Errors &amp; Warnings ({errorLogs.length})
                        </h5>
                        <div className="space-y-1">
                          {errorLogs.map((e, i) => (
                            <div key={i} className="flex items-start gap-2 text-xs">
                              <span className={`font-mono px-1 rounded shrink-0 ${e.type === "error" ? "bg-red-950 text-red-400" : "bg-yellow-950 text-yellow-400"}`}>{e.type}</span>
                              <span className="terminal-text text-gray-400">{e.text}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {result.logs && (
                      <div>
                        <h5 className="text-muted-foreground font-semibold flex items-center mb-2 text-xs uppercase tracking-wider">
                          <Terminal className="w-3 h-3 mr-1" /> Execution Logs
                        </h5>
                        <pre className="terminal-text text-gray-400 whitespace-pre-wrap">{result.logs}</pre>
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
