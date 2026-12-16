import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { motion, AnimatePresence } from "framer-motion";
import { format } from "date-fns";
import { formatDuration } from "@/lib/utils";
import {
  Brain, CheckCircle2, XCircle, Clock, ChevronDown, Play, AlertTriangle,
  Loader2, Link2, StopCircle, Sparkles, Code2, Image, MonitorX,
  BarChart3, Target, RefreshCw, Lightbulb,
} from "lucide-react";
import {
  useIntelligenceRuns,
  useIntelligenceRunDetail,
  useTestMemory,
  useTriggerIntelligenceRun,
  useCancelIntelligenceRun,
  screenshotUrl,
  type IntelligenceRun,
  type IntelligenceResult,
  type TestMemoryEntry,
} from "@/hooks/use-intelligence";
import { isUnlocked } from "@/lib/dashboard-key";

const ITERATION_OPTIONS = [5, 10, 20];

// ── Helpers ─────────────────────────────────────────────────────────────────
function StatusIcon({ status, size = "sm" }: { status: string; size?: "sm" | "lg" }) {
  const cls = size === "lg" ? "w-5 h-5" : "w-3.5 h-3.5";
  if (status === "passed") return <CheckCircle2 className={`${cls} text-success`} />;
  if (status === "failed") return <XCircle className={`${cls} text-destructive`} />;
  if (status === "running") return <Loader2 className={`${cls} text-primary animate-spin`} />;
  if (status === "pending") return <Loader2 className={`${cls} text-muted-foreground animate-spin`} />;
  if (status === "cancelled") return <StopCircle className={`${cls} text-yellow-500`} />;
  if (status === "completed") return <CheckCircle2 className={`${cls} text-success`} />;
  if (status === "error") return <AlertTriangle className={`${cls} text-destructive`} />;
  return <AlertTriangle className={`${cls} text-muted-foreground`} />;
}

function passRate(run: IntelligenceRun) {
  if (run.totalTests === 0) return null;
  return Math.round((run.passedTests / run.totalTests) * 100);
}

// ── Memory Panel ─────────────────────────────────────────────────────────────
function MemoryPanel({ entries }: { entries: TestMemoryEntry[] }) {
  const maxVisits = Math.max(...entries.map((e) => e.timesVisited), 1);
  return (
    <div className="space-y-1.5">
      {entries.slice(0, 25).map((entry) => {
        const failRate = entry.timesVisited > 0 ? entry.timesFailed / entry.timesVisited : 0;
        const coverage = entry.timesVisited / maxVisits;
        return (
          <div key={entry.id} className="group">
            <div className="flex items-center gap-2 text-[11px]">
              <span className="font-mono text-muted-foreground/80 truncate flex-1 min-w-0">{entry.path}</span>
              <span className="text-muted-foreground/50 shrink-0">{entry.timesVisited}×</span>
              {entry.timesFailed > 0 && (
                <span className="text-red-400/80 shrink-0">{entry.timesFailed}✗</span>
              )}
            </div>
            <div className="h-0.5 rounded-full bg-secondary mt-0.5 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${failRate > 0.5 ? "bg-red-500/60" : failRate > 0.2 ? "bg-yellow-500/60" : "bg-green-500/60"}`}
                style={{ width: `${Math.round(coverage * 100)}%` }}
              />
            </div>
          </div>
        );
      })}
      {entries.length === 0 && (
        <p className="text-[11px] text-muted-foreground/50 italic py-2">No paths tested yet.</p>
      )}
    </div>
  );
}

