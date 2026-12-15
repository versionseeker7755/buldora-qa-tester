import { useState } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { motion } from "framer-motion";
import {
  FlaskConical, Lock, Home, Handshake, Rocket, Globe,
  Search, Swords, Zap, Bug, Camera, Terminal, Activity, ScanSearch,
  ChevronRight, Info,
} from "lucide-react";
import { isUnlocked } from "@/lib/dashboard-key";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type Layer = 2 | 3 | 4;

type Preset = {
  id: string;
  name: string;
  description: string;
  layer: Layer;
  category: string;
  icon: string;
};

const LAYER_META: Record<Layer, { label: string; subtitle: string; color: string; border: string; bg: string }> = {
  2: {
    label: "Layer 2 — Domain Test Modules",
    subtitle: "Tests scoped to specific business domains: auth, properties, partners, onboarding, and landing pages.",
    color: "text-blue-400",
    border: "border-blue-500/20",
    bg: "bg-blue-500/5",
  },
  3: {
    label: "Layer 3 — Agent Behaviors",
    subtitle: "Intelligent agents that explore, attack forms, simulate power users, and crawl the site autonomously.",
    color: "text-purple-400",
    border: "border-purple-500/20",
    bg: "bg-purple-500/5",
  },
  4: {
    label: "Layer 4 — Observability",
    subtitle: "Screenshot audits, console error scanning, page health checks, and SEO validation.",
    color: "text-green-400",
    border: "border-green-500/20",
    bg: "bg-green-500/5",
  },
};

const ICON_MAP: Record<string, React.ElementType> = {
  "🔐": Lock, "📋": FlaskConical, "🏠": Home, "🏢": FlaskConical, "🏪": FlaskConical,
  "🤝": Handshake, "🚀": Rocket, "💼": FlaskConical, "🌐": Globe, "🌍": Globe,
  "🔍": Search, "⚔️": Swords, "⚡": Zap, "🕷️": Bug,
  "📸": Camera, "🔴": Terminal, "📡": Activity, "🔎": ScanSearch,
};

function CategoryGroup({
  category, presets, onRun, pending,
}: {
  category: string;
  presets: Preset[];
  onRun: (id: string) => void;
  pending: Record<string, boolean>;
}) {
  return (
    <div className="space-y-2">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-1">{category}</h4>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {presets.map((p, i) => {
          const IconComp = ICON_MAP[p.icon] ?? FlaskConical;
          const isRunning = pending[p.id];
          return (
            <motion.div
              key={p.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
            >
              <Card className="group hover:border-primary/30 transition-all duration-200 h-full">
                <CardContent className="p-4 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-secondary flex items-center justify-center shrink-0 mt-0.5">
                    <IconComp className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm leading-tight mb-1">{p.name}</p>
                    <p className="text-xs text-muted-foreground leading-snug">{p.description}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onRun(p.id)}
                    disabled={!isUnlocked() || isRunning}
                    className="shrink-0 self-start text-xs"
                  >
                    {isRunning ? (
                      "Running…"
                    ) : (
                      <>Run <ChevronRight className="w-3 h-3 ml-1" /></>
                    )}
                  </Button>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

export default function Specialized() {
  const [presets, setPresets] = useState<Preset[] | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const load = async () => {
    if (loaded) return;
    const res = await fetch(`${BASE}/api/specialized-presets`);
    const data = await res.json();
    setPresets(data);
    setLoaded(true);
  };

  if (!loaded) {
    load();
  }

  const handleRun = async (presetId: string) => {
    setPending((p) => ({ ...p, [presetId]: true }));
    try {
      const res = await fetch(`${BASE}/api/specialized-runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ presetId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start run");
      toast({ title: `Started: ${data.presetName}`, description: "Navigating to live results…" });
      setLocation(`/runs/${data.runId}`);
    } catch (err: any) {
      toast({ variant: "destructive", title: "Failed to start", description: err.message });
      setPending((p) => ({ ...p, [presetId]: false }));
    }
  };

  const byLayer = (layer: Layer) => {
    const items = (presets ?? []).filter((p) => p.layer === layer);
    const categories = [...new Set(items.map((p) => p.category))];
    return { items, categories };
  };

  const layers: Layer[] = [2, 3, 4];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
            <FlaskConical className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-display font-bold">Specialized Business Testing</h1>
            <p className="text-muted-foreground text-sm mt-0.5">
              Pre-built test modules targeting every critical layer of buldorainvest.com
            </p>
          </div>
        </div>

        {/* Architecture overview bar */}
        <div className="mt-4 flex flex-wrap gap-3">
          {layers.map((l) => {
            const m = LAYER_META[l];
            return (
              <div key={l} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium ${m.color} ${m.border} ${m.bg}`}>
                <span>Layer {l}</span>
                <span className="text-muted-foreground font-normal hidden sm:inline">
                  {l === 2 ? "Domain Modules" : l === 3 ? "Agent Behaviors" : "Observability"}
                </span>
              </div>
            );
          })}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs text-muted-foreground">
            <Info className="w-3 h-3" />
            Each run auto-creates a suite and navigates to live results
          </div>
        </div>
      </div>

      {/* Layers */}
      {!presets ? (
        <div className="animate-pulse space-y-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-48 bg-card rounded-2xl border border-border" />
          ))}
        </div>
      ) : (
        layers.map((layer) => {
          const { items, categories } = byLayer(layer);
          const meta = LAYER_META[layer];
          return (
            <Card key={layer} className={`border ${meta.border} ${meta.bg}`}>
              <CardHeader className="pb-2">
                <CardTitle className={`text-base flex items-center gap-2 ${meta.color}`}>
                  <span className="font-mono text-xs bg-secondary px-2 py-0.5 rounded text-foreground">Layer {layer}</span>
                  {meta.label.split("—")[1].trim()}
                </CardTitle>
                <p className="text-xs text-muted-foreground">{meta.subtitle}</p>
              </CardHeader>
              <CardContent className="space-y-6 pt-2">
                {categories.map((cat) => (
                  <CategoryGroup
                    key={cat}
                    category={cat}
                    presets={items.filter((p) => p.category === cat)}
                    onRun={handleRun}
                    pending={pending}
                  />
                ))}
              </CardContent>
            </Card>
          );
        })
      )}
    </div>
  );
}
