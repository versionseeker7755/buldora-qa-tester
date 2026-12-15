import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { motion, AnimatePresence } from "framer-motion";
import { format } from "date-fns";
import { formatDuration } from "@/lib/utils";
import {
  FlaskConical, CheckCircle2, XCircle, Clock, ChevronDown, ChevronRight,
  Play, AlertTriangle, Navigation, MousePointerClick, Shuffle,
  Code2, Globe, RotateCcw, Loader2, Link2, Image, MonitorX, Wifi,
} from "lucide-react";
import {
  useDeterministicRuns,
  useDeterministicRunDetail,
  useTriggerDeterministicRun,
  type DeterministicRun,
} from "@/hooks/use-deterministic";
import { isUnlocked } from "@/lib/dashboard-key";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type RunnerTab = "jest" | "cypress";
type Category = "navigation" | "input-abuse" | "state-breakers";

const CATEGORY_META: Record<Category, {
  label: string;
  icon: React.ElementType;
  description: string;
  jestItems: string[];
  cypressItems: string[];
  color: string;
  border: string;
  bg: string;
}> = {
  navigation: {
    label: "Navigation Map",
    icon: Navigation,
    description: "Verifies every page, route, and link is reachable, returns correct status codes, and leads somewhere real — no dead ends.",
    jestItems: [
      "All known routes return HTTP 200",
      "Homepage response time < 5s",
      "Content-Type is text/html",
      "i18n routes /pt and /es work",
      "robots.txt and sitemap.xml accessible",
      "Unknown pages return 404 (not 500)",
      "HTTP → HTTPS redirect enforced",
    ],
    cypressItems: [
      "Homepage title is non-empty",
      "Nav bar is visible",
      "Clicking nav links changes URL",
      "Footer with links is present",
      "Language switcher is visible",
      "Primary CTA button is clickable",
      "/properties and /partners load content",
      "Back button returns to prior page",
    ],
    color: "text-blue-400",
    border: "border-blue-500/30",
    bg: "bg-blue-500/5",
  },
  "input-abuse": {
    label: "Input Abuse Testing",
    icon: MousePointerClick,
    description: "Throws bad data at every form and endpoint — empty inputs, huge strings, special characters, and rapid clicks.",
    jestItems: [
      "Very long URL path (500 chars) → not 500",
      "XSS-like query param → server safe",
      "Huge query string → not 500",
      "POST with garbage body → not 500",
      "Null-byte query param → handled",
      "SQL injection-like param → safe",
      "HEAD request works",
      "10 concurrent GETs all succeed",
    ],
    cypressItems: [
      "Empty form submit → validation, no crash",
      "1000-char input → no JS error",
      "Special chars in input → no crash",
      "Rapid 5x CTA clicks → no crash",
      "Navigate away mid-form → no crash",
      "Type-and-clear input → no crash",
    ],
    color: "text-orange-400",
    border: "border-orange-500/30",
    bg: "bg-orange-500/5",
  },
  "state-breakers": {
    label: "State Breakers",
    icon: Shuffle,
    description: "Simulates reload-mid-action, back-button abuse, rapid navigation, and multi-step state transitions that commonly break SPAs.",
    jestItems: [
      "Cache-Control header is set",
      "Response is compressed (gzip/br)",
      "ETag or Last-Modified header present",
      "Server doesn't leak tech headers",
      "Security headers present (CSP/HSTS/XFO)",
      "10 rapid sequential GETs succeed",
      "TLS certificate is valid",
      "i18n /pt/properties route works",
    ],
    cypressItems: [
      "Reload preserves page functionality",
      "Forward/back 3x → no broken state",
      "5s idle then interact → still responsive",
      "3 rapid page navigations → no crash",
      "Scroll to bottom and back → responsive",
      "Escape key → no stuck modals",
      "Rapid multi-link clicks → no crash",
    ],
    color: "text-purple-400",
    border: "border-purple-500/30",
    bg: "bg-purple-500/5",
  },
};

const CATEGORIES: Category[] = ["navigation", "input-abuse", "state-breakers"];

function StatusIcon({ status, size = "sm" }: { status: string; size?: "sm" | "lg" }) {
  const cls = size === "lg" ? "w-5 h-5" : "w-3.5 h-3.5";
  if (status === "passed") return <CheckCircle2 className={`${cls} text-success`} />;
  if (status === "failed") return <XCircle className={`${cls} text-destructive`} />;
  if (status === "running" || status === "pending") return <Loader2 className={`${cls} text-primary animate-spin`} />;
  return <AlertTriangle className={`${cls} text-muted-foreground`} />;
}

