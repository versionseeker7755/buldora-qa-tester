import { useState } from "react";
import { Link, useLocation } from "wouter";
import { LayoutDashboard, Beaker, History, Zap, FlaskConical, TestTube2, Brain, Lock, Unlock, ChevronDown } from "lucide-react";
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

/** Page title for the header bar. */
function pageTitle(location: string): string {
  if (location === "/") return "Dashboard Overview";
  if (location === "/suites/new") return "New Test Suite";
  const run = location.match(/^\/runs\/(\d+)/);
  if (run) return `Test Run #${run[1]}`;
  const stress = location.match(/^\/stress\/(\d+)/);
  if (stress) return `Stress Run #${stress[1]}`;
  const item = NAV_ITEMS.find((i) => i.href !== "/" && location.startsWith(i.href));
  return item ? item.label : "Page not found";
}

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
          <Zap className="w-5 h-5 text-primary mr-2 md:hidden" />
          <h2 className="text-sm font-medium text-muted-foreground">{pageTitle(location)}</h2>
        </header>

        {/* Navigation on small screens, where the sidebar is hidden */}
        <nav className="md:hidden flex gap-1 overflow-x-auto border-b border-border px-3 py-2 shrink-0">
          {NAV_ITEMS.map((item) => {
            const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-medium",
                  isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-secondary",
                )}
              >
                <item.icon className="w-3.5 h-3.5 mr-1.5" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        
        <div className="flex-1 overflow-y-auto p-4 md:p-8">
          <div className="max-w-6xl mx-auto">
            {!isUnlocked() && <AboutBanner />}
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

/** Shown to visitors without the key: what this tool is, and why the buttons are off. */
function AboutBanner() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-6 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium text-foreground">Read-only demo.</span>
        <span>An agentic QA dashboard for buldorainvest.com. Every result here comes from a real run against the live site.</span>
        <button
          onClick={() => setOpen((o) => !o)}
          className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          aria-expanded={open}
        >
          About this tool <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      {open && (
        <div className="mt-3 grid gap-3 md:grid-cols-3 text-xs leading-relaxed">
          <div>
            <div className="font-semibold text-foreground mb-1">What it runs</div>
            Test suites written as plain steps, ready-made checks (links, SEO, console errors, forms, languages),
            HTTP-level security and caching checks, stress tests with up to 20 browsers, and an AI explorer
            (Claude Haiku) that picks what to test next from what it has already covered.
          </div>
          <div>
            <div className="font-semibold text-foreground mb-1">How it stays safe</div>
            Starting or deleting runs needs a dashboard key, so the buttons are off for visitors. It only reaches
            buldorainvest.com, runs one job at a time with a 10-minute limit, and the AI writes steps in a fixed
            command language: no AI-written code is ever executed.
          </div>
          <div>
            <div className="font-semibold text-foreground mb-1">Built with</div>
            React, Vite and Tailwind; an Express 5 API in TypeScript; PostgreSQL with Drizzle; Playwright with
            Chromium for the browser runs; and the Anthropic API for the AI explorer.
          </div>
        </div>
      )}
    </div>
  );
}
