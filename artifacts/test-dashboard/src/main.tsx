import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { installDashboardKeyHeader } from "./lib/dashboard-key";

installDashboardKeyHeader();

createRoot(document.getElementById("root")!).render(<App />);
