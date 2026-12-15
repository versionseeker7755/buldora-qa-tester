import { useState } from "react";
import { Link, useLocation } from "wouter";
import { LayoutDashboard, Beaker, History, Zap, FlaskConical, TestTube2, Brain, Lock, Unlock } from "lucide-react";
import { cn } from "@/lib/utils";
import { isUnlocked, unlock, lock } from "@/lib/dashboard-key";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/suites", label: "Test Suites", icon: Beaker },
  { href: "/runs", label: "Test Runs", icon: History },
  { href: "/specialized", label: "Specialized Testing", icon: FlaskConical },
  { href: "/deterministic", label: "Deterministic Tests", icon: TestTube2 },
  { href: "/intelligence", label: "Test Intelligence", icon: Brain },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      {/* Sidebar */}
      <aside className="w-64 border-r border-border bg-card/30 backdrop-blur-xl hidden md:flex flex-col relative z-20">
        <div className="h-16 flex items-center px-6 border-b border-border">
          <Zap className="w-6 h-6 text-primary mr-2" />
          <span className="font-display font-bold text-lg tracking-tight">Buldora QA</span>
        </div>
        
        <nav className="flex-1 py-6 px-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
            return (
              <Link 
                key={item.href} 
                href={item.href}
                className={cn(
                  "flex items-center px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 group",
                  isActive 
                    ? "bg-primary/10 text-primary" 
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                )}
              >
                <item.icon className={cn(
                  "w-4 h-4 mr-3 transition-colors", 
                  isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                )} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-border">
          <UnlockControl />
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden relative z-10">
        <header className="h-16 border-b border-border bg-background/50 backdrop-blur-md flex items-center px-8 shrink-0">
          <h2 className="text-sm font-medium text-muted-foreground capitalize">
            {location === "/" ? "Dashboard Overview" : location.replace("/", "").replace("-", " ")}
          </h2>
        </header>
        
        <div className="flex-1 overflow-y-auto p-4 md:p-8">
          <div className="max-w-6xl mx-auto">
            {!isUnlocked() && (
              <div className="mb-6 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">Read-only demo.</span> Results are from real runs against buldorainvest.com.
              </div>
            )}
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

function UnlockControl() {
  const [key, setKey] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  if (isUnlocked()) {
    return (
      <button
        onClick={() => { lock(); window.location.reload(); }}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-secondary/50 text-xs font-medium hover:bg-secondary"
      >
        <Unlock className="w-3.5 h-3.5 text-primary" /> Unlocked · Lock
      </button>
    );
  }

  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await unlock(key);
        setBusy(false);
        if (ok) window.location.reload();
        else setError(true);
      }}
    >
      <label className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
        <Lock className="w-3 h-3" /> Dashboard key
      </label>
      <input
        type="password"
        autoComplete="current-password"
        value={key}
        onChange={(e) => { setKey(e.target.value); setError(false); }}
        className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
      />
      {error && <p className="text-[11px] text-destructive">That key wasn't accepted.</p>}
      <button
        type="submit"
        disabled={busy || !key}
        className="w-full rounded-lg bg-primary/20 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/30 disabled:opacity-50"
      >
        {busy ? "Checking…" : "Unlock"}
      </button>
    </form>
  );
}
