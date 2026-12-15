import { useState } from "react";
import { useSuites, useDeleteSuite, useTriggerSuiteRun } from "@/hooks/use-test-suites";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { Link, useLocation } from "wouter";
import { Play, Plus, Trash2, Globe, FileCode, Zap } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { motion } from "framer-motion";
import { useToast } from "@/hooks/use-toast";
import { isUnlocked } from "@/lib/dashboard-key";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export default function Suites() {
  const { data: suites, isLoading } = useSuites();
  const deleteSuite = useDeleteSuite();
  const triggerRun = useTriggerSuiteRun();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [stressPending, setStressPending] = useState<Record<number, boolean>>({});

  const handleRun = (e: React.MouseEvent, id: number) => {
    e.preventDefault();
    triggerRun.mutate({ id }, {
      onSuccess: (run) => {
        setLocation(`/runs/${run.id}`);
      }
    });
  };

  const handleDelete = (e: React.MouseEvent, id: number) => {
    e.preventDefault();
    if (confirm("Are you sure you want to delete this suite?")) {
      deleteSuite.mutate({ id });
    }
  };

  const handleStressTest = async (e: React.MouseEvent, suiteId: number, concurrency = 20) => {
    e.preventDefault();
    setStressPending((p) => ({ ...p, [suiteId]: true }));
    try {
      const res = await fetch(`${BASE}/api/test-suites/${suiteId}/stress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ concurrency }),
      });
      const run = await res.json();
      if (!res.ok) throw new Error(run.error || "Failed to start stress test");
      toast({ title: "Stress Test Started", description: `${concurrency} concurrent users launched against target URL.` });
      setLocation(`/stress/${run.id}`);
    } catch (err: any) {
      toast({ variant: "destructive", title: "Failed to start stress test", description: err.message });
    } finally {
      setStressPending((p) => ({ ...p, [suiteId]: false }));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-display font-bold">Test Suites</h1>
          <p className="text-muted-foreground mt-1">Manage and execute your automated test scenarios.</p>
        </div>
        <Link href="/suites/new">
          <Button variant="gradient"><Plus className="w-4 h-4 mr-2" /> Create Suite</Button>
        </Link>
      </div>

      {isLoading ? (
        <div className="animate-pulse space-y-4">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-24 bg-card rounded-2xl border border-border"></div>
          ))}
        </div>
      ) : suites?.length === 0 ? (
        <Card className="border-dashed border-2 bg-transparent text-center p-12">
          <FileCode className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
          <h3 className="text-lg font-bold">No test suites yet</h3>
          <p className="text-muted-foreground mt-2 mb-6">Create your first test suite to start testing buldorainvest.com</p>
          <Link href="/suites/new">
            <Button variant="outline">Create your first suite</Button>
          </Link>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {suites?.map((suite, index) => (
            <motion.div
              key={suite.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
            >
              <Card className="group hover:border-primary/30 transition-colors duration-300">
                <CardContent className="p-6">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-xl font-bold">{suite.name}</h3>
                        <span className="text-xs px-2 py-1 rounded-md bg-secondary text-secondary-foreground font-mono">
                          {suite.testCases.length} cases
                        </span>
                      </div>
                      
                      <div className="flex items-center text-sm text-muted-foreground gap-4">
                        <span className="flex items-center">
                          <Globe className="w-4 h-4 mr-1.5 opacity-70" />
                          <a href={suite.targetUrl} target="_blank" rel="noreferrer" className="hover:text-primary hover:underline truncate max-w-[200px] md:max-w-md">
                            {suite.targetUrl}
                          </a>
                        </span>
                        <span>•</span>
                        <span>Created {formatDistanceToNow(new Date(suite.createdAt), { addSuffix: true })}</span>
                      </div>
                      
                      {suite.description && (
                        <p className="mt-3 text-sm text-muted-foreground line-clamp-2">{suite.description}</p>
                      )}
                    </div>
                    
                    <div className="flex items-center gap-3">
                      <Button 
                        variant="secondary" 
                        size="icon"
                        className="opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={(e) => handleDelete(e, suite.id)}
                        disabled={!isUnlocked() || deleteSuite.isPending}
                      >
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>

                      <Button
                        variant="outline"
                        onClick={(e) => handleStressTest(e, suite.id, 20)}
                        disabled={!isUnlocked() || stressPending[suite.id]}
                        className="border-yellow-500/40 text-yellow-400 hover:bg-yellow-500/10 hover:border-yellow-500/70"
                        title="Launch 20 concurrent users against target URL simultaneously"
                      >
                        <Zap className="w-4 h-4 mr-2" />
                        {stressPending[suite.id] ? "Starting…" : "Stress Test"}
                      </Button>

                      <Button 
                        onClick={(e) => handleRun(e, suite.id)}
                        disabled={!isUnlocked() || triggerRun.isPending}
                        className="bg-primary/20 text-primary hover:bg-primary/30"
                      >
                        <Play className="w-4 h-4 mr-2" /> 
                        Run Suite
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
