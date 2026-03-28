import { Link, useLocation } from "wouter";
import { LayoutDashboard, Beaker, History, Zap, FlaskConical, TestTube2, Brain } from "lucide-react";
import { cn } from "@/lib/utils";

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
          <div className="flex items-center px-3 py-2 rounded-xl bg-secondary/50">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center text-white font-bold text-xs">
              AD
            </div>
            <div className="ml-3">
              <p className="text-xs font-medium">Admin User</p>
              <p className="text-[10px] text-muted-foreground">Engineering</p>
            </div>
          </div>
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
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
