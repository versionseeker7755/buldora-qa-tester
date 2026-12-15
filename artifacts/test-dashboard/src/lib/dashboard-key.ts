/*
 * Read-only by default. Anyone can view dashboards and results; starting,
 * cancelling or deleting anything needs the dashboard key (the DASHBOARD_KEY
 * secret on the server). The key is typed into the Unlock box, kept only for
 * this browser tab, and sent as the x-dashboard-key header on write requests.
 */
const STORAGE_KEY = "buldora_qa_dashboard_key";
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export function getDashboardKey(): string {
  try {
    return sessionStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function isUnlocked(): boolean {
  return getDashboardKey().length > 0;
}

export async function unlock(key: string): Promise<boolean> {
  const trimmed = key.trim();
  if (!trimmed) return false;
  try {
    const r = await fetch(`${BASE}/api/dashboard-key/verify`, {
      headers: { "x-dashboard-key": trimmed },
    });
    if (!r.ok) return false;
    sessionStorage.setItem(STORAGE_KEY, trimmed);
    return true;
  } catch {
    return false;
  }
}

export function lock(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** Adds the key to every non-GET request to the API, whichever hook or page makes it. */
export function installDashboardKeyHeader(): void {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init: RequestInit = {}) => {
    const key = getDashboardKey();
    const method = (init.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (key && method !== "GET" && method !== "HEAD" && url.includes("/api/")) {
      const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
      headers.set("x-dashboard-key", key);
      init = { ...init, headers };
    }
    return originalFetch(input, init).then((response) => {
      // A rejected key (changed on the server) drops back to read-only.
      if (key && response.status === 403 && method !== "GET" && url.includes("/api/")) {
        lock();
        window.location.reload();
      }
      return response;
    });
  };
}
