import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/Layout";
import Dashboard from "@/pages/Dashboard";
import Suites from "@/pages/Suites";
import CreateSuite from "@/pages/CreateSuite";
import RunsList from "@/pages/RunsList";
import RunDetail from "@/pages/RunDetail";
import StressRunDetail from "@/pages/StressRunDetail";
import Specialized from "@/pages/Specialized";
import Deterministic from "@/pages/Deterministic";
import Intelligence from "@/pages/Intelligence";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function Router() {
  return (
    <Layout>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/suites" component={Suites} />
        <Route path="/suites/new" component={CreateSuite} />
        <Route path="/runs" component={RunsList} />
        <Route path="/runs/:id" component={RunDetail} />
        <Route path="/stress/:id" component={StressRunDetail} />
        <Route path="/specialized" component={Specialized} />
        <Route path="/deterministic" component={Deterministic} />
        <Route path="/intelligence" component={Intelligence} />
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
