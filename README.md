<div align="center">

<img src="apps/web/public/icon.svg" width="88" alt="Hearth logo" />

# Hearth

### Forum threads + real-time chat, in one community platform

Posts, nested comments, tags and votes **·** public channels, DMs, presence and typing indicators **·** full-text search **·** live notifications **·** moderation with toxicity auto-flagging **·** background jobs and webhooks.

![Next.js](https://img.shields.io/badge/Next.js_15-000?logo=nextdotjs&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS_10-E0234E?logo=nestjs&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma_6-2D3748?logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO_4-010101?logo=socketdotio&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?logo=redis&logoColor=white)
![Meilisearch](https://img.shields.io/badge/Meilisearch-FF5CAA?logo=meilisearch&logoColor=white)
![BullMQ](https://img.shields.io/badge/BullMQ-E74C3C)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b)

<img src="docs/screenshots/chat.png" alt="Hearth live chat: channels, messages, presence and typing indicator" width="100%" />

</div>

---

## Contents

- [Why Hearth](#why-hearth)
- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
  - [Option A: no Docker (embedded Postgres)](#option-a-no-docker-embedded-postgres)
  - [Option B: full stack with Docker Compose](#option-b-full-stack-with-docker-compose)
  - [Demo accounts](#demo-accounts)
- [Configuration](#configuration)
- [Project structure](#project-structure)
- [Data model](#data-model)
- [REST API reference](#rest-api-reference)
- [Realtime protocol (Socket.IO)](#realtime-protocol-socketio)
- [How the key flows work](#how-the-key-flows-work)
- [Moderation & safety](#moderation--safety)
- [Background jobs, digests & webhooks](#background-jobs-digests--webhooks)
- [Search](#search)
- [File uploads](#file-uploads)
- [PWA](#pwa)
- [Security](#security)
- [Testing](#testing)
- [Scaling & production notes](#scaling--production-notes)
- [Graceful degradation](#graceful-degradation)
- [Regenerating screenshots & social cards](#regenerating-screenshots--social-cards)
- [Roadmap](#roadmap)
- [License](#license)

---

## Why Hearth

Product communities, university cohorts, hackathons and gaming guilds usually end up with **two tools**: a forum for deep, searchable discussion and a chat app for the moment. Answers get lost in chat scrollback and forums feel dead between posts.

Hearth combines both: persistent threads for asynchronous discussion and ephemeral real-time chat for live conversation, with one identity, one search index, one notification inbox and one moderation queue.

It is built the way production platforms are built. The **REST API**, **realtime gateway**, **background jobs** and **search** are separate pieces that scale horizontally on their own.

## Features

| Area | What you get |
|---|---|
| **Auth & roles** | JWT auth (register/login/refresh/rotation), bcrypt password hashing, roles `ADMIN` > `MOD` > `MEMBER`, bans that take effect immediately (even on open sockets) |
| **Forum** | Categories, tags (auto-created, max 5/post), markdown posts with GFM tables and code, **threaded comments** (6 levels), up/down votes with toggle semantics, **Hot / New / Top** ranking, pagination, bookmarks, edit/delete, soft-deleted comments keep thread context |
| **Chat** | Public **channels** and 1:1 **DMs**, cursor-paginated history, **optimistic sends** reconciled with server acks, unread counts, image and file attachments, consecutive-message grouping, day dividers |
| **Presence & typing** | Live online/offline dots everywhere (sidebar, threads, chat), "X and Y are typing…" with auto-expiry, per-socket rate limiting |
| **Mentions & notifications** | `@username` in posts, comments and chat; reply notifications; DM notifications (skipped when the recipient is already in the room); live toast + badge over WebSockets; mark read / mark all read |
| **Search** | Meilisearch (typo-tolerant, highlighted, filterable by category and tag) with an automatic **Postgres fallback**; search-as-you-type UI with XSS-safe highlighting |
| **Moderation** | Report posts and comments, mod queue sorted by toxicity, approve (hide + remove from index + notify author) or dismiss, ban and unban, **toxicity auto-flagging** on every post and comment, triage job that auto-hides the worst content |
| **Jobs** | BullMQ repeatable jobs: **daily digest** (09:00) and **triage** (every 10 minutes); in-process fallback when Redis is absent; admin "run now" buttons |
| **Integrations** | Webhook registry (admin) with **HMAC-SHA256 signed** deliveries for `post.created`, `comment.created`, `message.created` and `flag.created` |
| **Files** | Uploads to local disk or **S3 / MinIO** with short-lived **signed URLs**; MIME allow-list; 8 MB cap |
| **PWA** | Web manifest, installable, service worker caching the app shell and the last feed page |
| **Ops & QA** | Docker Compose for the whole stack, a no-Docker dev mode, health endpoints, 18 unit tests, 15 Supertest e2e tests, a Playwright two-browser e2e test, GitHub Actions CI |

## Screenshots

> Every image here was captured from the running app by [`infra/screenshots/capture.mjs`](infra/screenshots/capture.mjs). Bot sockets simulate presence and typing, so the realtime state you see is live, not mocked up.

| Home feed (hot ranking) | Thread with nested replies |
|---|---|
| ![Feed](docs/screenshots/feed.png) | ![Thread](docs/screenshots/thread.png) |
| **Live chat: presence + typing** | **Direct messages** |
| ![Chat](docs/screenshots/chat.png) | ![DM](docs/screenshots/chat-dm.png) |
| **Search with highlights** | **Moderation queue + toxicity meter** |
| ![Search](docs/screenshots/search.png) | ![Moderation](docs/screenshots/moderation.png) |
| **Notifications inbox** | **Markdown composer (preview)** |
| ![Notifications](docs/screenshots/notifications.png) | ![New thread](docs/screenshots/new-thread.png) |
| **Profile** | **Live mention toast** |
| ![Profile](docs/screenshots/profile.png) | ![Toast](docs/screenshots/feed-live-toast.png) |

<p align="center">
  <img src="docs/screenshots/mobile-feed.png" width="24%" alt="Mobile feed" />
  <img src="docs/screenshots/mobile-thread.png" width="24%" alt="Mobile thread" />
  <img src="docs/screenshots/mobile-chat.png" width="24%" alt="Mobile chat" />
</p>

Ready-to-post social cards (Instagram 1080×1350 carousel, LinkedIn 1200×627 and 1080×1080) are in [`docs/social/`](docs/social).

## Architecture

```mermaid
flowchart LR
    subgraph Client["Browser / PWA"]
        UI["Next.js 15 App Router<br/>Tailwind UI"]
        SW["Service worker"]
    end

    subgraph Edge["apps/web (Next.js)"]
        RW["/api/* and /uploads/* rewrites"]
    end

    subgraph Core["apps/api (NestJS)"]
        REST["REST controllers<br/>auth · posts · comments · votes<br/>rooms · search · moderation<br/>notify · webhooks · files"]
        JOBS["JobsService<br/>(BullMQ workers)"]
    end

    subgraph RT["apps/ws (Socket.IO gateway)"]
        NS["Namespaces<br/>/chat · /typing · /presence"]
        INT["POST /internal/emit"]
    end

    PG[("PostgreSQL<br/>via Prisma")]
    RD[("Redis<br/>pub/sub · presence · queues")]
    MS[("Meilisearch")]
    S3[("S3 / MinIO")]
    HOOK["3rd-party webhooks"]

    UI -- "HTTPS (JWT)" --> RW --> REST
    UI <-- "WebSocket (JWT)" --> NS
    REST --> PG
    NS --> PG
    REST -- "index / query" --> MS
    REST -- "push notify / kick" --> INT
    NS <-- "adapter + presence" --> RD
    JOBS <-- "repeatable jobs" --> RD
    REST -- "files" --> S3
    REST -- "signed POST" --> HOOK
    NS -- "signed POST" --> HOOK
```

**Why three services?**

- **`api`**: stateless REST + validation + business rules. Scale it behind any load balancer.
- **`ws`**: long-lived connections only. With the Redis adapter, a message emitted on pod A reaches sockets on pods B and C. Presence is a Redis hash shared by all gateway pods.
- **jobs**: BullMQ workers run inside the API process. Repeatable jobs are de-duplicated by Redis, so N API replicas still produce one digest. Split them into their own deployment when load grows.

The API pushes to sockets through the gateway's internal HTTP endpoint (protected by `INTERNAL_SECRET`), and the gateway fans out through the Redis adapter. That keeps `api` free of socket state.

## Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Web | **Next.js 15** (App Router), **React 19**, **Tailwind CSS 3** | Client components, `next/font` (Bricolage Grotesque + Geist), `react-markdown` + GFM (no raw HTML), `lucide-react` icons |
| API | **NestJS 10**, **class-validator** DTOs, **@nestjs/jwt**, **helmet**, **express-rate-limit** | Global validation pipe, a single error shape, guards for JWT, optional JWT and minimum role |
| ORM / DB | **Prisma 6** + **PostgreSQL 16/17** | One schema shared by `api` and `ws` |
| Realtime | **Socket.IO 4** + **@socket.io/redis-adapter** | One connection multiplexes 3 namespaces |
| Search | **Meilisearch** (`meilisearch` JS SDK) | Postgres `ILIKE` fallback |
| Jobs | **BullMQ** + **ioredis** | In-process fallback timers |
| Storage | **AWS SDK v3** (S3 / MinIO) | Local disk by default |
| Tests | **Jest**, **Supertest**, **Playwright** | |
| Ops | **Docker Compose**, **GitHub Actions**, `embedded-postgres` for zero-install dev | |

## Quick start

**Prerequisites:** Node.js **20+** (developed on Node 24 / npm 12). Docker is optional.

```bash
git clone https://github.com/SNischayPrasad/hearth-community-platform.git
cd hearth-community-platform
npm install
```

> **npm 11+/12 note:** npm now blocks dependency install scripts by default. The root `package.json` already allow-lists the few that are needed (`prisma`, `@prisma/client`, `@prisma/engines`, `esbuild`, `@embedded-postgres/*`). If Prisma complains that its client isn't generated, run `npm run db:generate`.

### Option A: no Docker (embedded Postgres)

The fastest path. A real PostgreSQL server runs from an npm package. No system install is needed.

```bash
# 1. env files (defaults work out of the box)
cp apps/api/.env.example apps/api/.env
cp apps/ws/.env.example  apps/ws/.env
cp apps/web/.env.example apps/web/.env.local

# 2. start Postgres on :55432 (keep this terminal open; data lives in ./.data/pg)
npm run infra:dev

# 3. in a second terminal: create tables + demo data
npm run db:migrate          # prisma migrate dev
npm run db:seed

# 4. start api (:3001), ws (:4001) and web (:3000) together
npm run dev
```

Open **http://localhost:3000** and sign in with a [demo account](#demo-accounts).

Redis and Meilisearch are **optional** in this mode. Without them the gateway uses an in-memory adapter, jobs run on in-process timers and search uses Postgres. Set `REDIS_URL` / `MEILI_HOST` to switch them on.

<details>
<summary><b>Ports already taken?</b></summary>

Every port is configurable: `PORT` (api), `WS_PORT` (ws), `next dev -p` (web), `PGPORT` (embedded Postgres). Keep `CORS_ORIGINS`, `WS_INTERNAL_URL`, `API_URL` and `NEXT_PUBLIC_WS` consistent with what you pick.
</details>

### Option B: full stack with Docker Compose

Postgres 16, Redis 7, Meilisearch, MinIO (S3), api, ws and web, all wired together:

```bash
docker compose -f infra/docker-compose.yml up --build
```

| Service | URL |
|---|---|
| Web | http://localhost:3000 |
| API | http://localhost:3001 (try `/health`) |
| Gateway | http://localhost:4001/health |
| Meilisearch | http://localhost:7700 |
| MinIO console | http://localhost:9001 (`minioadmin` / `minioadmin`) |

The API container runs `prisma migrate deploy` on boot and seeds demo data (set `SEED=false` to skip). After the first boot, rebuild the search index from the Moderation page or with `POST /search/reindex`.

### Demo accounts

All seeded accounts use the password **`password123`**. These are local demo credentials, so change or remove them before any real deployment.

| Email | Role | Good for trying |
|---|---|---|
| `ava@hearth.dev` | ADMIN | everything: webhooks, jobs, moderation |
| `marcus@hearth.dev` | MOD | the moderation queue, bans |
| `priya@hearth.dev` | MEMBER | DMs with Ava, posting |
| `leo@hearth.dev`, `sofia@…`, `kenji@…`, `noah@…`, `zara@…` | MEMBER | a second browser to see presence and typing |
| `quickcash99@hearth.dev` | MEMBER | the seeded spammer (auto-flagged) |

**Tip:** open two browser profiles (for example Ava and Priya) side by side on `/chat` to watch messages, typing indicators, presence dots and notification toasts arrive in real time.

## Configuration

### `apps/api/.env`

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3001` | API port |
| `DATABASE_URL` | — | Postgres connection string |
| `JWT_SECRET` | `change-me` | **Must match the gateway's.** Use 32+ random bytes in production |
| `JWT_EXPIRES_IN` | `7d` | Token lifetime; the web app rotates tokens on load via `/auth/refresh` |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated whitelist |
| `WS_INTERNAL_URL` | `http://localhost:4001` | Where the API pushes realtime events |
| `INTERNAL_SECRET` | `change-me-internal` | Shared secret for `POST /internal/emit` |
| `REDIS_URL` | *(unset)* | Enables BullMQ (otherwise in-process timers) |
| `MEILI_HOST` / `MEILI_KEY` | *(unset)* | Enables Meilisearch (otherwise Postgres search) |
| `STORAGE_DRIVER` | `local` | `local` or `s3` |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | — | For `s3` (set `S3_ENDPOINT` for MinIO / R2) |
| `TOXICITY_THRESHOLD` | `0.6` | Auto-flag at or above this score (0–1) |
| `DIGEST_CRON` | `0 9 * * *` | Digest schedule (BullMQ mode) |
| `RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_MAX` | `120` / `20` | Requests per minute per IP / auth attempts per 15 minutes |

### `apps/ws/.env`

| Variable | Default | Description |
|---|---|---|
| `WS_PORT` | `4001` | Gateway port |
| `DATABASE_URL` | — | Same database as the API |
| `JWT_SECRET` | — | Same secret as the API |
| `INTERNAL_SECRET` | — | Same secret as the API |
| `CORS_ORIGINS` | `http://localhost:3000` | Allowed browser origins |
| `REDIS_URL` | *(unset)* | Enables the Redis adapter and shared presence |

### `apps/web/.env.local`

| Variable | Default | Description |
|---|---|---|
| `API_URL` | `http://localhost:3001` | Server-side target for the `/api/*` and `/uploads/*` rewrites |
| `NEXT_PUBLIC_WS` | `http://localhost:4001` | Socket.IO gateway URL used by the browser |

## Project structure

```
.
├── apps/
│   ├── api/                      NestJS REST API
│   │   ├── prisma/
│   │   │   ├── schema.prisma     ← single source of truth (also used by ws)
│   │   │   ├── migrations/
│   │   │   └── seed.ts           demo community
│   │   ├── src/
│   │   │   ├── main.ts           helmet, CORS, body limits, rate limits, validation
│   │   │   ├── common/           guards (JWT / optional / role), error filter, text utils, toxicity stub
│   │   │   ├── auth/             register · login · refresh · me
│   │   │   ├── users/            directory · profile · bookmarks · update me
│   │   │   ├── categories/       categories + tags
│   │   │   ├── posts/            posts CRUD · hot/new/top · votes · bookmarks
│   │   │   ├── comments/         threaded comments · votes · soft delete
│   │   │   ├── chat/             rooms · DMs · history · read receipts
│   │   │   ├── search/           Meilisearch + Postgres fallback
│   │   │   ├── notify/           notifications · realtime client · webhooks
│   │   │   ├── moderation/       flags · queue · resolve · ban · score
│   │   │   ├── files/            uploads · local/S3 storage · signed URLs
│   │   │   ├── jobs/             BullMQ digest + triage
│   │   │   └── health/
│   │   └── test/                 Supertest e2e
│   ├── ws/                       Socket.IO gateway
│   │   └── src/                  server.ts · presence.ts · rate-limit.ts
│   └── web/                      Next.js frontend
│       ├── app/                  / · post/[id] · new · chat · search · notifications
│       │                         bookmarks · mod · u/[username] · login · register
│       ├── components/           Shell · PostCard · VoteButtons · CommentThread · Composer · Markdown · ui
│       ├── lib/                  api client · auth context · realtime context · types
│       ├── public/               manifest · service worker · icon
│       └── e2e/                  Playwright
├── infra/
│   ├── docker-compose.yml        full stack
│   ├── dev-services.mjs          embedded Postgres for Docker-less dev
│   └── screenshots/capture.mjs   screenshot + social card generator
├── docs/                         screenshots/ · social/
└── .github/workflows/ci.yml
```

## Data model

```mermaid
erDiagram
    User ||--o{ Post : writes
    User ||--o{ Comment : writes
    User ||--o{ Vote : casts
    User ||--o{ Bookmark : saves
    User ||--o{ Message : sends
    User ||--o{ RoomMember : joins
    User ||--o{ Notification : receives
    User ||--o{ Flag : reports
    Category ||--o{ Post : groups
    Post }o--o{ Tag : "tagged (PostTags)"
    Post ||--o{ Comment : has
    Comment ||--o{ Comment : "replies (Thread)"
    Post ||--o{ Vote : ""
    Comment ||--o{ Vote : ""
    Post ||--o{ Flag : ""
    Comment ||--o{ Flag : ""
    Room ||--o{ RoomMember : ""
    Room ||--o{ Message : ""

    User {
        string id PK
        string email UK
        string username UK
        Role role
        datetime bannedAt
    }
    Post {
        string id PK
        string title
        string contentMd
        int score
        int commentCount
        bool hidden
    }
    Comment {
        string id PK
        string parentId FK
        int score
        bool hidden
    }
    Vote {
        string userId FK
        string postId FK
        string commentId FK
        VoteType type
    }
    Room {
        string id PK
        RoomType kind
        string slug UK
        string dmKey UK
    }
    Message {
        string id PK
        MsgType type
        string text
        string fileUrl
    }
    Flag {
        string id PK
        FlagStatus status
        float toxicity
        string reporterId FK
    }
    Notification {
        string id PK
        string kind
        json payload
        bool seen
    }
```

Design notes:

- **Denormalised counters.** `Post.score`, `Comment.score` and `Post.commentCount` are updated in the same transaction as the vote or comment, so feeds never need `COUNT(*)`.
- **Vote uniqueness.** `@@unique([userId, postId])` and `@@unique([userId, commentId])` mean one vote per user per target, enforced by the database.
- **DM identity.** `Room.dmKey = sort(userA, userB).join(':')` is unique, so "open DM" is an idempotent `upsert`.
- **Auto-flags.** `Flag.reporterId = null` means the toxicity filter raised it. `toxicity` stores the score so the queue can sort by severity.
- **Indexes.** These cover the hot paths: feed (`categoryId, createdAt`), chat history (`roomId, createdAt`), unread notifications (`userId, seen, createdAt`) and the mod queue (`status, createdAt`).

## REST API reference

Base URL: `http://localhost:3001` (or `/api` through the Next.js proxy). Auth: `Authorization: Bearer <jwt>`.
Errors always use the shape `{ "statusCode": 400, "message": "…" | ["…"], "error": "BAD_REQUEST" }`.

Legend: 🌐 public · 🔑 signed in · 🛡️ MOD+ · 👑 ADMIN

<details open>
<summary><b>Auth & users</b></summary>

| Method | Path | | Body / query | Notes |
|---|---|---|---|---|
| POST | `/auth/register` | 🌐 | `{ email, username, password, name? }` | Returns `{ token, user }`; joins all channels |
| POST | `/auth/login` | 🌐 | `{ email \| username, password }` | Rate-limited (20 attempts / 15 min / IP) |
| POST | `/auth/refresh` | 🔑 | — | Token rotation |
| GET | `/auth/me` | 🔑 | — | |
| GET | `/users?q=` | 🌐 | `q` | Directory and mention autocomplete |
| GET | `/users/:username` | 🌐 | — | Profile, karma, counts, recent posts |
| PATCH | `/users/me` | 🔑 | `{ name?, bio?, avatarUrl?, digestOptIn? }` | |
| GET | `/users/me/bookmarks` | 🔑 | — | |
</details>

<details open>
<summary><b>Forum</b></summary>

| Method | Path | | Body / query | Notes |
|---|---|---|---|---|
| GET | `/categories` | 🌐 | — | With visible post counts |
| POST | `/categories` | 👑 | `{ name, desc?, color? }` | |
| GET | `/tags` | 🌐 | — | Sorted by popularity |
| GET | `/posts` | 🌐 | `page, take, sort=hot\|new\|top, tag, category` | Adds `myVote` and `bookmarked` when signed in |
| GET | `/posts/:id` | 🌐 | — | Post + flat comment list (the client builds the tree) |
| POST | `/posts` | 🔑 | `{ title, contentMd, categoryId \| slug, tags?[] }` | Mentions, auto-flag, indexing, webhook |
| PATCH | `/posts/:id` | 🔑 | `{ title?, contentMd?, tags? }` | Author or MOD+ |
| DELETE | `/posts/:id` | 🔑 | — | Author or MOD+ |
| POST | `/posts/:id/vote` | 🔑 | `{ type: "UP" \| "DOWN" }` | Toggle / switch; returns `{ score, myVote }` |
| POST | `/posts/:id/bookmark` | 🔑 | — | Toggle |
| POST | `/comments` | 🔑 | `{ postId, contentMd, parentId? }` | Max depth 6; reply + mention notifications |
| POST | `/comments/:id/vote` | 🔑 | `{ type }` | |
| DELETE | `/comments/:id` | 🔑 | — | Soft delete (keeps replies) |
</details>

<details open>
<summary><b>Chat, search, notifications</b></summary>

| Method | Path | | Body / query | Notes |
|---|---|---|---|---|
| GET | `/rooms` | 🔑 | — | `{ channels[], dms[] }` with unread counts |
| POST | `/rooms` | 🛡️ | `{ name, topic? }` | New channel, everyone auto-joined |
| POST | `/rooms/dm` | 🔑 | `{ userId }` | Find-or-create |
| POST | `/rooms/:id/join` | 🔑 | — | Channels only |
| POST | `/rooms/:id/read` | 🔑 | — | Updates `lastReadAt` |
| GET | `/rooms/:id/messages?before=` | 🔑 | cursor | 50 per page, oldest → newest |
| GET | `/search?q=` | 🌐 | `q` | Posts + comments, `engine`, `tookMs` |
| GET | `/search/posts?q=&category=&tag=` | 🌐 | | |
| GET | `/search/comments?q=` | 🌐 | | |
| POST | `/search/reindex` | 👑 | — | Rebuild Meilisearch from Postgres |
| GET | `/notify?cursor=` | 🔑 | | Paginated |
| GET | `/notify/unread-count` | 🔑 | | |
| POST | `/notify/seen` | 🔑 | `{ ids?[] }` | Omit `ids` to mark everything read |
</details>

<details open>
<summary><b>Moderation, files, jobs, webhooks, health</b></summary>

| Method | Path | | Body / query | Notes |
|---|---|---|---|---|
| POST | `/moderation/flag` | 🔑 | `{ postId \| commentId, reason }` | Duplicate reports collapse |
| GET | `/moderation/queue?status=` | 🛡️ | `PENDING \| APPROVED \| REJECTED` | Sorted by toxicity |
| GET | `/moderation/stats` | 🛡️ | | |
| POST | `/moderation/resolve/:id` | 🛡️ | `{ status: "APPROVED" \| "REJECTED" }` | Resolves every pending flag on the target |
| POST | `/moderation/ban/:userId` | 🛡️ | `{ reason }` | Only users below your role; disconnects their sockets |
| POST | `/moderation/unban/:userId` | 🛡️ | | |
| POST | `/moderation/score` | 🛡️ | `{ text }` | Dry-run the toxicity scorer |
| POST | `/files` | 🔑 | multipart `file` | ≤ 8 MB; png/jpg/gif/webp/avif/pdf/txt/zip |
| GET | `/files/:id/raw` | 🌐 | | 302 to a signed URL |
| GET | `/files/:id/signed` | 🌐 | | `{ url, expiresIn }` |
| GET | `/jobs` | 👑 | | Runner mode + last runs |
| POST | `/jobs/digest/run` · `/jobs/triage/run` | 👑 | | Run now |
| GET / POST | `/webhooks` | 👑 | `{ url, events[] }` | Returns the signing `secret` |
| PATCH / DELETE | `/webhooks/:id` | 👑 | `{ active }` | |
| GET | `/health` | 🌐 | | DB status, active backends, counts |
</details>

Example:

```bash
TOKEN=$(curl -s localhost:3001/auth/login -H 'content-type: application/json' \
  -d '{"email":"ava@hearth.dev","password":"password123"}' | jq -r .token)

curl -s localhost:3001/posts -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"title":"Hello Hearth","contentMd":"First post, hi @priya!","categoryId":"off-topic","tags":["intro"]}'
```

## Realtime protocol (Socket.IO)

One `Manager` (one WebSocket) multiplexes three namespaces. Every namespace authenticates with the same JWT:

```ts
import { Manager } from 'socket.io-client';
const m = new Manager('http://localhost:4001', { transports: ['websocket'] });
const chat     = m.socket('/chat',     { auth: { token } });
const typing   = m.socket('/typing',   { auth: { token } });
const presence = m.socket('/presence', { auth: { token } });
```

| Namespace | Client → server | Server → client |
|---|---|---|
| **`/chat`** | `room:join (roomId, ack)` · `room:leave (roomId)` · `room:read (roomId)` · `message:send ({ roomId, text, type?, fileUrl?, clientId }, ack)` | `message:new (Message & { clientId })` · `session:revoked` |
| **`/typing`** | `typing:join (roomId)` · `typing:leave (roomId)` · `typing ({ roomId, isTyping })` | `typing ({ roomId, user, isTyping })` |
| **`/presence`** | `presence:join (roomId)` *(per-room groups)* | `presence:list (userId[])` on connect · `presence:update ({ userId, online, lastSeen? })` · `notify (Notification)` |

Guarantees and limits:

- **Acks.** `message:send` acks `{ ok: true, id }` or `{ ok: false, error }`. The UI shows the message immediately (optimistic) and reconciles by `clientId`.
- **Authorization.** You must `room:join` before sending. DMs are members-only; joining a channel creates the membership.
- **Rate limit.** A token bucket allows 8 messages per 10 s per socket. Messages are capped at 4,000 characters.
- **Side effects.** These run off the hot path: `@mention` → `mention` notification; DM → `dm` notification for members not currently viewing the room; channel message → `message.created` webhook.
- **Internal endpoint.** `POST /internal/emit` with header `x-internal-secret` and body `{type:'notify', userId, notification}`, `{type:'broadcast', event, data}` or `{type:'kick', userId, reason}`.

## How the key flows work

**Sending a chat message**

```mermaid
sequenceDiagram
    participant A as Ava (browser)
    participant G as ws gateway
    participant DB as Postgres
    participant R as Redis adapter
    participant P as Priya (browser)
    A->>A: render optimistic message (clientId, pending)
    A->>G: /chat message:send {roomId, text, clientId}
    G->>G: membership check · rate limit · length
    G->>DB: INSERT Message
    G->>R: emit message:new to room
    R-->>G: fan-out to every gateway pod
    G-->>A: message:new (clientId) → pending → sent
    G-->>P: message:new
    G-->>A: ack {ok, id}
    G->>DB: mentions / DM → Notification
    G-->>P: /presence notify (toast + badge)
```

**Commenting on a thread**

1. `POST /comments` validates the DTO, checks the parent belongs to the same post, and enforces max depth.
2. In one transaction it inserts the comment and increments `post.commentCount`.
3. It sends a `reply` notification to the parent's author (or the post author), plus `mention` notifications for each `@username`. Each notification is persisted, then pushed via `ws /internal/emit` to `notify:<userId>`.
4. The toxicity scorer runs and may auto-flag the comment.
5. The comment is indexed in Meilisearch and the `comment.created` webhook fires.

**Hot ranking**: `sign(score) · log10(max(|score|, 1)) + (createdAt − epoch) / 45000`. A post needs roughly 10× the votes to stay level with a post 12.5 hours newer. See [`common/text.ts`](apps/api/src/common/text.ts).

## Moderation & safety

```mermaid
flowchart LR
    NEW["New post / comment"] --> TOX{"toxicity ≥ threshold?"}
    TOX -- yes --> AF["Auto-flag<br/>(reporter = null, score stored)"]
    USER["Member clicks Report"] --> UF["Flag (PENDING)"]
    AF --> Q["Mod queue<br/>sorted by toxicity"]
    UF --> Q
    TRI["Triage job (10 min)"] -- "≥3 reports or score ≥ 0.9" --> HIDE["Auto-hide + ping mods"]
    Q --> D{"Moderator"}
    D -- Approve --> H["Hide · de-index · notify author"]
    D -- Dismiss --> K["Keep / restore"]
    D -- Ban --> B["bannedAt set · sockets kicked · API 403"]
```

- **Toxicity stub** ([`common/toxicity.ts`](apps/api/src/common/toxicity.ts)): a deterministic, dependency-free scorer (weighted lexicon, spam patterns, link floods, shouting) that returns `{ score: 0..1, reasons[] }`. To use a real model (Perspective API, Detoxify, a moderation endpoint), replace that one function. Callers don't change.
- **Hidden content.** Hidden posts return 404 to everyone except the author and moderators. Hidden comments keep their place in the thread as `[removed]`, so replies still make sense.
- **Bans.** The JWT guard re-reads `bannedAt` and `role` from the database on every request, and the gateway disconnects live sockets. A ban takes effect within milliseconds, not when the token expires.
- **Role ceilings.** Moderators can ban members but not other moderators or admins.

## Background jobs, digests & webhooks

| Job | Schedule | What it does |
|---|---|---|
| `digest` | `DIGEST_CRON` (09:00 daily) | Top 5 threads from the last 24 h → a `digest` notification for each opted-in, non-banned user. Email is a logged stub: plug SES, Resend or SMTP into `JobsService.digest()` |
| `triage` | every 10 min | Groups pending flags by target and auto-hides anything with ≥ 3 reports or toxicity ≥ 0.9, then notifies moderators |

With `REDIS_URL` set these are **BullMQ repeatable jobs**: retried, de-duplicated across replicas, and visible in any BullMQ dashboard. Without Redis they run on in-process timers. Admins can trigger either one from **Moderation → Background jobs**.

**Webhook delivery format**

```http
POST https://your-endpoint.example/hook
content-type: application/json
x-hearth-event: post.created
x-hearth-signature: sha256=5d41402abc4b2a76b9719d911017c592...

{ "event": "post.created", "data": { "id": "…", "title": "…", "author": "ava", "category": "help-support", "tags": ["redis"] }, "deliveredAt": "2026-12-01T09:00:00.000Z" }
```

Verify the signature with `HMAC_SHA256(secret, rawBody)`, the same scheme as GitHub webhooks. Deliveries are fire-and-forget with a 5 s timeout and never block the originating request.

## Search

- **Meilisearch mode**: `posts` and `comments` indexes, searchable on title, tags, content and author; filterable on category, tag and hidden; sortable on `createdAt` and `score`. Documents are upserted on create and edit and removed when content is hidden or deleted.
- **Postgres mode**: case-insensitive `ILIKE` over title, content and tag names, ranked by score, with server-side snippets.
- **Safe highlighting.** Both engines wrap matches in `\u0001…\u0002` control characters instead of HTML, and the UI splits on them into `<mark>` elements. User content never reaches `dangerouslySetInnerHTML`.
- The UI shows which engine answered and how long it took.

## File uploads

`POST /files` (multipart, field `file`). The API validates the MIME type against an allow-list (SVG is excluded because it can carry script), caps size at 8 MB, and stores the file under a random key:

- **local**: `apps/api/uploads/<yyyy-mm>/<random>.<ext>`, served at `/uploads/*` (proxied by Next.js).
- **s3**: `PutObject` to the bucket. The returned URL `/api/files/:id/raw` 302-redirects to a **pre-signed GET URL valid for 1 hour**, so the bucket can stay private.

The composer supports click-to-upload and **paste-to-upload**. Chat supports image and file attachments.

## PWA

- `public/manifest.webmanifest` sets standalone display, theme colours, the icon and shortcuts (Chat, New thread).
- `public/sw.js` (registered in production builds) caches the app shell and static assets cache-first, and the feed and categories network-first with fallback to the last cached copy. Authenticated API calls are never cached.

## Security

| Control | Where |
|---|---|
| Passwords hashed with **bcrypt** (cost 10); login always runs a compare to blunt user enumeration | `auth.module.ts` |
| **JWT** with expiry and rotation (`/auth/refresh`); role and ban status re-checked against the DB per request | `auth.guard.ts` |
| **Helmet** security headers; `X-Frame-Options: DENY`, `nosniff` and a referrer policy on the web app | `main.ts`, `next.config.mjs` |
| **CORS whitelist** (`CORS_ORIGINS`) on both API and gateway | |
| **Input validation**: class-validator DTOs with `whitelist: true` strip unknown fields | every controller |
| **Content-length limits**: JSON 256 KB, forms 64 KB, uploads 8 MB, chat messages 4,000 chars, Socket.IO frames 1 MB | |
| **Rate limiting**: 120 requests/min/IP globally, 20 auth attempts/15 min/IP, 8 chat messages/10 s/socket | `rate-limit.ts`, `ws/rate-limit.ts` |
| **XSS-safe rendering**: `react-markdown` without raw HTML, `rel="noopener noreferrer nofollow"` on external links, marker-based search highlighting | `Markdown.tsx`, `ui.tsx` |
| **CSRF**: the API authenticates with `Authorization` headers, not cookies, so browsers cannot attach credentials cross-site | |
| **Internal endpoint** guarded by a shared secret; webhooks are HMAC-signed | `ws/server.ts`, `webhooks.service.ts` |

Before going to production, set strong `JWT_SECRET` and `INTERNAL_SECRET` values, put everything behind TLS, restrict `CORS_ORIGINS`, and delete the demo accounts.

## Testing

```bash
npm test                          # API unit tests (Jest): slugify, mentions, excerpt, hot ranking, toxicity, webhook signing
npm run test:e2e -w apps/api      # API e2e (Supertest) against DATABASE_URL: run db:seed first
npm run test:e2e                  # Playwright: two browsers, create post → comment → vote → live DM
npm run lint:types                # tsc --noEmit across api, ws and web
```

Current results:

| Suite | Result |
|---|---|
| Unit (Jest) | **18 / 18 passing** |
| API e2e (Supertest): register → post → threaded comments → vote toggle → auto-flag → RBAC → flag/approve → search → DM → notifications → ban | **15 / 15 passing** |
| Type-check (`tsc --noEmit`, all 3 apps) | **clean** |

The Playwright spec expects the dev servers to be running and uses your installed Chrome (`PW_CHANNEL=chrome`). Otherwise run `npx playwright install chromium` and set `PW_CHANNEL=` (empty).

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs migrate, seed, type-check, unit tests, e2e tests and builds against a Postgres service container on every push and pull request.

## Scaling & production notes

- **Gateway pods.** Set `REDIS_URL` and run N replicas. Use `transports: ['websocket']` (the web client already does) or enable sticky sessions at your load balancer if you allow long-polling.
- **Presence.** The Redis hash counter is exact while pods are healthy. If a pod crashes, its sockets' counts can go stale. For large deployments, switch to per-socket keys with a TTL heartbeat, or rebuild presence on gateway boot.
- **Hot feed.** "Hot" ranks the newest 500 posts in memory, which is fine for tens of thousands of posts. Beyond that, persist a `hot` column refreshed by a BullMQ job and `ORDER BY` it.
- **Jobs.** Move `JobsService` workers into their own deployment (`apps/jobs`) when digest volume grows. The code is already isolated in one module.
- **Search.** Run Meilisearch with a master key (`MEILI_KEY`) and snapshots. For very large corpora the service layer is small enough to swap for Elasticsearch or OpenSearch.
- **DB.** Add a read replica for feeds and search fallback. Comment trees load in one query per post (the client builds the tree), so there are no N+1 queries.

## Graceful degradation

| Dependency missing | Behaviour |
|---|---|
| Redis | Gateway uses the in-memory adapter and presence (single node); jobs use in-process timers |
| Meilisearch | Search uses Postgres `ILIKE`; the UI shows `postgres` as the engine |
| S3 / MinIO | Files are stored on local disk |
| Gateway down | REST keeps working; notifications are persisted and shown on the next fetch; the UI shows "Offline" |

`GET /health` reports which backend is active for each of these.

## Regenerating screenshots & social cards

With the stack running and seeded:

```bash
npm run db:seed
WEB=http://localhost:3000 API=http://localhost:3001 WS=http://localhost:4001 node infra/screenshots/capture.mjs
```

This writes 14 screenshots to `docs/screenshots/` (desktop at 2×, mobile at 3×) and 8 cards to `docs/social/`:

| File | Size | Use |
|---|---|---|
| `instagram-1-cover.png` … `instagram-6-mobile.png` | 1080×1350 (4:5) @2x | Instagram carousel |
| `linkedin-banner.png` | 1200×627 @2x | LinkedIn post / link image |
| `linkedin-square.png` | 1080×1080 @2x | LinkedIn feed square |

## Roadmap

- [ ] Emoji reactions on messages and posts
- [ ] Message edit and delete, threads inside chat
- [ ] OAuth sign-in (GitHub / Google) and email verification
- [ ] Real email and push delivery for digests (SES / Web Push)
- [ ] Per-category permissions and private channels
- [ ] Replace the toxicity stub with a model-backed classifier
- [ ] Light theme

## License

[MIT](LICENSE). Use it for your community, cohort, hackathon or guild.
