import { useEffect, useState } from "react";
import { useParams, Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft, CheckCircle2, XCircle, Clock, Zap, Users, Globe } from "lucide-react";
import { motion } from "framer-motion";
import { formatDistanceToNow } from "date-fns";

type ContextResult = {
  contextId: number;
  status: "ok" | "failed";
  statusCode: number | null;
  durationMs: number;
  error: string | null;
};

type StressRun = {
  id: number;
  suiteId: number;
  suiteName: string;
  targetUrl: string;
  concurrency: number;
  status: string;
  successCount: number;
  failedCount: number;
  avgDurationMs: number | null;
  minDurationMs: number | null;
  maxDurationMs: number | null;
  results: ContextResult[] | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
};

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

function StatusIcon({ status }: { status: string }) {
  if (status === "completed") return <CheckCircle2 className="w-5 h-5 text-green-500" />;
  if (status === "error") return <XCircle className="w-5 h-5 text-destructive" />;
  if (status === "running") return <Clock className="w-5 h-5 text-yellow-500 animate-pulse" />;
  return <Clock className="w-5 h-5 text-muted-foreground animate-pulse" />;
}

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <div className="w-full bg-secondary rounded-full h-1.5 mt-1">
      <div className={`h-1.5 rounded-full ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export default function StressRunDetail() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [run, setRun] = useState<StressRun | null>(null);
  const [error, setError] = useState<string | null>(null);

  const poll = () => {
    fetch(`${BASE}/api/stress-runs/${id}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.error) { setError(data.error); return; }
        setRun(data);
      })
      .catch(() => setError("Failed to load stress run"));
  };

  useEffect(() => {
    poll();
    const interval = setInterval(() => {
      setRun((prev) => {
        if (prev && (prev.status === "completed" || prev.status === "error")) {
          clearInterval(interval);
          return prev;
        }
        poll();
        return prev;
      });
    }, 2000);
    return () => clearInterval(interval);
  }, [id]);

  if (error) return (
    <div className="text-center py-20 text-destructive">{error}</div>
  );

  if (!run) return (
    <div className="animate-pulse space-y-4">
      {[1, 2, 3].map(i => <div key={i} className="h-24 bg-card rounded-2xl border border-border" />)}
    </div>
  );

  const isLive = run.status === "pending" || run.status === "running";
  const successRate = run.concurrency > 0 ? ((run.successCount / run.concurrency) * 100).toFixed(1) : "0";
  const maxDuration = run.results ? Math.max(...run.results.map(r => r.durationMs)) : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/suites">
          <Button variant="ghost" size="icon"><ArrowLeft className="w-4 h-4" /></Button>
        </Link>
        <div>
          <h1 className="text-2xl font-display font-bold flex items-center gap-2">
            <Zap className="w-6 h-6 text-yellow-400" />
            Stress Test #{run.id}
          </h1>
          <p className="text-muted-foreground text-sm">{run.suiteName}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <StatusIcon status={run.status} />
          <span className="text-sm font-semibold capitalize">{run.status}</span>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 text-center">
            <Users className="w-5 h-5 mx-auto mb-1 text-muted-foreground" />
            <div className="text-2xl font-bold">{run.concurrency}</div>
            <div className="text-xs text-muted-foreground">Concurrent Users</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <CheckCircle2 className="w-5 h-5 mx-auto mb-1 text-green-500" />
            <div className="text-2xl font-bold text-green-500">{run.successCount}</div>
            <div className="text-xs text-muted-foreground">{successRate}% Success</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <XCircle className="w-5 h-5 mx-auto mb-1 text-destructive" />
            <div className="text-2xl font-bold text-destructive">{run.failedCount}</div>
            <div className="text-xs text-muted-foreground">Failed</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <Clock className="w-5 h-5 mx-auto mb-1 text-muted-foreground" />
            <div className="text-2xl font-bold">{run.avgDurationMs ?? "—"}</div>
            <div className="text-xs text-muted-foreground">Avg ms</div>
          </CardContent>
        </Card>
      </div>

      {/* Target + timing */}
      <Card>
        <CardContent className="p-4 flex flex-wrap gap-6 text-sm">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Globe className="w-4 h-4" />
            <a href={run.targetUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">{run.targetUrl}</a>
          </span>
          {run.minDurationMs != null && (
            <span className="text-muted-foreground">Min: <span className="text-foreground font-mono">{run.minDurationMs}ms</span></span>
          )}
          {run.maxDurationMs != null && (
            <span className="text-muted-foreground">Max: <span className="text-foreground font-mono">{run.maxDurationMs}ms</span></span>
          )}
          {run.createdAt && (
            <span className="text-muted-foreground">Started {formatDistanceToNow(new Date(run.createdAt), { addSuffix: true })}</span>
          )}
        </CardContent>
      </Card>

      {/* Per-context results */}
      {isLive && !run.results && (
        <Card className="border-yellow-500/30 bg-yellow-500/5">
          <CardContent className="p-6 text-center text-yellow-500 font-medium">
            <Clock className="w-6 h-6 mx-auto mb-2 animate-pulse" />
            Running {run.concurrency} concurrent browser sessions against {run.targetUrl}…
          </CardContent>
        </Card>
      )}

      {run.results && run.results.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Per-User Results</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              {run.results.map((r, i) => (
                <motion.div
                  key={r.contextId}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: i * 0.02 }}
                  className="px-6 py-3 flex items-center gap-4"
                >
                  <span className="text-xs text-muted-foreground w-16 font-mono">user {r.contextId + 1}</span>
                  {r.status === "ok"
                    ? <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0" />
                    : <XCircle className="w-4 h-4 text-destructive shrink-0" />}
                  <span className="text-xs font-mono w-16">
                    {r.statusCode != null ? `HTTP ${r.statusCode}` : "—"}
                  </span>
                  <div className="flex-1">
                    <div className="flex justify-between text-xs mb-0.5">
                      <span className={r.status === "ok" ? "text-green-500" : "text-destructive"}>
                        {r.durationMs}ms
                      </span>
                    </div>
                    <Bar
                      value={r.durationMs}
                      max={maxDuration}
                      color={r.status === "ok" ? "bg-green-500" : "bg-destructive"}
                    />
                  </div>
                  {r.error && (
                    <span className="text-xs text-destructive truncate max-w-[200px]" title={r.error}>{r.error}</span>
                  )}
                </motion.div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
