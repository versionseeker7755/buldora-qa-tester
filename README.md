# Buldora QA Tester

An agentic QA dashboard for [buldorainvest.com](https://buldorainvest.com). It runs browser tests, crawls, stress tests and an AI explorer against the live site, then shows the results with logs, console errors and screenshots.

## What it runs

| Run type | What it does |
|---|---|
| **Test suites** | Plain-language steps ("navigate to /pt", "click …", "assert visible …") carried out in Chromium with Playwright, including link crawls and deep crawls |
| **Specialized presets** | Ready-made Playwright suites for common checks |
| **Deterministic runs** | HTTP-level checks (navigation map, input abuse, caching and security headers) and browser checks |
| **Stress runs** | Up to 20 concurrent browser sessions loading the site |
| **AI explorer** | Claude Haiku picks what to test next from a memory of past results, and writes the test as plain steps that the same step runner carries out |

## Safety model

- **Read-only by default.** Anyone can view dashboards and results. Starting, cancelling or deleting anything needs the `x-dashboard-key` header to match the `DASHBOARD_KEY` secret; the dashboard's Unlock box sends it.
- **One target.** Suites, steps and crawls only reach `https://buldorainvest.com`; anything else is rejected or logged as blocked.
- **No code execution from AI output.** The AI explorer returns steps in a fixed command language, never JavaScript, and is told not to submit forms or change anything on the site.
- **Limits.** One run at a time, a 10-minute timeout per run, at most 20 concurrent stress sessions, at most 20 AI iterations per run and 5 AI explorer runs per UTC day. Runs left open by a restart are closed out on startup.

## Stack

pnpm workspace monorepo in TypeScript: React and Vite dashboard (`artifacts/test-dashboard`), Express 5 API (`artifacts/api-server`), PostgreSQL with Drizzle ORM (`lib/db`), Playwright with Chromium and Xvfb, and the Anthropic API for the AI explorer. `artifacts/mockup-sandbox` is Replit's Canvas design-preview scaffold and isn't part of the app.

## Secrets

| Name | Used for |
|---|---|
| `DATABASE_URL` | PostgreSQL (provided by Replit) |
| `DASHBOARD_KEY` | Unlocking write actions |
| `AI_INTEGRATIONS_ANTHROPIC_BASE_URL`, `AI_INTEGRATIONS_ANTHROPIC_API_KEY` | AI explorer (provided by Replit's Anthropic integration) |

## Deployment note

Runs happen in the background after the API answers. On Replit, publish as a **Reserved VM**: Autoscale only gives the app CPU while it is handling a request, so long browser runs stall between dashboard polls.

## Commands

```bash
pnpm install
pnpm run typecheck
pnpm --filter @workspace/db run push   # apply schema changes in development
```
