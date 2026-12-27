# Vevivo Studio

A web studio site with a project estimator, a client workspace, and Telegram integration. The site supports English, Russian, and Uzbek, with responsive layouts and light and dark themes.

[Live site in English](https://vevivo.cc.cd/?lang=en) · [Case study](docs/case-study.md) · [Run the local demo](#local-demo) · [Architecture](#architecture)

[![Build and tests](https://github.com/popa-vevivo/Vevivo-Studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/popa-vevivo/Vevivo-Studio/actions/workflows/ci.yml)

![The website cost estimator configured for a landing page with a contact form](docs/images/estimator.jpg)

## Features

| Client workspace | Studio dashboard |
| --- | --- |
| Service catalog, interactive site concepts, and a live price estimate | Service, price, and content management |
| Google sign-in, project requests, file uploads, and messages | Requests, statuses, activity, and customer communication |
| Design review and project history | Review moderation, spam controls, and backups |
| Project intake assistant on the website and in Telegram | Lead digests, draft replies, project briefs, and preliminary estimates |

## Studio Agents

| Agent | Workflow |
| --- | --- |
| Lead discovery | A scheduled ChatGPT task checks original public listings and dates. The studio filters duplicate URLs, identifies the project type, and records any published budget or deadline. The owner receives a digest in the dashboard and on Telegram. The `/leads` command lists the latest results. |
| Client intake | The assistant identifies the website format from the client's message, collects missing requirements, and calculates a preliminary estimate from the studio's current pricing. It updates the brief after revisions and flags requests for a human follow-up. |

The website and Telegram share conversation history in D1. The Telegram command `/project` starts a brief, and `/link` generates a one-time link to continue on the website. The text classifier and calculator run without a paid external API. See the [standalone agents repository](https://github.com/popa-vevivo/vevivo-studio-agents) for a dependency-free demo.

## Local Demo

Use **Node.js 24**, which includes SQLite. The project has no third-party npm dependencies.

```bash
git clone https://github.com/popa-vevivo/Vevivo-Studio.git
cd Vevivo-Studio
npm run dev
```

- Open [the English estimator](http://127.0.0.1:5173/?lang=en#calculator) to price a sample build.
- Open [the sample client workspace](http://127.0.0.1:5173/__preview/client?workflow=1) to load a test account with a project, status, and mockup.
- Open [the sample studio dashboard](http://127.0.0.1:5173/__preview/admin?workflow=1) in a separate browser session to view the same sample project from the studio side.

The preview uses disposable local data and simulated services. These sign-in routes are part of the local preview server. The [case study](docs/case-study.md) includes screenshots of the estimator, submitted request, and intake assistant.

## Build and Test

```bash
npm run build
npm test
```

The build creates `dist/server/index.js` with the Worker and static assets. The suite covers sign-in, pricing and submissions, project access, file uploads, review moderation, Telegram with simulated API calls, and the project workflow. GitHub Actions runs the build and test suite on pull requests and pushes to `main`.

## Architecture

| Component | Implementation |
| --- | --- |
| Web interface | HTML, CSS, and vanilla JavaScript |
| API | Cloudflare Workers |
| Project records and conversations | Cloudflare D1 in production, SQLite in local tests |
| Uploaded files | Cloudflare R2 |
| Sign-in | Google Identity Services |
| Notifications and chat | Telegram Bot API |
| Intake | Local text classification, structured brief, and pricing rules |

```text
index.html, account.html, privacy.html   Main pages
styles.css, dashboard.css, contact.css  Responsive styles
demo-*.html                             Interactive site concepts
project-form.js, brief.js, account.js   Estimator, request form, and workspace
studio-agents.js                        Browser interface for the agents
worker/                                 API, project workflows, and integrations
drizzle/                                SQL migrations
tests/, test-*.mjs                       Local integration environment and checks
build-worker.cjs                        Worker build script
wrangler.example.toml                   Hosting configuration example
.env.example                            Environment variable names
```

## Self-Hosting

The estimator and pages ship with a Worker. The client workspace, authentication, project records, and Telegram integration require that Worker and its server bindings.

1. Create a D1 database and an R2 bucket, then bind them as `DB` and `BUCKET`.
2. Copy `wrangler.example.toml` to `wrangler.toml`, fill in your resource identifiers, and apply the SQL migrations in `drizzle/` in filename order.
3. Create a Google OAuth web client and authorize your site's HTTPS origin.
4. Set server secrets in your hosting environment. Keep secret values outside the public repository.
5. Build and deploy the Worker. Set `SITE_ORIGIN` when building for a different domain. It controls SEO and Telegram links.

| Setting | Purpose |
| --- | --- |
| `ADMIN_EMAIL` | Verified Google account that can access the studio dashboard |
| `GOOGLE_CLIENT_ID` | Google Identity Services OAuth client ID |
| `STUDIO_STORAGE_KEY` | Random server-side key encoded as 64 hexadecimal characters |
| `TELEGRAM_BOT_TOKEN` | Optional bot token |
| `TELEGRAM_CHAT_ID` | Optional notification chat ID |
| `STUDIO_LEAD_IMPORT_TOKEN` | Optional secret for importing scheduled lead results |
| `SITE_ORIGIN` | Public HTTPS origin used at build time |

Configure Telegram from the studio dashboard and enable bot commands for intake. To connect a scheduled lead search, use a random 64-character hexadecimal import secret and submit results to `POST /api/leads/import` with a bearer token. The `leads` array accepts up to eight records containing `url`, `published` (YYYY-MM-DD), `title`, `summary`, and `reply`. Use a dedicated test bot during development.

## Privacy

The preview and tests use fictional accounts and test values. Production project records, conversations, and secrets live outside the repository. Local configuration and generated builds are excluded by `.gitignore`.

[Studio website](https://vevivo.cc.cd) · [Telegram](https://t.me/vevivo_studio) · [vevivo](https://vevivo.calmcivet257.chatgpt.site/app#user=vevivo)
