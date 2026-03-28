import { db } from "@workspace/db";
import { deterministicRunsTable, deterministicResultsTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import pino from "pino";

const logger = pino({ name: "jest-runner" });

function logResult(testName: string, status: "pass" | "fail", details: Record<string, unknown> = {}) {
  console.log(JSON.stringify({
    test: testName,
    status,
    timestamp: Date.now(),
    ...details,
  }));
}

const BASE = "https://buldorainvest.com";
const TIMEOUT_MS = 10_000;

type Assertion = {
  name: string;
  assertion: string;
  run: () => Promise<{ ok: boolean; logs: string; error?: string }>;
};

async function fetchSafe(
  url: string,
  opts: RequestInit & { redirect?: "follow" | "manual" } = {}
): Promise<{ res: Response; durationMs: number } | null> {
  try {
    const start = Date.now();
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...opts,
    });
    return { res, durationMs: Date.now() - start };
  } catch {
    return null;
  }
}

function buildTests(category: string): Assertion[] {
  if (category === "navigation") {
    return [
      {
        name: "Homepage returns HTTP 200",
        assertion: "GET / → status 200",
        run: async () => {
          const r = await fetchSafe(`${BASE}/`);
          if (!r) return { ok: false, error: "Request timed out or failed", logs: "" };
          const ok = r.res.status === 200;
          return { ok, logs: `Status: ${r.res.status} (${r.durationMs}ms)`, error: ok ? undefined : `Expected 200, got ${r.res.status}` };
        },
      },
      {
        name: "Homepage response time < 5s",
        assertion: "GET / latency under 5000ms",
        run: async () => {
          const r = await fetchSafe(`${BASE}/`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.durationMs < 5000;
          return { ok, logs: `Response time: ${r.durationMs}ms`, error: ok ? undefined : `Too slow: ${r.durationMs}ms` };
        },
      },
      {
        name: "Homepage Content-Type is text/html",
        assertion: "Content-Type header contains text/html",
        run: async () => {
          const r = await fetchSafe(`${BASE}/`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ct = r.res.headers.get("content-type") ?? "";
          const ok = ct.includes("text/html");
          return { ok, logs: `Content-Type: ${ct}`, error: ok ? undefined : `Got: ${ct}` };
        },
      },
      {
        name: "/properties page returns 200",
        assertion: "GET /properties → 200 or redirect resolves to 200",
        run: async () => {
          const r = await fetchSafe(`${BASE}/properties`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status >= 200 && r.res.status < 400;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : `Got ${r.res.status}` };
        },
      },
      {
        name: "/partners page returns 200",
        assertion: "GET /partners → 200 or redirect resolves to 200",
        run: async () => {
          const r = await fetchSafe(`${BASE}/partners`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status >= 200 && r.res.status < 400;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : `Got ${r.res.status}` };
        },
      },
      {
        name: "/privacy-policy returns 200 (not 404)",
        assertion: "GET /privacy-policy → 200",
        run: async () => {
          const r = await fetchSafe(`${BASE}/privacy-policy`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status >= 200 && r.res.status < 400;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : `Got ${r.res.status} — check URL spelling` };
        },
      },
      {
        name: "Portuguese i18n route /pt returns 200",
        assertion: "GET /pt → 200",
        run: async () => {
          const r = await fetchSafe(`${BASE}/pt`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status >= 200 && r.res.status < 400;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : `Got ${r.res.status}` };
        },
      },
      {
        name: "Spanish i18n route /es returns 200",
        assertion: "GET /es → 200",
        run: async () => {
          const r = await fetchSafe(`${BASE}/es`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status >= 200 && r.res.status < 400;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : `Got ${r.res.status}` };
        },
      },
      {
        name: "/robots.txt is accessible",
        assertion: "GET /robots.txt → 200",
        run: async () => {
          const r = await fetchSafe(`${BASE}/robots.txt`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status === 200;
          const snippet = ok ? (await r.res.text()).slice(0, 100) : "";
          return { ok, logs: `Status: ${r.res.status}${snippet ? ` — ${snippet}` : ""}`, error: ok ? undefined : `Got ${r.res.status}` };
        },
      },
      {
        name: "/sitemap.xml is accessible",
        assertion: "GET /sitemap.xml → 200 or 301",
        run: async () => {
          const r = await fetchSafe(`${BASE}/sitemap.xml`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status >= 200 && r.res.status < 400;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : `Got ${r.res.status}` };
        },
      },
      {
        name: "Unknown page returns 404, not 500",
        assertion: "GET /nonexistent-page-xyz-9999 → 404",
        run: async () => {
          const r = await fetchSafe(`${BASE}/nonexistent-page-xyz-9999`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status === 404;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : `Expected 404, got ${r.res.status} — possible unhandled 500` };
        },
      },
      {
        name: "HTTP → HTTPS redirect enforced",
        assertion: "GET http://buldorainvest.com → 301/308 Location: https://",
        run: async () => {
          const r = await fetchSafe("http://buldorainvest.com/", { redirect: "manual" });
          if (!r) return { ok: false, error: "Request failed or timeout", logs: "" };
          const loc = r.res.headers.get("location") ?? "";
          const ok = (r.res.status === 301 || r.res.status === 308 || r.res.status === 302) && loc.startsWith("https://");
          return {
            ok,
            logs: `Status: ${r.res.status}, Location: ${loc || "(none)"}`,
            error: ok ? undefined : `Expected HTTPS redirect, got status ${r.res.status} location ${loc}`,
          };
        },
      },
    ];
  }

  if (category === "input-abuse") {
    return [
      {
        name: "Very long URL path doesn't cause 500",
        assertion: "GET /" + "a".repeat(500) + " → not 500",
        run: async () => {
          const r = await fetchSafe(`${BASE}/${"a".repeat(500)}`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status !== 500;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : "Got 500 on long path" };
        },
      },
      {
        name: "Special chars in query string don't crash server",
        assertion: "GET /?q=<script>alert(1)</script> → not 500",
        run: async () => {
          const r = await fetchSafe(`${BASE}/?q=${encodeURIComponent("<script>alert(1)</script>")}`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status !== 500;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : "Server crashed on XSS-like query" };
        },
      },
      {
        name: "Huge query string doesn't cause 500",
        assertion: "GET /?data=[2000 chars] → not 500",
        run: async () => {
          const r = await fetchSafe(`${BASE}/?data=${"x".repeat(2000)}`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status !== 500;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : "Got 500 on huge query string" };
        },
      },
      {
        name: "POST to homepage with garbage body is handled",
        assertion: "POST / with random body → not 500",
        run: async () => {
          const r = await fetchSafe(`${BASE}/`, { method: "POST", body: "garbage-body-not-json-%%%!!!" });
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status !== 500;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : "Got 500 on POST with garbage body" };
        },
      },
      {
        name: "URL with percent-encoded null byte is handled",
        assertion: "GET /?x=%00%00 → not 500",
        run: async () => {
          const r = await fetchSafe(`${BASE}/?x=%00%00`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status !== 500;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : "Server errored on null-byte query" };
        },
      },
      {
        name: "SQL injection-like query param is safe",
        assertion: "GET /?id=1';DROP TABLE users;-- → not 500",
        run: async () => {
          const r = await fetchSafe(`${BASE}/?id=${encodeURIComponent("1';DROP TABLE users;--")}`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status !== 500;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : "Server crashed on SQL injection query" };
        },
      },
      {
        name: "HEAD request to homepage is supported",
        assertion: "HEAD / → 200 with no body",
        run: async () => {
          const r = await fetchSafe(`${BASE}/`, { method: "HEAD" });
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status === 200;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : `Got ${r.res.status}` };
        },
      },
      {
        name: "10 concurrent homepage requests all succeed",
        assertion: "10 parallel GETs → all 200",
        run: async () => {
          const results = await Promise.all(
            Array.from({ length: 10 }, () => fetchSafe(`${BASE}/`))
          );
          const statuses = results.map((r) => r?.res.status ?? 0);
          const ok = statuses.every((s) => s >= 200 && s < 400);
          return {
            ok,
            logs: `Statuses: ${statuses.join(", ")}`,
            error: ok ? undefined : `Some requests failed: ${statuses.filter((s) => s === 0 || s >= 400)}`,
          };
        },
      },
    ];
  }

  if (category === "state-breakers") {
    return [
      {
        name: "Response has Cache-Control header",
        assertion: "Cache-Control header is set",
        run: async () => {
          const r = await fetchSafe(`${BASE}/`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const cc = r.res.headers.get("cache-control") ?? "";
          const ok = cc.length > 0;
          return { ok, logs: `Cache-Control: ${cc || "(absent)"}`, error: ok ? undefined : "No Cache-Control header — browser may re-request on every load" };
        },
      },
      {
        name: "Response supports compression (gzip/br/zstd)",
        assertion: "Content-Encoding header is present",
        run: async () => {
          const r = await fetchSafe(`${BASE}/`, { headers: { "Accept-Encoding": "gzip, deflate, br, zstd" } });
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ce = r.res.headers.get("content-encoding") ?? "";
          const ok = ce.length > 0;
          return { ok, logs: `Content-Encoding: ${ce || "(absent)"}`, error: ok ? undefined : "No compression — network performance degraded on poor connections" };
        },
      },
      {
        name: "ETag or Last-Modified header present",
        assertion: "Conditional request caching is supported",
        run: async () => {
          const r = await fetchSafe(`${BASE}/`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const etag = r.res.headers.get("etag") ?? "";
          const lm = r.res.headers.get("last-modified") ?? "";
          const ok = etag.length > 0 || lm.length > 0;
          return {
            ok,
            logs: `ETag: ${etag || "(absent)"}, Last-Modified: ${lm || "(absent)"}`,
            error: ok ? undefined : "No ETag or Last-Modified — conditional requests won't work",
          };
        },
      },
      {
        name: "Server does not leak technology via headers",
        assertion: "No X-Powered-By or Server=Apache/nginx header",
        run: async () => {
          const r = await fetchSafe(`${BASE}/`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const powered = r.res.headers.get("x-powered-by") ?? "";
          const server = r.res.headers.get("server") ?? "";
          const ok = powered === "" && !server.match(/apache|nginx|iis/i);
          return {
            ok,
            logs: `X-Powered-By: ${powered || "(absent)"}, Server: ${server || "(absent)"}`,
            error: ok ? undefined : `Tech leak: X-Powered-By="${powered}" Server="${server}"`,
          };
        },
      },
      {
        name: "Security header present (CSP or X-Frame-Options or HSTS)",
        assertion: "At least one security header is set",
        run: async () => {
          const r = await fetchSafe(`${BASE}/`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const csp = r.res.headers.get("content-security-policy") ?? "";
          const xfo = r.res.headers.get("x-frame-options") ?? "";
          const hsts = r.res.headers.get("strict-transport-security") ?? "";
          const ok = csp.length > 0 || xfo.length > 0 || hsts.length > 0;
          return {
            ok,
            logs: `CSP: ${csp ? "✓" : "✗"}, X-Frame-Options: ${xfo ? "✓" : "✗"}, HSTS: ${hsts ? "✓" : "✗"}`,
            error: ok ? undefined : "No security headers detected — XSS/clickjacking risk",
          };
        },
      },
      {
        name: "10 rapid sequential requests all succeed",
        assertion: "No throttling or 429 on rapid sequential GETs",
        run: async () => {
          const statuses: number[] = [];
          for (let i = 0; i < 10; i++) {
            const r = await fetchSafe(`${BASE}/`);
            statuses.push(r?.res.status ?? 0);
          }
          const ok = statuses.every((s) => s >= 200 && s < 400);
          return {
            ok,
            logs: `Statuses: ${statuses.join(", ")}`,
            error: ok ? undefined : `Some requests returned error status: ${statuses}`,
          };
        },
      },
      {
        name: "HTTPS strict cert — no cert warnings",
        assertion: "TLS certificate is valid and trusted",
        run: async () => {
          const r = await fetchSafe(`${BASE}/`);
          if (!r) return { ok: false, error: "TLS or network error — cert may be expired/invalid", logs: "" };
          const ok = r.res.status >= 200;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : "TLS or connection error" };
        },
      },
      {
        name: "i18n /pt/properties route works",
        assertion: "GET /pt/properties → 200",
        run: async () => {
          const r = await fetchSafe(`${BASE}/pt/properties`);
          if (!r) return { ok: false, error: "Request failed", logs: "" };
          const ok = r.res.status >= 200 && r.res.status < 400;
          return { ok, logs: `Status: ${r.res.status}`, error: ok ? undefined : `Got ${r.res.status}` };
        },
      },
    ];
  }

  return [];
}

export async function runJestTests(runId: number, category: string): Promise<void> {
  const startTime = Date.now();

  await db
    .update(deterministicRunsTable)
    .set({ status: "running", startedAt: new Date() })
    .where(eq(deterministicRunsTable.id, runId));

  const tests = buildTests(category);
  let passedCount = 0;
  let failedCount = 0;

  for (const test of tests) {
    const testStart = Date.now();
    try {
      const result = await test.run();
      const status = result.ok ? "passed" : "failed";
      if (result.ok) passedCount++;
      else failedCount++;

      const durationMs = Date.now() - testStart;

      logResult(test.name, status === "passed" ? "pass" : "fail", {
        runId,
        runner: "jest",
        assertion: test.assertion,
        durationMs,
        ...(result.logs ? { logs: result.logs } : {}),
        ...(result.error ? { error: result.error } : {}),
      });

      await db.insert(deterministicResultsTable).values({
        runId,
        testName: test.name,
        assertion: test.assertion,
        status,
        durationMs,
        errorMessage: result.error ?? null,
        logs: result.logs || null,
        completedAt: new Date(),
      });

      logger.info({ runId, test: test.name, status, durationMs }, "Jest test complete");
    } catch (err: any) {
      const durationMs = Date.now() - testStart;
      failedCount++;

      logResult(test.name, "fail", {
        runId,
        runner: "jest",
        assertion: test.assertion,
        durationMs,
        error: err?.message ?? String(err),
      });

      await db.insert(deterministicResultsTable).values({
        runId,
        testName: test.name,
        assertion: test.assertion,
        status: "failed",
        durationMs,
        errorMessage: err?.message ?? String(err),
        logs: null,
        completedAt: new Date(),
      });
      logger.error({ runId, test: test.name, err: err?.message }, "Jest test threw");
    }
  }

  await db.update(deterministicRunsTable).set({
    status: failedCount === 0 ? "passed" : "failed",
    passedCount,
    failedCount,
    totalCount: tests.length,
    durationMs: Date.now() - startTime,
    completedAt: new Date(),
  }).where(eq(deterministicRunsTable.id, runId));

  logger.info({ runId, passedCount, failedCount }, "Jest run complete");
}