// ── AI Result Row ─────────────────────────────────────────────────────────────
function AIResultRow({ result }: { result: IntelligenceResult }) {
  const [expanded, setExpanded] = useState(false);
  const hasMeta = !!(result.aiReasoning || result.aiCode || result.errorMessage || result.logs || result.screenshotPath);
  const imgUrl = screenshotUrl(result.screenshotPath);

  return (
    <div className="border-b border-border/40 last:border-0">
      <button
        className="w-full px-4 py-3 text-left hover:bg-white/[0.02] transition-colors"
        onClick={() => hasMeta && setExpanded((v) => !v)}
      >
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 shrink-0">
            <StatusIcon status={result.status} size="sm" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-semibold text-muted-foreground/50 shrink-0">#{result.iterationNum}</span>
              <span className="text-xs font-medium text-foreground truncate">{result.testName}</span>
              {result.durationMs != null && (
                <span className="text-[10px] text-muted-foreground">{result.durationMs}ms</span>
              )}
              {result.responseCode != null && (
                <span className={`text-[10px] font-mono px-1 rounded ${result.responseCode >= 400 ? "bg-red-950/60 text-red-400" : "bg-green-950/60 text-green-400"}`}>
                  {result.responseCode}
                </span>
              )}
              {result.jsErrors && result.jsErrors.length > 0 && (
                <span className="flex items-center gap-0.5 text-[10px] text-red-400">
                  <MonitorX className="w-3 h-3" />{result.jsErrors.length}
                </span>
              )}
              {result.screenshotPath && (
                <span className="flex items-center gap-0.5 text-[10px] text-blue-400">
                  <Image className="w-3 h-3" />shot
                </span>
              )}
            </div>
            {/* AI reasoning preview */}
            {result.aiReasoning && (
              <p className="text-[10px] text-purple-400/70 mt-0.5 italic truncate">
                <Sparkles className="w-2.5 h-2.5 inline mr-0.5" />{result.aiReasoning}
              </p>
            )}
            {result.assertion && (
              <p className="text-[10px] font-mono text-muted-foreground/50 mt-0.5 truncate">{result.assertion}</p>
            )}
          </div>
          {hasMeta && (
            <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
          )}
        </div>
      </button>

      <AnimatePresence>
        {expanded && hasMeta && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 space-y-3 bg-[#020202]">

              {/* Target URL */}
              {result.url && (
                <div className="flex items-center gap-2 text-[11px]">
                  <Link2 className="w-3 h-3 text-muted-foreground shrink-0" />
                  <span className="font-mono text-muted-foreground break-all">{result.url}</span>
                  {result.responseCode != null && (
                    <span className={`ml-1 px-1.5 py-0.5 rounded font-mono text-[10px] shrink-0 ${result.responseCode >= 400 ? "bg-red-950 text-red-400" : "bg-green-950 text-green-400"}`}>
                      HTTP {result.responseCode}
                    </span>
                  )}
                </div>
              )}

              {/* AI Reasoning */}
              {result.aiReasoning && (
                <div className="rounded-lg bg-purple-950/20 border border-purple-800/20 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-purple-400/70 mb-1.5 font-semibold flex items-center gap-1">
                    <Brain className="w-3 h-3" /> AI Reasoning
                  </p>
                  <p className="text-[12px] text-purple-200/80 leading-relaxed">{result.aiReasoning}</p>
                </div>
              )}

              {/* AI Code */}
              {result.aiCode && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground/50 mb-1.5 font-semibold flex items-center gap-1">
                    <Code2 className="w-3 h-3" /> Generated Test Code
                  </p>
                  <pre className="text-[10px] font-mono text-muted-foreground/70 bg-secondary/30 rounded-lg p-3 overflow-x-auto whitespace-pre-wrap">{result.aiCode}</pre>
                </div>
              )}

              {/* Error */}
              {result.errorMessage && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-red-500/70 mb-1 font-semibold">Error</p>
                  <pre className="text-[11px] font-mono text-red-400 bg-red-950/20 rounded p-2 whitespace-pre-wrap break-all">{result.errorMessage}</pre>
                </div>
              )}

              {/* JS Errors */}
              {result.jsErrors && result.jsErrors.length > 0 && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-red-400/70 mb-1 font-semibold flex items-center gap-1">
                    <MonitorX className="w-3 h-3" /> JS Errors ({result.jsErrors.length})
                  </p>
                  {result.jsErrors.slice(0, 3).map((e, i) => (
                    <div key={i} className="bg-red-950/20 rounded p-2 mb-1">
                      <p className="text-[11px] font-mono text-red-400 break-all">{e.message}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Logs */}
              {result.logs && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground/50 mb-1 font-semibold">Execution Logs</p>
                  <pre className="text-[11px] font-mono text-muted-foreground whitespace-pre-wrap break-all">{result.logs}</pre>
                </div>
              )}

              {/* Screenshot */}
              {imgUrl && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-blue-400/70 mb-1.5 font-semibold flex items-center gap-1">
                    <Image className="w-3 h-3" /> Screenshot at failure
                  </p>
                  <a href={imgUrl} target="_blank" rel="noopener noreferrer">
                    <img
                      src={imgUrl}
                      alt="Screenshot"
                      className="rounded border border-border/50 max-w-full max-h-52 object-contain hover:opacity-90 transition-opacity"
                      onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                    />
                  </a>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Run History Row ───────────────────────────────────────────────────────────
function RunHistoryRow({
  run,
  isSelected,
  onClick,
}: { run: IntelligenceRun; isSelected: boolean; onClick: () => void }) {
  const rate = passRate(run);
  const isLive = run.status === "running" || run.status === "pending";
  return (
    <button
      onClick={onClick}
      className={`w-full text-left rounded-lg border px-3 py-2.5 transition-all ${
        isSelected ? "border-primary/50 bg-primary/10" : "border-border hover:border-border/80 hover:bg-secondary/30"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <StatusIcon status={run.status} />
          <span className="text-xs font-mono text-muted-foreground shrink-0">#{run.id}</span>
          {isLive && <span className="text-xs text-primary font-semibold animate-pulse">Live</span>}
          {run.currentTarget && isLive && (
            <span className="text-[10px] text-muted-foreground/60 truncate max-w-[100px]">{run.currentTarget}</span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0 text-xs text-muted-foreground">
          {rate !== null && (
            <span className={rate === 100 ? "text-success" : rate < 50 ? "text-destructive" : "text-yellow-500"}>
              {rate}%
            </span>
          )}
          <span className="text-muted-foreground/60 text-[10px]">{run.totalTests}/{run.maxIterations}</span>
          <span className="text-[10px] text-muted-foreground/50">{format(new Date(run.createdAt), "MMM d HH:mm")}</span>
        </div>
      </div>
      {run.summary && !isLive && (
        <p className="text-[10px] text-muted-foreground/60 mt-1 line-clamp-1 text-left">{run.summary}</p>
      )}
    </button>
  );
}

// ── Run Detail Panel ──────────────────────────────────────────────────────────
function RunDetailPanel({ runId }: { runId: number }) {
  const { data, isLoading } = useIntelligenceRunDetail(runId);
  const cancel = useCancelIntelligenceRun();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground text-sm gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading run…
      </div>
    );
  }
  if (!data) return null;

  const isLive = data.status === "running" || data.status === "pending";
  const rate = passRate(data);
  const progress = data.totalTests / data.maxIterations;

  return (
    <div className="flex flex-col h-full">
      {/* Run header */}
      <div className="px-6 py-4 border-b border-border bg-card/40">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <StatusIcon status={data.status} size="lg" />
              <span className="text-sm font-semibold">Run #{data.id}</span>
              <Badge variant="outline" className="text-[10px] font-mono">{data.model}</Badge>
              {isLive && (
                <Badge className="bg-primary/20 text-primary text-[10px] animate-pulse">Live</Badge>
              )}
            </div>
            {isLive && data.currentTarget && (
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-1">
                <Target className="w-3 h-3" />
                <span className="font-mono">{data.currentTarget}</span>
              </div>
            )}
            {data.summary && !isLive && (
              <p className="text-xs text-muted-foreground/70 mt-1 leading-relaxed">{data.summary}</p>
            )}
          </div>
          {isLive && (
            <Button
              size="sm"
              variant="outline"
              className="border-red-800/50 text-red-400 hover:bg-red-950/30 text-xs shrink-0"
              onClick={() => cancel.mutate(data.id)}
              disabled={!isUnlocked() || cancel.isPending}
            >
              <StopCircle className="w-3.5 h-3.5 mr-1.5" />Stop
            </Button>
          )}
        </div>

        {/* Stats row */}
        <div className="flex items-center gap-5 mt-3 text-xs">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-success" />
            <span className="text-success font-semibold">{data.passedTests}</span>
            <span className="text-muted-foreground">passed</span>
          </div>
          <div className="flex items-center gap-1.5">
            <XCircle className="w-3.5 h-3.5 text-destructive" />
            <span className="text-destructive font-semibold">{data.failedTests}</span>
            <span className="text-muted-foreground">failed</span>
          </div>
          {rate !== null && (
            <div className="flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5 text-muted-foreground" />
              <span className={`font-semibold ${rate === 100 ? "text-success" : rate < 50 ? "text-destructive" : "text-yellow-500"}`}>
                {rate}%
              </span>
            </div>
          )}
          {data.completedAt && (
            <div className="flex items-center gap-1 text-muted-foreground">
              <Clock className="w-3 h-3" />
              {formatDuration((new Date(data.completedAt).getTime() - new Date(data.createdAt).getTime()))}
            </div>
          )}
        </div>

        {/* Progress bar */}
        {(isLive || data.totalTests > 0) && (
          <div className="mt-3 h-1 bg-secondary rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-primary/60 rounded-full"
              initial={{ width: 0 }}
              animate={{ width: `${Math.round(progress * 100)}%` }}
              transition={{ duration: 0.4 }}
            />
          </div>
        )}
      </div>

      {/* Results list */}
      <div className="flex-1 overflow-y-auto">
        {isLive && data.results.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <motion.div
              animate={{ scale: [1, 1.1, 1] }}
              transition={{ repeat: Infinity, duration: 2 }}
            >
              <Brain className="w-8 h-8 text-purple-400/60" />
            </motion.div>
            <p className="text-sm text-muted-foreground">AI is deciding what to test…</p>
          </div>
        )}

        {!isLive && data.results.length === 0 && (
          <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
            No results recorded.
          </div>
        )}

        {data.results.map((r) => (
          <AIResultRow key={r.id} result={r} />
        ))}
      </div>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────
export default function Intelligence() {
  const [maxIter, setMaxIter] = useState(10);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const { data: runs = [], isLoading: runsLoading } = useIntelligenceRuns();
  const { data: memory = [] } = useTestMemory();
  const trigger = useTriggerIntelligenceRun();
  const { toast } = useToast();

  const totalPaths = memory.length;
  const failedPaths = memory.filter((m) => m.timesFailed > 0).length;
  const overallPassRate = runs.length > 0
    ? Math.round(runs.reduce((s, r) => s + (r.totalTests > 0 ? r.passedTests / r.totalTests : 0), 0) / runs.filter((r) => r.totalTests > 0).length * 100) || 0
    : 0;

  const liveRun = runs.find((r) => r.status === "running" || r.status === "pending");

  async function handleStart() {
    try {
      const result = await trigger.mutateAsync({ maxIterations: maxIter });
      setSelectedRunId(result.runId);
      toast({ title: "Intelligence run started", description: `Running up to ${maxIter} AI-driven tests` });
    } catch {
      toast({ title: "Failed to start run", variant: "destructive" });
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-3 mb-2">
          <div className="w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center">
            <Brain className="w-4 h-4 text-purple-400" />
          </div>
          <h1 className="text-2xl font-display font-bold">Test Intelligence</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          AI explores buldorainvest.com on its own: it decides what to test next, writes the test as plain steps that Playwright carries out, learns from failures and avoids repeating paths it already covered.
        </p>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: "Total Runs", value: runs.length, icon: RefreshCw, color: "text-primary" },
          { label: "Paths Mapped", value: totalPaths, icon: Target, color: "text-blue-400" },
          { label: "Paths With Failures", value: failedPaths, icon: AlertTriangle, color: "text-red-400" },
          { label: "Overall Pass Rate", value: runs.filter((r) => r.totalTests > 0).length > 0 ? `${overallPassRate}%` : "—", icon: BarChart3, color: overallPassRate >= 80 ? "text-success" : overallPassRate >= 50 ? "text-yellow-500" : "text-destructive" },
        ].map((stat) => (
          <Card key={stat.label} className="bg-card/50 border-border/60">
            <CardContent className="p-4 flex items-center gap-3">
              <stat.icon className={`w-5 h-5 ${stat.color} shrink-0`} />
              <div>
                <p className={`text-xl font-bold ${stat.color}`}>{stat.value}</p>
                <p className="text-[11px] text-muted-foreground">{stat.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Live run banner */}
      {liveRun && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border border-purple-500/30 bg-purple-950/20 px-5 py-3 flex items-center gap-3"
        >
          <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 3, ease: "linear" }}>
            <Brain className="w-4 h-4 text-purple-400" />
          </motion.div>
          <div className="flex-1 min-w-0">
            <span className="text-sm font-semibold text-purple-200">AI is exploring</span>
            {liveRun.currentTarget && (
              <span className="text-xs text-purple-400/70 ml-2 font-mono">{liveRun.currentTarget}</span>
            )}
            <span className="text-xs text-purple-400/50 ml-2">{liveRun.totalTests}/{liveRun.maxIterations} iterations</span>
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="text-purple-400 text-xs"
            onClick={() => setSelectedRunId(liveRun.id)}
          >
            View live →
          </Button>
        </motion.div>
      )}

      {/* Main 2-col layout */}
      <div className="grid grid-cols-[340px_1fr] gap-6 min-h-[600px]">

        {/* Left Column */}
        <div className="space-y-4">

          {/* Start Control */}
          <Card className="bg-card/50 border-border/60">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-yellow-400" /> Start AI Run
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <p className="text-[11px] text-muted-foreground mb-2">Iterations (AI decisions)</p>
                <div className="flex gap-1.5 flex-wrap">
                  {ITERATION_OPTIONS.map((n) => (
                    <button
                      key={n}
                      onClick={() => setMaxIter(n)}
                      className={`px-2.5 py-1 rounded text-xs font-mono transition-all border ${
                        maxIter === n
                          ? "bg-primary/20 border-primary/50 text-primary"
                          : "border-border hover:border-border/80 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              <div className="text-[11px] text-muted-foreground space-y-1 bg-secondary/20 rounded-lg p-2.5">
                <div className="flex items-start gap-1.5">
                  <Brain className="w-3 h-3 text-purple-400 mt-0.5 shrink-0" />
                  <span>Claude Haiku decides what to test each iteration</span>
                </div>
                <div className="flex items-start gap-1.5">
                  <Code2 className="w-3 h-3 text-blue-400 mt-0.5 shrink-0" />
                  <span>Writes plain test steps; Playwright runs them (no AI-written code is executed)</span>
                </div>
                <div className="flex items-start gap-1.5">
                  <Target className="w-3 h-3 text-green-400 mt-0.5 shrink-0" />
                  <span>Learns from results, avoids repeating paths</span>
                </div>
              </div>
              <Button
                className="w-full"
                onClick={handleStart}
                disabled={!isUnlocked() || trigger.isPending || !!liveRun}
              >
                {trigger.isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Play className="w-4 h-4 mr-2" />
                )}
                {liveRun ? "Run in progress…" : `Run ${maxIter} iterations`}
              </Button>
            </CardContent>
          </Card>

          {/* Run History */}
          <Card className="bg-card/50 border-border/60">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Run History</CardTitle>
            </CardHeader>
            <CardContent className="p-3 space-y-1.5">
              {runsLoading && (
                <div className="flex items-center justify-center py-4 text-muted-foreground text-xs gap-1.5">
                  <Loader2 className="w-3 h-3 animate-spin" /> Loading…
                </div>
              )}
              {!runsLoading && runs.length === 0 && (
                <p className="text-center text-xs text-muted-foreground py-4">No runs yet. Start one above.</p>
              )}
              {runs.map((run) => (
                <RunHistoryRow
                  key={run.id}
                  run={run}
                  isSelected={selectedRunId === run.id}
                  onClick={() => setSelectedRunId(run.id)}
                />
              ))}
            </CardContent>
          </Card>

          {/* Memory Map */}
          {memory.length > 0 && (
            <Card className="bg-card/50 border-border/60">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Target className="w-3.5 h-3.5 text-blue-400" /> Coverage Memory
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3">
                <MemoryPanel entries={memory} />
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Column — Run Detail */}
        <Card className="bg-card/50 border-border/60 overflow-hidden flex flex-col">
          {selectedRunId === null ? (
            <div className="flex flex-col items-center justify-center h-full gap-4 text-muted-foreground">
              <motion.div
                animate={{ y: [0, -6, 0] }}
                transition={{ repeat: Infinity, duration: 3, ease: "easeInOut" }}
              >
                <Brain className="w-10 h-10 text-purple-400/30" />
              </motion.div>
              <div className="text-center space-y-1">
                <p className="text-sm font-medium text-muted-foreground/60">No run selected</p>
                <p className="text-xs text-muted-foreground/40">Start a run or select one from history</p>
              </div>
            </div>
          ) : (
            <RunDetailPanel runId={selectedRunId} />
          )}
        </Card>
      </div>
    </div>
  );
}
