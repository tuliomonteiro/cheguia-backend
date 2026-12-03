# Cheguia

AI-powered guide for Brazilians and other newcomers navigating Paraguayan bureaucracy. Users can chat in Portuguese or Spanish and get grounded, source-cited answers about immigration, taxes, banking, utilities, and daily life in Paraguay.

This repo contains both the Django backend (root) and the Next.js frontend (`frontend/`).

---

## Table of Contents

- [Overview](#overview)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [API Reference](#api-reference)
- [Getting Started](#getting-started)
  - [With Docker (recommended)](#with-docker-recommended)
  - [Without Docker](#without-docker)
  - [Frontend (Next.js)](#frontend-nextjs)
- [Deployment](#deployment)
- [Tests](#tests)
- [Backoffice (Django admin)](#backoffice-django-admin)
- [Environment Variables](#environment-variables)
- [Knowledge Base](#knowledge-base)
- [Settings](#settings)
- [Development Roadmap](#development-roadmap) — and [ROADMAP.md](ROADMAP.md) for what's next

---

## Overview

Cheguia is a chat-based assistant that helps newcomers deal with Paraguayan bureaucracy. The Django backend exposes a REST API, consumed by the Next.js frontend in `frontend/` (a separate app within this repo, deployed independently).

Core features:

- **Conversational AI** — persistent chat sessions with full message history
- **RAG (Retrieval-Augmented Generation)** — answers are grounded in a curated knowledge base of Paraguay-specific documents, retrieved by vector similarity
- **JWT Authentication** — stateless, token-based auth with access/refresh token rotation
- **Multilingual** — responds in the language the user writes in (Portuguese or Spanish)

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend framework | Django 4.2 + Django REST Framework |
| AI | LangChain + OpenAI `gpt-4o-mini` |
| Embeddings | OpenAI `text-embedding-3-small` (1536 dimensions) |
| Vector search | PostgreSQL + pgvector (HNSW index, cosine similarity) |
| Auth | djangorestframework-simplejwt (JWT bearer tokens) |
| Server | Gunicorn |
| Containerisation | Docker + docker-compose |
| Frontend framework | Next.js 16 (App Router, React 19, TypeScript) |
| Frontend styling | Tailwind CSS |

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                     Client                          │
│   Next.js app in frontend/ (JWT stored client-side)  │
│              or a mobile app                        │
└────────────────────┬────────────────────────────────┘
                     │ HTTP + JWT
┌────────────────────▼────────────────────────────────┐
│                    Gunicorn                         │
│              (WSGI process manager)                 │
└────────────────────┬────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────┐
│                Django + DRF                         │
│                                                     │
│  /api/auth/     → JWT register / login / me         │
│  /api/sessions/ → chat session management           │
│  /api/chat/     → stateless quick-chat              │
│  /api/health/   → health check                      │
└──────┬─────────────────────────┬───────────────────-┘
       │                         │
┌──────▼──────┐         ┌────────▼────────────────────┐
│  PostgreSQL  │         │       OpenAI API             │
│  + pgvector  │◄────────│  text-embedding-3-small      │
│              │  embed  │  gpt-4o-mini                 │
│  documents   │  query  └─────────────────────────────┘
│  embeddings  │
│  chat data   │
└─────────────┘
```

### RAG Flow

Every chat message triggers this pipeline before calling the LLM:

```
User message
    │
    ▼
text-embedding-3-small  ──►  1536-dimensional vector
    │
    ▼
HNSW index (cosine similarity, threshold ≤ 0.3)
    │
    ▼
Top-5 relevant document excerpts (≤ 4000 chars)
    │
    ▼
Injected into system prompt
    │
    ▼
gpt-4o-mini  ──►  Grounded answer + source URLs
```

If no documents match the threshold, the model answers from its own knowledge — no errors, no degradation.

---

## Project Structure

```
cheguia-backend/
├── ai/                         # AI processing layer
│   ├── embeddings.py           # OpenAI embeddings with cache
│   ├── rag.py                  # Vector similarity retrieval
│   ├── service.py              # LangChain chat + RAG orchestration
│   └── models.py               # AIInteraction, EmbeddingCache
│
├── chat/                       # Chat sessions and messages
│   ├── models.py               # ChatSession, Message
│   ├── serializers.py
│   ├── views.py                # Session CRUD + message send/receive
│   └── urls.py
│
├── documents/                  # Knowledge base
│   ├── models.py               # Document, DocumentTemplate
│   ├── serializers.py
│   └── management/
│       └── commands/
│           ├── ingest_documents.py   # CLI to embed and load documents
│           └── eval_retrieval.py     # CLI to measure retrieval quality (hit@1/5, distances)
│
├── users/                      # Authentication
│   ├── models.py               # Custom User (UUID pk, email login)
│   ├── serializers.py          # RegisterSerializer, UserSerializer
│   ├── views.py                # register, me
│   └── urls.py
│
├── api/                        # Shared / stateless endpoints
│   ├── views.py                # /api/chat/, /api/health/
│   └── urls.py
│
├── cheguia/                    # Django project config
│   ├── settings/
│   │   ├── base.py             # Shared settings (all secrets from env)
│   │   ├── dev.py              # DEBUG=True, AllowAny, localhost CORS
│   │   └── prod.py             # DEBUG=False, HTTPS headers, env-driven hosts
│   ├── urls.py
│   ├── wsgi.py                 # Defaults to prod settings
│   └── asgi.py
│
├── docker/
│   └── entrypoint.sh           # Waits for DB → migrate → start gunicorn
│
├── frontend/                   # Next.js chat UI (separate app, own package.json)
│   ├── src/
│   │   ├── app/
│   │   │   ├── layout.tsx      # Wraps the app in AuthProvider
│   │   │   ├── page.tsx        # Chat UI: sessions sidebar + message thread
│   │   │   ├── login/page.tsx
│   │   │   └── register/page.tsx
│   │   └── lib/
│   │       ├── api.ts          # Typed fetch client for every backend endpoint
│   │       └── auth-context.tsx # JWT storage (localStorage) + auth state
│   ├── package.json
│   └── .env.example             # NEXT_PUBLIC_API_URL
│
├── Dockerfile
├── docker-compose.yml
├── gunicorn.conf.py
├── requirements.txt
└── .env.example
```

---

## API Reference

### Authentication — `/api/auth/`

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/register/` | Public | Create a new user account |
| POST | `/api/auth/token/` | Public | Login — returns `access` + `refresh` tokens |
| POST | `/api/auth/token/refresh/` | Public | Refresh an access token |
| GET | `/api/auth/me/` | Required | Return the authenticated user's profile |
| PATCH | `/api/auth/me/` | Required | Update profile (`username`, `language_preference`; email is immutable) |
| POST | `/api/auth/password/change/` | Required | Change password (`current_password`, `new_password`, `new_password2`); existing JWTs stay valid until expiry |

**Register**
```json
POST /api/auth/register/
{
  "email": "user@example.com",
  "username": "joao",
  "password": "StrongPass123!",
  "password2": "StrongPass123!",
  "language_preference": "pt"
}
```

**Login**
```json
POST /api/auth/token/
{ "email": "user@example.com", "password": "StrongPass123!" }

→ { "access": "eyJ...", "refresh": "eyJ..." }
```

All subsequent requests must include:
```
Authorization: Bearer <access_token>
```

Rate limits apply to every endpoint (see `THROTTLE_*` env vars); exceeding one returns `429 Too Many Requests` with a `Retry-After` header. Chat endpoints use the stricter `THROTTLE_CHAT` rate, and a throttled request is blocked before any AI call is made.

---

### Chat Sessions — `/api/`

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/sessions/` | List all sessions for the authenticated user |
| POST | `/api/sessions/` | Create a new chat session |
| GET | `/api/sessions/{id}/` | Get a session with full message history |
| DELETE | `/api/sessions/{id}/` | Delete a session and all its messages |
| GET | `/api/sessions/{id}/messages/` | List messages in a session |
| POST | `/api/sessions/{id}/messages/` | Send a message — triggers AI response |
| GET | `/api/sessions/{id}/messages/{message_id}/feedback/` | Get feedback left on a message (`null` if none yet) |
| POST | `/api/sessions/{id}/messages/{message_id}/feedback/` | Rate a message 👍/👎 (upsert — rating again replaces it) |

**Send a message**
```json
POST /api/sessions/{id}/messages/
{ "content": "Como obter o RUC no Paraguai?" }

→ 201
{
  "user": {
    "id": "...",
    "role": "user",
    "content": "Como obter o RUC no Paraguai?",
    "sources": [],
    "feedback": null,
    "created_at": "2025-01-01T12:00:00Z"
  },
  "assistant": {
    "id": "...",
    "role": "assistant",
    "content": "O RUC é o número de identificação fiscal...",
    "sources": ["https://www.set.gov.py/..."],
    "feedback": null,
    "created_at": "2025-01-01T12:00:01Z"
  }
}
```

**Rate a message** — only assistant messages accept feedback (400 on a user message):
```json
POST /api/sessions/{id}/messages/{message_id}/feedback/
{ "rating": "down", "comment": "não respondeu minha pergunta" }

→ 200 (201 the first time)
{
  "id": "...",
  "rating": "down",
  "comment": "não respondeu minha pergunta",
  "created_at": "2025-01-01T12:00:02Z",
  "updated_at": "2025-01-01T12:00:05Z"
}
```

---

### Other

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/chat/` | Required (dev: open) | Stateless quick-chat (no session history) |
| GET | `/api/health/` | Public | Health check |

---

## Getting Started

### With Docker (recommended)

**Prerequisites:** Docker and Docker Compose.

```bash
# 1. Clone the repository
git clone https://github.com/tuliomonteiro/cheguia-backend.git
cd cheguia-backend

# 2. Create your environment file
cp .env.example .env
# Edit .env — at minimum set SECRET_KEY and OPENAI_API_KEY

# 3. Build and start all services
docker compose up --build

# 4. (Optional) Load sample Paraguay knowledge base documents
docker compose exec web python manage.py ingest_documents --sample
```

The API will be available at **http://localhost:8000**.

The `entrypoint.sh` script automatically runs database migrations on every startup — no manual step needed.

---

### Without Docker

**Prerequisites:** Python 3.11+, PostgreSQL 14+ with the pgvector extension.

```bash
# 1. Clone and enter the project
git clone https://github.com/tuliomonteiro/cheguia-backend.git
cd cheguia-backend

# 2. Create and activate a virtual environment
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate

# 3. Install dependencies
pip install -r requirements.txt

# 4. Set up environment variables
cp .env.example .env
# Edit .env with your database credentials and API keys

# 5. Enable pgvector in PostgreSQL (run once, as a superuser)
psql -U postgres -c "CREATE EXTENSION IF NOT EXISTS vector;"

# 6. Run database migrations
python manage.py migrate

# 7. Start the development server
python manage.py runserver

# 8. (Optional) Load sample documents
python manage.py ingest_documents --sample
```

---

### Frontend (Next.js)

**Prerequisites:** Node.js 20+, and the backend running (Docker or bare-metal) on **http://localhost:8000**.

```bash
cd frontend

# 1. Install dependencies
npm install

# 2. Set up environment variables
cp .env.example .env.local
# Defaults to NEXT_PUBLIC_API_URL=http://localhost:8000 — adjust if the API runs elsewhere

# 3. Start the dev server
npm run dev
```

The UI will be available at **http://localhost:3000**. `cheguia/settings/dev.py` already whitelists `http://localhost:3000` in `CORS_ALLOWED_ORIGINS`, so no backend changes are needed for local dev.

Assistant replies render as sanitized Markdown (GFM — lists, tables, links; raw HTML is escaped and `javascript:` URLs neutralised), and each reply's RAG citations appear as deduplicated links to the official sources (`set.gov.py`, `migraciones.gov.py`, …). User messages always render as plain text.

The UI is localized to Portuguese and Spanish (`frontend/src/lib/i18n.ts`): a logged-in user's `language_preference` wins; before login the browser language decides, with Spanish as the fallback (matching the backend default). The register form includes a language selector that persists the choice to the backend, and `/settings` lets a signed-in user switch language (the UI flips immediately) and change their password. Sessions can be deleted from the sidebar (hover → ✕, with confirmation).

Auth uses JWT bearer tokens (no cookies): the token pair lives in `frontend/src/lib/token-store.ts` (in-memory, persisted to `localStorage`), and `frontend/src/lib/api.ts` attaches `Authorization: Bearer <access>` to every request. When an authenticated request gets a 401 (access token expired — 60-minute lifetime), the client transparently refreshes via `/api/auth/token/refresh/`, stores the rotated pair, and retries the request once; concurrent requests share a single in-flight refresh. Only a definitively rejected refresh token logs the user out — transient network failures never do. `AuthProvider` (`frontend/src/lib/auth-context.tsx`) subscribes to the token store so rotated tokens propagate to React state and a rejected refresh redirects to `/login`.

---

## Deployment

`render.yaml` at the repo root is a [Render Blueprint](https://render.com/docs/infrastructure-as-code)
describing the API service, its Postgres, and the frontend. It is the source of
truth for the deployed configuration — change it there, not in the dashboard, so
the two do not drift.

The frontend deploys as a **static site**, not a Node service: every route in
`frontend/` is a client component, so `output: "export"` in `next.config.ts`
emits plain HTML/JS and nothing runs server-side at request time. The practical
win is that a static site never sleeps, so the page loads instantly even while
the API is still waking. `trailingSlash: true` is what makes that safe — it
emits `login/index.html` rather than `login.html`, so a refresh on `/login`
resolves without host-specific rewrite rules.

Because the frontend is static, `NEXT_PUBLIC_API_URL` is **baked into the
bundle at build time**. Pointing the app at a different API means rebuilding,
not just editing an environment variable. The backend's `CORS_ALLOWED_ORIGINS`
has to name the frontend's origin including the scheme, which is why it is a
literal in the Blueprint rather than a `fromService` reference — those yield a
bare hostname. Rename either service and both values need updating.

The service runs the repo `Dockerfile`, whose entrypoint waits for the database
and applies migrations before Gunicorn starts, so a deploy migrates itself. The
`documents/0002_vectorfield` migration issues `CREATE EXTENSION IF NOT EXISTS
vector`, which requires a Postgres with pgvector available — Render Postgres,
Supabase, Neon and RDS all qualify; verify before moving to another host,
because the whole RAG path depends on it.

First sync:

1. Push the Blueprint to the branch the service tracks (`main`).
2. Create the Blueprint in Render against this repo and review the plan.
3. Supply the values marked `sync: false` when prompted — `OPENAI_API_KEY`,
   `DJANGO_ADMIN_URL` (pick something non-obvious) and `SENTRY_DSN` (empty
   disables it). `SECRET_KEY` is generated by Render and `DATABASE_URL` is
   wired from the database, so no secret belongs in the file. Render prompts
   for `sync: false` values **only on the first sync** — later ones are added
   to the service by hand.
4. Approve the sync, then check `GET /api/health/` on the service URL.
5. Create an admin login (`python manage.py createsuperuser` in a Render shell)
   and seed the knowledge base — neither happens automatically.

A first sync creates the service before it can attach an env var that
self-references it, so the very first deploy boots without `ALLOWED_HOSTS` and
fails; Render queues a second deploy that succeeds. Expect one failed deploy on
a fresh Blueprint — it is not a misconfiguration.

Three Blueprint details that are easy to get wrong, all load-bearing:

- `ALLOWED_HOSTS` self-references the service through
  `envVarKey: RENDER_EXTERNAL_HOSTNAME`. The similar-looking `property: host`
  is the *private* network name, which would make Django reject every public
  request with a 400. Serving a custom domain means adding that hostname too.
- The database is referenced by `connectionString` into `DATABASE_URL`, because
  a Render Postgres exposes no `host`/`port` property of its own — those belong
  to web and private services.
- The static site takes no `region` (it is CDN-served) and no `startCommand`;
  `staticPublishPath` replaces the latter, resolved relative to `rootDir`.

Two things to know about the free tier: the free Postgres is **deleted 30 days
after creation**, so move to a paid plan before then if the data matters, and a
free web service spins down when idle, so the first request after a pause pays
a cold start.

Running behind a TLS-terminating proxy is already handled: `prod.py` sets
`SECURE_PROXY_SSL_HEADER`, without which `SECURE_SSL_REDIRECT` would redirect
proxied requests forever.

Seed the knowledge base once the service is up, or retrieval returns no sources:

```bash
python manage.py ingest_documents --sample
```

---

## Tests

The backend has an `APITestCase`/`SimpleTestCase` suite in each app's `tests.py`
(auth, sessions/messages, quick chat, AI service contracts, embedding cache,
pgvector retrieval, KB ingestion). AI is mocked at the seam — `get_response`
in view tests, the provider's `complete`/`embed` in service tests — so the
suite never hits a real AI API. The pgvector tests run against the real test
database, so Postgres with the `vector` extension must be reachable (same
requirement as `migrate`).

```bash
python manage.py test           # inside docker: docker compose exec web python manage.py test
```

CI (`.github/workflows/ci.yml`) runs the suite on every PR and push to `main`
against a pgvector service container — under `cheguia.settings.base`, so the
`IsAuthenticated` default is in force — plus `eslint` and `next build` for the
frontend.

Note: `api/chat/`'s permission is deliberately settings-dependent (open in dev,
JWT in base/prod), so its tests assert behavior, not auth; endpoints with
explicit `IsAuthenticated` decorators are tested for auth under any settings.

---

## Backoffice (Django admin)

A staff-only backoffice lives on the backend (default `http://localhost:8000/admin/`) — separate from the user-facing frontend, which never links to it. Registered there:

- **Users** — search by email, flip `is_premium`/`is_staff`, change passwords (email is the login field).
- **Chat sessions** — filterable list with the full message transcript inline (read-only), for support/debugging.
- **Documents** — knowledge-base browser. Title/content are deliberately read-only (embeddings derive from them; updates must go through `ingest_documents --update`); type, language, and source URL are editable, and orphaned rows can be deleted.
- **Embedding cache** — view/delete-only (deleting entries is the sanctioned fix after an embedding-model change).

Access requires `is_staff`. Create an admin with `python manage.py createsuperuser` (inside docker: `docker compose exec web python manage.py createsuperuser`) and log in with the **email**. In production, set `DJANGO_ADMIN_URL` to a non-obvious path (the default `/admin/` then 404s) and note the admin needs static-file serving to render styled under `DEBUG=False`.

---

## Environment Variables

### Backend

Copy `.env.example` to `.env` and fill in the values.

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `SECRET_KEY` | Yes | — | Django secret key (long random string) |
| `DJANGO_SETTINGS_MODULE` | No | `cheguia.settings.dev` | Settings module to use |
| `DATABASE_URL` | No | `""` | Full connection URL (`postgresql://user:pass@host:port/db`). When set it **overrides every `DB_*` var below** — managed hosts hand out a URL rather than discrete parts |
| `DB_NAME` | No | `paraguay_guide` | PostgreSQL database name (ignored if `DATABASE_URL` is set) |
| `DB_USER` | Yes | — | PostgreSQL user |
| `DB_PASSWORD` | No | `""` | PostgreSQL password |
| `DB_HOST` | No | `localhost` | Database host (`db` when using docker-compose) |
| `DB_PORT` | No | `5432` | Database port |
| `OPENAI_API_KEY` | Yes | — | OpenAI API key (`sk-...`) |
| `THROTTLE_ANON` | No | `30/min` | Global rate limit for unauthenticated requests |
| `THROTTLE_USER` | No | `120/min` | Global rate limit for authenticated requests |
| `THROTTLE_CHAT` | No | `15/min` | Stricter limit for AI-cost-bearing endpoints (`/api/chat/`, message posts) |
| `DJANGO_ADMIN_URL` | No | `admin/` | Mount path of the backoffice — pick a non-obvious one in production |
| `LOG_LEVEL` | No | `INFO` | Root log level (logs are JSON lines; dev uses a plain formatter) |
| `SENTRY_DSN` | No | `""` | Sentry error tracking — empty disables Sentry entirely |
| `SENTRY_ENVIRONMENT` | No | `production` | Environment tag on Sentry events |
| `SENTRY_TRACES_SAMPLE_RATE` | No | `0` | Sentry performance tracing sample rate (0 = off) |
| `ALLOWED_HOSTS` | Prod only | — | Comma-separated list of allowed hostnames |
| `CORS_ALLOWED_ORIGINS` | Prod only | — | Comma-separated list of allowed CORS origins |
| `PORT` | No | `8000` | Port Gunicorn binds. Managed hosts assign this themselves |
| `WEB_CONCURRENCY` | No | `min(2×CPU+1, 9)` | Gunicorn worker count. A worker needs ~125 MB once a chat loads the AI stack, so cap it on small instances (512 MB fits 2) |

### Frontend (`frontend/.env.example` → `frontend/.env.local`)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | No | `http://localhost:8000` | Base URL of the Django backend. Exposed to the browser bundle — never put secrets here. |

---

## Knowledge Base

The RAG system uses documents stored in the `documents` table. Use the management command to populate it:

```bash
# Load bundled sample documents (RUC, residency, banking, ANDE)
python manage.py ingest_documents --sample

# Load from your own JSON file
python manage.py ingest_documents --file /path/to/docs.json

# Re-embed existing documents after content updates
python manage.py ingest_documents --sample --update
```

**JSON format for `--file`:**
```json
[
  {
    "title": "Como obter o RUC",
    "content": "O RUC é o número de identificação fiscal...",
    "document_type": "tax",
    "language": "pt",
    "source_url": "https://www.set.gov.py/"
  }
]
```

Valid `document_type` values: `immigration`, `tax`, `utilities`, `banking`, `general`.

**Measuring retrieval quality:**
```bash
# Run the bundled PT/ES question fixture against the embedded KB and print
# hit@1, hit@5, and the cosine-distance distribution (overall and per language)
python manage.py eval_retrieval

# Run a custom fixture instead
python manage.py eval_retrieval --file /path/to/fixture.json
```
See the command's docstring for the fixture JSON format. Use this before and
after changing `TOP_K`/`RELEVANCE_THRESHOLD` in `ai/rag.py`, or after growing
the knowledge base, to justify the change with numbers instead of guessing
(see ROADMAP.md §3.3).

---

## Settings

The settings are split into three files under `cheguia/settings/`:

| File | Used when | Key behaviour |
|------|-----------|---------------|
| `base.py` | Always (imported by dev and prod) | All secrets required from env; JWT auth; IsAuthenticated by default |
| `dev.py` | `manage.py runserver` (default) | `DEBUG=True`; `AllowAny` permissions; localhost CORS |
| `prod.py` | `wsgi.py` / `asgi.py` (default) | `DEBUG=False`; HTTPS/HSTS headers; `ALLOWED_HOSTS` and `CORS_ALLOWED_ORIGINS` from env |

To use production settings locally:
```bash
DJANGO_SETTINGS_MODULE=cheguia.settings.prod python manage.py runserver
```

---

## Development Roadmap

| Step | Status | Description |
|------|--------|-------------|
| 1 | Done | Settings split, secrets externalised, CORS fixed |
| 2 | Done | JWT authentication, DRF serializers, session management |
| 3 | Done | OpenAI integration with per-error HTTP handling |
| 4 | Done | pgvector RAG pipeline, HNSW index, document ingestion |
| 5 | Done | Docker, docker-compose, Gunicorn |
| 6 | Done | Rate limiting, structured logging, Sentry (opt-in via `SENTRY_DSN`) |
| 7 | Done | Next.js frontend (`frontend/`) — auth, chat sessions, message thread |
| 8 | Done | Deployed to Render — API on Docker + Postgres 16 with pgvector, frontend as a static site ([Deployment](#deployment)) |
| 9 | Planned | User subscriptions and premium features |

Steps 1–7 cover the build-out that got the system working end to end. For what
comes next — deployment, growing the knowledge base, measuring retrieval
quality, and the open product decisions behind step 8 — see
**[ROADMAP.md](ROADMAP.md)**.
