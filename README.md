# 🇦🇪 UAE Jobs Telegram Bot

A production-ready Telegram chatbot that helps users find the latest jobs in
the UAE and automatically sends new matching vacancies every **30 minutes**.

**Categories:** 💻 Technology/IT · 💼 Sales · 🎧 Customer Service · ☎️ Call Center
**Locations:** Dubai, Abu Dhabi, Sharjah, Ajman, Ras Al Khaimah, Fujairah,
Umm Al Quwain, and Remote (UAE)
**Sources:** GulfJobSites (free public JSON API, works out of the box),
LinkedIn Jobs, Indeed UAE, NaukriGulf — via **official APIs / authorized
feeds only** (see [Job providers](#job-providers-official-apis-only)).

## Features

- 🔎 Guided search with inline buttons: category → city → experience →
  employment type → salary range → date posted
- 🃏 Rich job cards (title, company, city/remote, experience, type, salary,
  date posted, source, original application link) with **Apply Now**,
  **Save Job**, **More Details**, **Create Alert**, and **Next Jobs**
  pagination
- 🔔 Job alerts: enable, pause, resume, delete — users are notified only
  about **new** jobs matching their preferences, never twice about the
  same job
- ⏱ Background worker fetches new jobs every 30 minutes (BullMQ repeatable
  job), normalizes them into one model, and **deduplicates across sources**
  via a title+company+city fingerprint
- 📅 Freshness priority: last 24h first, then 3 days, then 7 days;
  expired/inactive listings are filtered out
- 🛠 Admin REST API (source health, stats, users, alerts) protected by an
  API key, plus a public `/health` endpoint
- 🐳 Docker + Docker Compose (app, worker, PostgreSQL 16, Redis 7)

## Architecture

```
Telegram ──► BotModule (Telegraf) ──► Users / Jobs / Alerts services ──► PostgreSQL (Prisma)
                                          ▲
BullMQ repeatable job (*/30 * * * *)      │
        │                                 │
        ▼                                 │
JobFetchProcessor ─► ProvidersService ─► GulfJobSites / LinkedIn / Indeed /
        │                                 NaukriGulf adapters
        │                                 (official APIs only, retry + throttle)
        ├─► JobsService.ingest (fingerprint dedupe, upsert)
        ├─► JobsService.expireStaleJobs
        └─► NotificationsService (match alerts → send cards → record sent)
Redis (BullMQ)        AdminModule + HealthModule (REST)
```

Two processes share one codebase:

| Process | Entrypoint | Role |
| --- | --- | --- |
| `app` | `src/main.ts` | Telegram bot (polling or webhook) + REST API + scheduler |
| `worker` | `src/worker.ts` | BullMQ processor: fetch → dedupe → expire → notify |
| `combined` | `src/main-combined.ts` | Single process: app + worker (free-tier deployment) |

The worker sets `BOT_LAUNCH_UPDATES=false` so it never competes with the app
for Telegram updates; it only *sends* messages through the Bot API.

## Prerequisites

- Node.js 20+ and npm
- Docker + Docker Compose (recommended), **or** local PostgreSQL 16 + Redis 7
- A Telegram bot token from [@BotFather](https://t.me/BotFather)

## Telegram BotFather setup

1. Open Telegram and message **@BotFather**.
2. Send `/newbot`, choose a display name (e.g. `UAE Jobs Bot`) and a unique
   username ending in `bot` (e.g. `uae_jobs_alert_bot`).
3. Copy the HTTP API token BotFather gives you into `.env` as
   `TELEGRAM_BOT_TOKEN`.
4. (Optional) Send `/setcommands` to BotFather and paste:

   ```
   start - Welcome and category selection
   search - Search jobs with filters
   latest - Latest UAE jobs
   tech - Technology and IT jobs
   sales - Sales jobs
   customer_service - Customer Service jobs
   call_center - Call Center jobs
   alerts - Manage job alerts
   saved - Saved jobs
   settings - City, category and notification preferences
   help - How to use this bot
   ```

## Quick start (Docker)

```bash
cp .env.example .env
# Edit .env: set TELEGRAM_BOT_TOKEN and ADMIN_API_KEY at minimum.
docker compose up --build -d
docker compose logs -f app worker
```

The app container runs `prisma migrate deploy` on startup, then starts the
bot and API on `http://localhost:3000`. The worker starts fetching jobs
immediately (`FETCH_ON_STARTUP=true`) and then every 30 minutes.

Seed sample data (16 demo jobs across all categories/cities, a demo user and
alert) so the bot is demoable before provider APIs are configured:

```bash
docker compose exec app npx prisma db seed
```

Then open your bot in Telegram and send `/start`.

## Local development (without Docker for the app)

```bash
cp .env.example .env          # set TELEGRAM_BOT_TOKEN, DATABASE_URL, REDIS_*
npm install
npx prisma generate
npx prisma migrate dev        # creates tables from prisma/schema.prisma
npm run prisma:seed           # optional sample data
npm run start:dev             # app: bot + API on :3000 (watch mode)
npm run start:worker:dev      # in a second terminal: background worker
```

You still need PostgreSQL and Redis running somewhere; the quickest way is
`docker compose up postgres redis -d` and pointing `.env` at localhost.

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | ✅ | Bot token from @BotFather |
| `TELEGRAM_MODE` | | `polling` (default) or `webhook` |
| `TELEGRAM_WEBHOOK_DOMAIN` | webhook mode | Public HTTPS base URL, e.g. `https://jobs.example.com` |
| `TELEGRAM_WEBHOOK_PATH` | | Default `/telegram/webhook` |
| `TELEGRAM_WEBHOOK_SECRET` | | Shared secret verified on webhook calls |
| `BOT_LAUNCH_UPDATES` | | `false` = sender-only process (worker) |
| `DATABASE_URL` | ✅ | PostgreSQL connection string |
| `REDIS_URL` | | Full Redis URL (e.g. Upstash `rediss://…`, TLS auto); takes precedence over the `REDIS_HOST`… values |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` / `REDIS_DB` | | Redis for BullMQ (local Docker) |
| `RUN_WORKER_IN_PROCESS` | | `true` (default) = app also runs the BullMQ processor + scheduler; `false` = API-only app |
| `ADMIN_API_KEY` | | Key required in `x-admin-api-key` header for `/admin/*` |
| `LINKEDIN_API_BASE_URL` / `LINKEDIN_API_KEY` | | Official LinkedIn partner API access |
| `INDEED_API_BASE_URL` / `INDEED_API_KEY` | | Official Indeed partner API access |
| `NAUKRIGULF_API_BASE_URL` / `NAUKRIGULF_API_KEY` | | Official NaukriGulf partner/feed access |
| `GULFJOBSITES_ENABLED` | | GulfJobSites source on/off (default `true`; no key needed) |
| `GULFJOBSITES_API_BASE_URL` | | Override GulfJobSites API base (default `https://gulfjobsites.com/uae/api`) |
| `PROVIDER_TIMEOUT_MS` | | Per-request timeout (default 15000) |
| `PROVIDER_MAX_RETRIES` | | Retries with exponential backoff (default 3) |
| `PROVIDER_MIN_INTERVAL_MS` | | Min interval between provider requests (default 1000) |
| `FETCH_ON_STARTUP` | | Run a fetch cycle when the worker starts (default `true`) |
| `JOBS_PAGE_SIZE` | | Job cards per page in Telegram (default 5) |
| `PORT` | | HTTP port (default 3000) |

All secrets live in environment variables only — `.env` is git-ignored and
never baked into the Docker image.

## Job providers (official APIs only)

This project **does not scrape** LinkedIn, Indeed, or NaukriGulf, and never
bypasses login pages, CAPTCHAs, `robots.txt`, rate limits, or platform terms.
Each source is an adapter behind a common `JobProvider` interface that talks
to an **official API, authorized feed, or compliant third-party service**
you configure:

| Source | How to get access | Env vars |
| --- | --- | --- |
| LinkedIn Jobs | LinkedIn Talent Solutions / Job Posting API partner program, or a licensed aggregator | `LINKEDIN_API_BASE_URL`, `LINKEDIN_API_KEY` |
| Indeed UAE | Indeed Publisher / Job Sync API partner program, or a licensed aggregator | `INDEED_API_BASE_URL`, `INDEED_API_KEY` |
| NaukriGulf | NaukriGulf partner / feed access, or a licensed aggregator | `NAUKRIGULF_API_BASE_URL`, `NAUKRIGULF_API_KEY` |
| GulfJobSites | Free public read-only JSON API — no account, no key | `GULFJOBSITES_ENABLED` (default on), optional `GULFJOBSITES_API_BASE_URL` |

### GulfJobSites (enabled by default)

[GulfJobSites](https://gulfjobsites.com/uae/api/) publishes a free,
read-only JSON API for UAE jobs, so this source works with **zero
configuration** — no new accounts or keys. Category mapping: Tech →
`software-engineering` + `information-technology`, Sales →
`sales-business-development`, Customer Service → `customer-service`,
Call Center → `customer-service` with a `call center` keyword query.
Coverage is strongest for Sales and Customer Service; Tech listings are
thin (often only a handful per week), and the API publishes no salary or
experience fields.

Their terms are respected by design ("search, don't copy"): every job
card links the original GulfJobSites URL (kept verbatim, including their
utm attribution), job summaries/descriptions are **never stored**, and
GulfJobSites rows are purged from the database 14 days after their
posted date. One 30-minute fetch cycle makes at most **25 requests**
(5 functions × up to 5 pages of 10, stopping early when there are no
more pages) — at most 50/hour against their 600 requests/hour limit.
The API may stop without notice; if it does, the source is marked
temporarily unavailable and the bot continues with the other sources.
Disable it any time with `GULFJOBSITES_ENABLED=false`.

Each adapter documents the JSON response shape it expects at the top of its
file (`src/providers/*.provider.ts`). If your aggregator returns a different
shape, adjust only that adapter's `normalize()` mapping — everything
downstream consumes the unified `NormalizedJob` model.

**When a source is not configured or its API fails**, the bot keeps running:
the source is marked `NOT_CONFIGURED` / `UNAVAILABLE` in the `job_sources`
table, the failure is recorded in `search_logs`, other sources continue, and
the status is visible via `GET /health` and `GET /admin/sources` as
"temporarily unavailable".

## Bot commands

| Command | Description |
| --- | --- |
| `/start` | Welcome message + category selection |
| `/search` | Guided search: category, city, experience, type, salary, date |
| `/latest` | Latest UAE jobs (all categories) |
| `/tech` | Latest Technology / IT jobs |
| `/sales` | Latest Sales jobs |
| `/customer_service` | Latest Customer Service jobs |
| `/call_center` | Latest Call Center jobs |
| `/alerts` | View alerts; pause, resume, or delete each one |
| `/saved` | Saved jobs with Apply / Remove buttons |
| `/settings` | Update city, category, experience, notification preferences |
| `/help` | Usage help |

## Admin & health API

```bash
# Public
curl http://localhost:3000/health

# Admin (header required)
curl -H "x-admin-api-key: $ADMIN_API_KEY" http://localhost:3000/admin/sources
curl -H "x-admin-api-key: $ADMIN_API_KEY" http://localhost:3000/admin/stats
curl -H "x-admin-api-key: $ADMIN_API_KEY" "http://localhost:3000/admin/users?page=1&pageSize=50"
curl -H "x-admin-api-key: $ADMIN_API_KEY" "http://localhost:3000/admin/alerts?page=1&pageSize=50"
```

- `GET /health` — status, uptime, DB check, per-source availability
- `GET /admin/sources` — fetch status per source (incl. failed/unavailable)
  and the 20 most recent search logs
- `GET /admin/stats` — users, jobs, alerts, saved jobs, notifications,
  breakdowns by category and source
- `GET /admin/users` — paginated users with preferences and counts
- `GET /admin/alerts` — paginated alerts with owner info

## Database

Prisma schema (`prisma/schema.prisma`) with tables: `users`,
`user_preferences`, `job_alerts`, `jobs`, `job_sources`, `saved_jobs`,
`sent_notifications`, `search_logs`.

Key constraints:

- `jobs.fingerprint` is **unique** — the same vacancy from multiple sources
  collapses into one row.
- `sent_notifications (userId, jobId)` is **unique** — a job is never sent
  to the same user twice.
- `saved_jobs (userId, jobId)` is **unique**.

Migrations live in `prisma/migrations/`; the app runs
`prisma migrate deploy` on container startup. For schema changes in
development use `npx prisma migrate dev`.

## Tests

```bash
npm test
```

Unit tests (Jest, no live DB/Redis needed) cover:

- **Deduplication** — fingerprint stability across sources, punctuation and
  corporate-suffix normalization (`src/common/fingerprint.spec.ts`)
- **Alert matching** — category/city/remote, experience, employment type,
  salary overlap, date windows, expiry, keywords, freshness ordering
  (`src/common/matching.spec.ts`)
- **Notification logic** — only new + matching jobs are sent, never twice
  to the same user, blocked-user handling
  (`src/notifications/notifications.service.spec.ts`)

## Deployment (VPS with Docker)

1. Provision a VPS with Docker + Docker Compose, point a domain at it if you
   plan to use webhook mode.
2. Clone the project, `cp .env.example .env`, and set production values:
   strong `ADMIN_API_KEY`, `POSTGRES_PASSWORD`, provider credentials.
3. `docker compose up --build -d`
4. Seed once if desired: `docker compose exec app npx prisma db seed`
5. Put the app behind an HTTPS reverse proxy (Caddy/Nginx) if exposing the
   admin API or webhook publicly. Keep `/admin/*` behind the API key and,
   ideally, IP allow-listing.

**Polling vs webhook:** polling (default) needs no public URL and is fine
for a single instance. Webhook mode (`TELEGRAM_MODE=webhook` +
`TELEGRAM_WEBHOOK_DOMAIN=https://your-domain`) is recommended at scale; the
app registers the webhook on startup and verifies
`TELEGRAM_WEBHOOK_SECRET` on every update. Only one process may consume
updates — the worker already runs sender-only.

**Scaling notes:** run multiple `worker` replicas safely (BullMQ distributes
jobs; the repeatable schedule is registered once by job id). Keep a single
`app` replica in polling mode; in webhook mode you can scale `app` behind a
load balancer.

## Deployment (fully free, no credit card)

One **Render** free web service + **Neon** free PostgreSQL + **Upstash**
free Redis runs the whole bot 24/7 at $0. A single process
(`src/main-combined.ts`, `npm run start:combined`) serves the Telegram
webhook + admin/health API **and** runs the BullMQ worker
(`RUN_WORKER_IN_PROCESS=true`); `REDIS_URL` accepts Upstash `rediss://`
URLs with TLS. The included [`render.yaml`](render.yaml) Blueprint wires
it up: push to GitHub, create a Blueprint on Render, fill the secret env
vars in the dashboard, set `TELEGRAM_WEBHOOK_DOMAIN` to the Render URL,
and add a free UptimeRobot monitor on `/health` (5-minute interval) so
the free service does not sleep.

Step-by-step guide in Egyptian Arabic:
[دليل-النشر-المجاني.md](دليل-النشر-المجاني.md)

## Project structure

```
├── prisma/
│   ├── schema.prisma            # 8 tables + enums
│   ├── migrations/              # initial migration
│   └── seed.ts                  # sample UAE jobs, sources, demo user/alert
├── src/
│   ├── main.ts                  # app entrypoint (bot + API)
│   ├── main-combined.ts         # single-process entrypoint (app + worker)
│   ├── worker.ts                # worker entrypoint (BullMQ processor)
│   ├── app.module.ts / worker.module.ts
│   ├── config/                  # typed env configuration + validation
│   ├── prisma/                  # PrismaService (global)
│   ├── common/                  # constants, NormalizedJob, fingerprint,
│   │                            # matching/freshness logic (+ tests)
│   ├── providers/               # JobProvider interface, base HTTP provider
│   │                            # (retry/backoff/throttle), GulfJobSites /
│   │                            # LinkedIn / Indeed / NaukriGulf adapters,
│   │                            # orchestration service
│   ├── jobs/                    # ingest+dedupe, search+pagination, expiry
│   ├── users/                   # Telegram users, preferences, saved jobs
│   ├── alerts/                  # alert CRUD (create/pause/resume/delete)
│   ├── notifications/           # new-job dispatch, never-send-twice (+ tests)
│   ├── bot/                     # Telegraf handlers, keyboards, formatters,
│   │                            # webhook controller, per-user throttling
│   ├── queue/                   # BullMQ queue, 30-min scheduler, processor
│   ├── admin/                   # /admin/* REST API + API-key guard
│   └── health/                  # GET /health
├── Dockerfile                   # multi-stage, non-root runtime
├── docker-compose.yml           # app + worker + postgres + redis
├── docker-entrypoint.sh         # prisma migrate deploy, then start
└── .env.example
```

## License

MIT