function RunHistoryRow({
  run,
  isSelected,
  onClick,
}: { run: DeterministicRun; isSelected: boolean; onClick: () => void }) {
  const passRate = run.totalCount > 0 ? Math.round((run.passedCount / run.totalCount) * 100) : 0;
  const isLive = run.status === "running" || run.status === "pending";

  return (
    <button
      onClick={onClick}
      className={`w-full text-left rounded-lg border px-3 py-2.5 transition-all ${
        isSelected
          ? "border-primary/50 bg-primary/10"
          : "border-border hover:border-border/80 hover:bg-secondary/30"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <StatusIcon status={run.status} />
          <span className="text-xs font-mono text-muted-foreground shrink-0">#{run.id}</span>
          {isLive && <span className="text-xs text-primary font-semibold animate-pulse">Live</span>}
        </div>
        <div className="flex items-center gap-3 shrink-0 text-xs text-muted-foreground">
          {run.totalCount > 0 && (
            <span className={passRate === 100 ? "text-success" : "text-destructive"}>
              {run.passedCount}/{run.totalCount} passed
            </span>
          )}
          {run.durationMs != null && !isLive && (
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {formatDuration(run.durationMs)}
            </span>
          )}
          <span className="text-muted-foreground/60">{format(new Date(run.createdAt), "MMM d HH:mm")}</span>
        </div>
      </div>
    </button>
  );
}

const BASE_API = import.meta.env.BASE_URL.replace(/\/$/, "");

function screenshotUrl(path: string | null): string | null {
  if (!path) return null;
  const filename = path.split("/").at(-1);
  if (!filename) return null;
  return `${BASE_API}/api/deterministic-screenshots/${filename}`;
}

function TestResultRow({ result }: { result: import("@/hooks/use-deterministic").DeterministicResult }) {
  const [expanded, setExpanded] = useState(false);
  const hasMeta = !!(result.errorMessage || result.logs || result.jsErrors?.length || result.screenshotPath || result.url);
  const imgUrl = screenshotUrl(result.screenshotPath);

  return (
    <div className="border-b border-border/40 last:border-0">
      <button
        className="w-full px-4 py-2.5 text-left hover:bg-white/[0.02] transition-colors"
        onClick={() => hasMeta && setExpanded((v) => !v)}
      >
        <div className="flex items-start gap-2">
          <StatusIcon status={result.status} size="sm" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-medium text-foreground">{result.testName}</span>
              {result.durationMs != null && (
                <span className="text-[10px] text-muted-foreground">{result.durationMs}ms</span>
              )}
              {result.url && (
                <span className="text-[10px] text-muted-foreground/60 font-mono truncate max-w-[180px]">
                  {result.url.replace("https://buldorainvest.com", "")}
                </span>
              )}
              {result.responseCode != null && (
                <span className={`text-[10px] font-mono px-1 rounded ${result.responseCode >= 400 ? "bg-red-950/60 text-red-400" : "bg-green-950/60 text-green-400"}`}>
                  {result.responseCode}
                </span>
              )}
              {result.jsErrors && result.jsErrors.length > 0 && (
                <span className="flex items-center gap-0.5 text-[10px] text-red-400">
                  <MonitorX className="w-3 h-3" />{result.jsErrors.length} JS err
                </span>
              )}
              {result.screenshotPath && (
                <span className="flex items-center gap-0.5 text-[10px] text-blue-400">
                  <Image className="w-3 h-3" />shot
                </span>
              )}
            </div>
            {result.assertion && (
              <p className="text-[10px] font-mono text-muted-foreground/60 mt-0.5 truncate">{result.assertion}</p>
            )}
          </div>
          {hasMeta && (
            <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`} />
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
            <div className="px-4 pb-3 space-y-2.5 bg-[#020202]">

              {/* URL + response code */}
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

              {/* Error message */}
              {result.errorMessage && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-red-500/70 mb-1 font-semibold">Error</p>
                  <pre className="text-[11px] font-mono text-red-400 whitespace-pre-wrap break-all bg-red-950/20 rounded p-2">{result.errorMessage}</pre>
                </div>
              )}

              {/* JS errors */}
              {result.jsErrors && result.jsErrors.length > 0 && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-red-400/70 mb-1 font-semibold flex items-center gap-1">
                    <MonitorX className="w-3 h-3" /> JS Errors ({result.jsErrors.length})
                  </p>
                  <div className="space-y-1">
                    {result.jsErrors.map((e, i) => (
                      <div key={i} className="bg-red-950/20 rounded p-2">
                        <p className="text-[11px] font-mono text-red-400 break-all">{e.message}</p>
                        {e.stack && (
                          <pre className="text-[9px] font-mono text-red-900 mt-1 whitespace-pre-wrap">{e.stack.slice(0, 300)}</pre>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Execution logs */}
              {result.logs && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground/60 mb-1 font-semibold">Logs</p>
                  <pre className="text-[11px] font-mono text-muted-foreground whitespace-pre-wrap break-all">{result.logs}</pre>
                </div>
              )}

              {/* Screenshot */}
              {imgUrl && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-blue-400/70 mb-1.5 font-semibold flex items-center gap-1">
                    <Image className="w-3 h-3" /> Screenshot at failure
                  </p>
                  <a href={imgUrl} target="_blank" rel="noopener noreferrer" className="block">
                    <img
                      src={imgUrl}
                      alt="Screenshot at failure"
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

function RunResultDetail({ runId }: { runId: number }) {
  const { data, isLoading } = useDeterministicRunDetail(runId);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8 text-muted-foreground text-sm gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading results…
      </div>
    );
  }

  if (!data) return null;

  const isLive = data.status === "running" || data.status === "pending";

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.2 }}
      className="overflow-hidden"
    >
      <div className="border-t border-border bg-[#030303] rounded-b-lg">
        {isLive && (
          <div className="px-4 py-3 border-b border-border flex items-center gap-2 text-xs text-primary">
            <Loader2 className="w-3 h-3 animate-spin" />
            Running tests… results appear as they complete
          </div>
        )}

        {data.results.length === 0 && !isLive && (
          <div className="px-4 py-6 text-center text-xs text-muted-foreground">
            No results recorded yet.
          </div>
        )}

        <div>
          {data.results.map((result) => (
            <TestResultRow key={result.id} result={result} />
          ))}
        </div>

        {data.results.length > 0 && (
          <div className="px-4 py-2 border-t border-border/50 flex items-center gap-4 text-xs text-muted-foreground bg-secondary/10">
            <span className="text-success">{data.passedCount} passed</span>
            <span className="text-destructive">{data.failedCount} failed</span>
            <span>{data.totalCount} total</span>
            {data.durationMs != null && <span>{formatDuration(data.durationMs)}</span>}
          </div>
        )}
      </div>
    </motion.div>
  );
}

function CategoryCard({
  category,
  runnerType,
  runs,
}: {
  category: Category;
  runnerType: RunnerTab;
  runs: DeterministicRun[];
}) {
  const meta = CATEGORY_META[category];
  const Icon = meta.icon;
  const { toast } = useToast();
  const trigger = useTriggerDeterministicRun();
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);

  const relevantRuns = runs
    .filter((r) => r.category === category && r.runnerType === runnerType)
    .slice(0, 5);

  const isTriggering = trigger.isPending;

  const handleRun = async () => {
    try {
      const result = await trigger.mutateAsync({ runnerType, category });
      toast({
        title: `${runnerType === "jest" ? "Jest" : "Cypress"} run started`,
        description: `${meta.label} — ${relevantRuns.length + 1} runs total`,
      });
      setSelectedRunId(result.runId);
    } catch (err: any) {
      toast({ variant: "destructive", title: "Failed to start", description: err.message });
    }
  };

  const items = runnerType === "jest" ? meta.jestItems : meta.cypressItems;

  return (
    <Card className={`border ${meta.border} ${meta.bg} overflow-hidden`}>
      <CardHeader className="pb-3 pt-4 px-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className={`w-9 h-9 rounded-lg bg-background flex items-center justify-center shrink-0 mt-0.5 border ${meta.border}`}>
              <Icon className={`w-4 h-4 ${meta.color}`} />
            </div>
            <div>
              <CardTitle className="text-sm font-bold">{meta.label}</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5 leading-snug max-w-xs">
                {meta.description}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={handleRun}
            disabled={!isUnlocked() || isTriggering}
            className="shrink-0 h-8 text-xs gap-1.5"
          >
            {isTriggering ? (
              <><Loader2 className="w-3 h-3 animate-spin" /> Starting…</>
            ) : (
              <><Play className="w-3 h-3" /> Run</>
            )}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="px-4 pb-4 space-y-3">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5 font-semibold">
            What's tested ({items.length} checks)
          </p>
          <ul className="space-y-0.5">
            {items.map((item, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                <CheckCircle2 className="w-3 h-3 text-muted-foreground/50 mt-0.5 shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        </div>

        {relevantRuns.length > 0 && (
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5 font-semibold">
              Recent Runs
            </p>
            <div className="space-y-1.5">
              {relevantRuns.map((run) => (
                <div key={run.id}>
                  <RunHistoryRow
                    run={run}
                    isSelected={selectedRunId === run.id}
                    onClick={() => setSelectedRunId(selectedRunId === run.id ? null : run.id)}
                  />
                  <AnimatePresence>
                    {selectedRunId === run.id && (
                      <RunResultDetail key={run.id} runId={run.id} />
                    )}
                  </AnimatePresence>
                </div>
              ))}
            </div>
          </div>
        )}

        {relevantRuns.length === 0 && (
          <div className="text-center py-4 text-xs text-muted-foreground border border-dashed border-border rounded-lg">
            No runs yet — click Run to start
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function RunnerTabContent({ runnerType, runs }: { runnerType: RunnerTab; runs: DeterministicRun[] }) {
  const isJest = runnerType === "jest";

  return (
    <div className="space-y-6">
      <div className={`rounded-xl border p-4 ${isJest ? "border-yellow-500/20 bg-yellow-500/5" : "border-cyan-500/20 bg-cyan-500/5"}`}>
        <div className="flex items-center gap-3 mb-2">
          {isJest ? (
            <Code2 className="w-5 h-5 text-yellow-400" />
          ) : (
            <Globe className="w-5 h-5 text-cyan-400" />
          )}
          <h3 className={`font-bold text-base ${isJest ? "text-yellow-300" : "text-cyan-300"}`}>
            {isJest ? "Jest — Logic & HTTP Tests" : "Cypress — UI Flow Tests"}
          </h3>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {isJest
            ? "Pure HTTP/logic tests with no browser. Each test makes real network requests to buldorainvest.com and asserts on response codes, headers, timing, and concurrent load behaviour. Zero false positives — no UI assumptions."
            : "Browser-driven UI tests using Playwright (Cypress-style). Opens a real Chromium window against buldorainvest.com and verifies DOM elements, click flows, input handling, and navigation state. Catches regressions invisible to HTTP tests."}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {CATEGORIES.map((cat) => (
          <CategoryCard key={cat} category={cat} runnerType={runnerType} runs={runs} />
        ))}
      </div>
    </div>
  );
}

export default function Deterministic() {
  const [activeTab, setActiveTab] = useState<RunnerTab>("jest");
  const { data: runs = [], isLoading } = useDeterministicRuns();
  const { toast } = useToast();

  const runningCount = runs.filter((r) => r.status === "running" || r.status === "pending").length;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-display font-bold">Deterministic Tests</h1>
          <p className="text-muted-foreground mt-1 text-sm max-w-xl">
            Structured test coverage with predictable, repeatable assertions. No AI — just hard checks on real endpoints and UI flows.
          </p>
        </div>
        {runningCount > 0 && (
          <div className="flex items-center gap-2 text-xs text-primary border border-primary/30 rounded-full px-3 py-1.5 bg-primary/5">
            <Loader2 className="w-3 h-3 animate-spin" />
            {runningCount} run{runningCount !== 1 ? "s" : ""} active
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3 text-center">
        {[
          { label: "Total Runs", value: runs.length },
          {
            label: "Pass Rate",
            value: (() => {
              const total = runs.reduce((a, r) => a + r.totalCount, 0);
              const passed = runs.reduce((a, r) => a + r.passedCount, 0);
              return total > 0 ? `${Math.round((passed / total) * 100)}%` : "—";
            })(),
          },
          {
            label: "Recent Failures",
            value: runs.filter((r) => r.status === "failed").length,
          },
        ].map((s) => (
          <Card key={s.label} className="bg-secondary/20">
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-display font-bold">{isLoading ? "…" : s.value}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{s.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex gap-1 border-b border-border">
        {(["jest", "cypress"] as RunnerTab[]).map((tab) => {
          const isJest = tab === "jest";
          const tabRuns = runs.filter((r) => r.runnerType === tab);
          const active = activeTab === tab;
          return (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex items-center gap-2 px-5 py-3 text-sm font-medium border-b-2 transition-all -mb-px ${
                active
                  ? isJest
                    ? "border-yellow-400 text-yellow-300"
                    : "border-cyan-400 text-cyan-300"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {isJest ? <Code2 className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
              {isJest ? "Jest" : "Cypress"}
              {tabRuns.length > 0 && (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                  {tabRuns.length}
                </Badge>
              )}
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.15 }}
        >
          <RunnerTabContent runnerType={activeTab} runs={runs} />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
