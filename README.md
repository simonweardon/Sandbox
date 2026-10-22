# Context

**AI-powered alternative to email for teams.**

External people never get a team email address. They submit through a controlled intake portal. Context keeps a live model of what each teammate is working on, then filters, scores, and routes every request by relevance. Messages are grouped by project — not folders — and the primary interface is a conversational agent.

## Stack

- **Frontend**: Next.js (App Router) + Tailwind CSS + shadcn-style UI
- **Backend**: Next.js Route Handlers
- **Database**: PostgreSQL + Prisma
- **Auth**: Auth.js / NextAuth (demo credentials + optional Google OAuth)
- **AI**: OpenAI (structured scoring + tool-calling agent), with offline heuristics when no API key
- **Integrations** (modular `ContextSource` registry):
  - Manual context
  - Google Calendar
  - Linear (real API or demo issues)

## Quick start

### 1. Prerequisites

- Node.js 20+
- PostgreSQL 16+ (or Docker)

```bash
# Option A: Docker
docker compose up -d

# Option B: local Postgres — create DB/user matching .env.example
```

### 2. Install & configure

```bash
cp .env.example .env
npm install
npx prisma migrate dev
npm run db:seed
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 3. Demo login

| Email | Password | Role |
| --- | --- | --- |
| `alex@context.local` | `demo` | Head of Product |
| `jordan@context.local` | `demo` | Staff Engineer |
| `sam@context.local` | `demo` | Partnerships |

Public intake (no login): [http://localhost:3000/intake/surface](http://localhost:3000/intake/surface)

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `AUTH_SECRET` | yes | NextAuth secret (`openssl rand -base64 32`) |
| `AUTH_URL` / `NEXTAUTH_URL` | yes | App origin |
| `DEMO_AUTH_ENABLED` | no | Credentials login (`true` for local) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | no | Google login + Calendar scopes |
| `OPENAI_API_KEY` | no | LLM scoring + agent (heuristics if empty) |
| `OPENAI_MODEL` | no | Default `gpt-4o-mini` |
| `LINEAR_API_KEY` | no | Live Linear sync |

## Product map

| Route | Purpose |
| --- | --- |
| `/intake/[slug]` | Public request portal |
| `/inbox` | Project / relevance grouped views |
| `/inbox/[id]` | Thread + AI summary + feedback + draft approval |
| `/agent` | Conversational agent with tools |
| `/context` | Manual focus + integration sync |
| `/settings` | Team, members, projects |

## Relevance pipeline

1. External submit → `POST /api/intake/[slug]`
2. `scoreRequest()` loads `TeamMemberContext` + projects + prior feedback
3. OpenAI JSON score **or** keyword heuristic
4. Band actions: **HIGH** → route, **MEDIUM** → hold, **LOW** → archive
5. Users mark relevant / not relevant → improves future scoring

## Agent tools

`search_requests`, `get_request`, `summarize_by_relevance`, `get_team_context`, `assign_request`, `move_to_project`, `draft_reply`, `archive_request`, `rescore_request`

Outbound replies are always **`PENDING_APPROVAL`** until a human approves.

## Extending context sources

```ts
// src/lib/integrations/types.ts — implement ContextSource
// src/lib/integrations/registry.ts — register it
```

Add Jira, Notion, Slack, GitHub, etc. without rewriting scoring or the agent. Store per-team config in `IntegrationConfig`.

## Project structure

```
prisma/                 schema + migrations + seed
src/app/                App Router pages & API routes
src/components/         UI + inbox + agent + intake
src/lib/ai/             scoring + agent + tools
src/lib/integrations/   modular context sources
src/lib/auth.ts         Auth.js config
src/lib/db.ts           Prisma client
```

## Scripts

```bash
npm run dev          # Next.js dev server
npm run build        # Production build
npm run db:seed      # Sample team, context, scored requests
npm run db:migrate   # Create / apply migrations
```

## MVP non-goals

- Full bidirectional email sync
- Autonomous outbound sending
- Complex multi-tool realtime fans-out
- Native mobile apps

## License

MIT — sandbox / testing repository.
