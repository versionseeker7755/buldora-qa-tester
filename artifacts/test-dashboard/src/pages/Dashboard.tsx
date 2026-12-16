import { useSuites } from "@/hooks/use-test-suites";
import { useRuns } from "@/hooks/use-test-runs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDistanceToNow } from "date-fns";
import { Beaker, History, CheckCircle2, TrendingUp, AlertCircle } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/utils";
import { motion } from "framer-motion";
import { ResponsiveContainer, AreaChart, Area, Tooltip, XAxis } from "recharts";

export default function Dashboard() {
  const { data: suites, isLoading: loadingSuites } = useSuites();
  const { data: runs, isLoading: loadingRuns } = useRuns(undefined, 10);

  if (loadingSuites || loadingRuns) {
    return <div className="flex items-center justify-center h-64 text-muted-foreground animate-pulse">Loading dashboard data...</div>;
  }

  const completedRuns = runs?.filter(r => r.status === "passed" || r.status === "failed") || [];
  const passedRuns = completedRuns.filter(r => r.status === "passed").length;
  // Share of individual checks that passed across the recent runs; a run fails if any one check fails.
  const checksPassed = completedRuns.reduce((n, r) => n + (r.passedCount ?? 0), 0);
  const checksTotal = completedRuns.reduce((n, r) => n + (r.passedCount ?? 0) + (r.failedCount ?? 0), 0);
  const checkRate = checksTotal > 0 ? Math.round((checksPassed / checksTotal) * 100) : 0;

  // Mock chart data based on runs
  const chartData = [...(runs || [])].reverse().map((run, i) => ({
    name: `Run ${run.id}`,
    passed: run.passedCount,
    failed: run.failedCount,
  }));

  const stats = [
    { label: "Test Suites", value: suites?.length || 0, icon: Beaker, color: "text-primary" },
    { label: "Runs passed (last 10)", value: `${passedRuns}/${completedRuns.length}`, icon: History, color: "text-accent" },
    { label: "Checks passed (last 10 runs)", value: checksTotal > 0 ? `${checkRate}%` : "—", icon: TrendingUp, color: checkRate > 80 ? "text-success" : "text-warning" },
  ];

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-8"
    >
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-display font-bold">Dashboard</h1>
          <p className="text-muted-foreground mt-1">Recent runs against buldorainvest.com. A failed run means a check found a problem on the site.</p>
        </div>
        <Link href="/suites" className="inline-block">
          <Button variant="gradient">Create New Suite</Button>
        </Link>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {stats.map((stat, i) => (
          <Card key={i} className="bg-gradient-to-br from-card to-card/50">
            <CardContent className="p-6 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">{stat.label}</p>
                <p className="text-4xl font-display font-bold mt-2">{stat.value}</p>
              </div>
              <div className={`w-12 h-12 rounded-full bg-secondary flex items-center justify-center ${stat.color}`}>
                <stat.icon className="w-6 h-6" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Trend Chart */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg">Recent Stability Trend</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] w-full mt-4">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id="colorPassed" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(var(--success))" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="hsl(var(--success))" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="name" hide />
                    <Tooltip 
                      contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '8px' }}
                      itemStyle={{ color: 'hsl(var(--foreground))' }}
                    />
                    <Area type="monotone" dataKey="passed" stroke="hsl(var(--success))" fillOpacity={1} fill="url(#colorPassed)" strokeWidth={3} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center flex-col text-muted-foreground">
                  <AlertCircle className="w-8 h-8 mb-2 opacity-50" />
                  <p>Not enough data to generate trend</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Recent Runs List */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-lg">Recent Activity</CardTitle>
            <Link href="/runs" className="text-sm text-primary hover:underline">View all</Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              {runs?.slice(0, 5).map((run) => (
                <Link key={run.id} href={`/runs/${run.id}`} className="block p-4 hover:bg-secondary/50 transition-colors">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-medium truncate max-w-[180px]">{run.suiteName}</p>
                      <div className="flex items-center mt-1 space-x-2 text-xs text-muted-foreground">
                        <span>{run.createdAt ? formatDistanceToNow(new Date(run.createdAt), { addSuffix: true }) : 'Unknown'}</span>
                        <span>•</span>
                        <span>{formatDuration(run.durationMs)}</span>
                      </div>
                    </div>
                    <StatusBadge status={run.status} />
                  </div>
                </Link>
              ))}
              {runs?.length === 0 && (
                <div className="p-8 text-center text-muted-foreground text-sm">
                  No test runs found.
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </motion.div>
  );
}
