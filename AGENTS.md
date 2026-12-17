# AGENTS.md - AI Coding Agent Reference

This file provides essential information for AI coding agents working on this project. It contains project-specific details, conventions, and guidelines that complement the README.

---

## Project Overview

**Next.js Admin Dashboard Starter** is a production-ready admin dashboard template built with:

- **Framework**: Next.js 16 (App Router)
- **Language**: TypeScript 7
- **Styling**: Tailwind CSS v4
- **UI Components**: shadcn/ui (base-nova style, Base UI primitives)
- **Authentication**: Better Auth + local SQLite (Admin and Username plugins)
- **Error Tracking**: Sentry
- **Charts**: Recharts
- **Containerization**: Docker (Node.js & Bun Dockerfiles)
- **Package Manager**: Bun (preferred) or npm

The project follows a feature-based folder structure designed for scalability in SaaS applications, internal tools, and admin panels.

---

## Technology Stack Details

### Core Framework & Runtime

- Next.js 16.4 with App Router
- React 19.3
- TypeScript 7 (native compiler) with strict mode enabled

### Styling & UI

- Tailwind CSS v4 (using `@import 'tailwindcss'` syntax)
- PostCSS with `@tailwindcss/postcss` plugin
- shadcn/ui component library (Base UI primitives)
- CSS custom properties for theming (OKLCH color format)

### State Management

- Zustand 5.x for local UI state in the stateful demo features
- Nuqs for URL search params state management
- TanStack Form + Zod for form handling (`createFormHook` + shadcn `Field`-anatomy components)

### Data Fetching & Caching

- TanStack React Query for data fetching, caching, and mutations
- Server-side prefetching with `HydrationBoundary` + `dehydrate`
- Client-side `useQuery` + nuqs `shallow: true` for tables (no RSC round-trips on pagination/filter)
- `useMutation` for writes; the component invalidates in `onSettled`
- Query client in `src/lib/query-client.ts` (mirrors TanStack's official Next.js example)

### Authentication & Authorization

- Better Auth with official Admin and Username plugins; local better-sqlite3 database.
- Read `docs/local-auth.md` and `src/lib/auth/` before changing authentication.
- `requireUser()` protects pages; `apiIdentity()` protects business API handlers.
- `requireAdministrator()` protects employee pages; `getAdministrator()` checks every employee service call.
- Public sign-up and direct Admin HTTP endpoints are disabled. Do not re-enable them or bypass Origin checks.
- Enforce first-login password change server-side; do not authorize from client session data alone.
- Keep database files and environment secrets out of Git. Never log passwords or session tokens.

### AI Model Gateway

- Read `docs/model-management.md` before changing AI calls or model management.
- New API is an unmodified pinned Docker service on loopback port 3011; never access its internal database.
- All model calls must use `src/lib/models/invoke.ts` and its persistent quota reservations.
- Do not expose supplier keys, gateway credentials, encrypted token values, or arbitrary gateway proxy routes to browsers.
- Each business/Agent needs a dedicated restricted token. Keep zero retries, input/output/time/concurrency bounds and server-side role checks.
- `bun run test:e2e` model tests require Docker and Chrome and use isolated disposable data.

### 设备运行与授权边界（管理者确认，2026-12-15）

主开发电脑与品牌部正式运行电脑采用不同的部署规范；业务代码保持共用。通过本地运行配置、环境变量、命令参数及管理者批准的部署说明区分设备用途，不在公共代码中硬编码电脑用户名、绝对路径或根据端口猜测设备角色。环境配置和凭证留在各机本地，不进入 Git。不能把已批准的品牌部常驻运行方案套用到主开发电脑。

**主开发电脑：**

1. Docker Desktop 保持关闭开机/登录自动启动；此规范不授权开发者修改现有系统配置。
2. 未经管理者明确授权，不得执行 `open -a Docker`、`docker desktop start`、AppleScript、直接启动应用二进制或其他启动 Docker Desktop 的命令。项目测试依赖 Docker 不构成启动授权。
3. 模型网关不可用时，先只读检查 Docker 状态，向管理者说明原因并停止依赖该网关的操作，不自动启动 Docker 或进行后台恢复。
4. 常规开发及技术测试优先使用隔离数据库和模拟模型响应；模拟结果不得写入正式业务数据或冒充真实模型结果。
5. 真实模型调用、收费测试及 Docker 启动均需获得相应授权；对其中一项的授权不自动涵盖其他项，单次受限测试授权不延伸为持续调用或无限重试授权。
6. 不擅自创建后台恢复任务、LaunchAgent、cron 或其他定时任务。
7. 不擅自停止管理者正在使用的服务及容器；主开发电脑上的 3000、3118 等在用服务也受保护。

**品牌部正式运行电脑：**

1. 品牌部电脑是正式业务及自动化运行终端；GEO自动化及工作台常驻方案已由管理者确认完成阶段性验收（2026-12-17）。
2. 后续允许按管理者批准的正式部署方案配置 Docker、New API 及工作台常驻运行；这不是立即启用常驻或自动恢复的指令。
3. 正式方案获批后，可在已批准的业务规则、凭证权限和预算范围内执行自动化采集及模型分析。批准范围内的自动化按方案执行，不套用主开发电脑逐次测试的授权流程；超出范围或预算需重新获批。
4. 正式自动化方案尚未验收前，不提前启用每日任务。

本次仅更新开发规范。保持现有 `models:setup` 脚本不变，不调整 DockerHelper、容器重启策略或 macOS 后台任务。交接参见 [DEVELOPMENT-HANDOVER.md](./DEVELOPMENT-HANDOVER.md)，部署衔接参见 [docs/social-data-pipeline.md](./docs/social-data-pipeline.md)。本规范已随 V1.1.0 正式发布；后续变更仍需遵守管理者授权范围。

### Data & APIs

- TanStack Table for data tables
- TanStack React Query for data fetching and mutations
- Recharts for analytics/charts
- API layer per feature (`api/types.ts`, `api/data.ts` on the server, `api/service.ts` in the browser, `api/queries.ts`)
- Route handlers at `src/app/api/` are the browser's API; they call the feature's `data.ts`
- Mock data in `src/constants/mock-api*.ts` (default, used only by `data.ts`)
- API client utility in `src/lib/api-client.ts` (browser `fetch` wrapper for `/api/*`)

### Development Tools

- ESLint 8.x with Next.js core-web-vitals config
- Prettier 3.x with prettier-plugin-tailwindcss
- Husky for git hooks
- lint-staged for pre-commit formatting

---

## Project Structure

```
/src
├── app/                    # Next.js App Router
│   ├── auth/              # Authentication routes (sign-in, sign-up)
│   ├── dashboard/         # Dashboard routes
│   │   ├── overview/      # Parallel routes (@area_stats, @bar_stats, etc.)
│   │   ├── product/       # Product management pages
│   │   ├── kanban/        # Kanban board page
│   │   ├── chat/          # Messaging page
│   │   ├── ai-chat/       # AI chat streaming demo
│   │   ├── notifications/ # Notifications page
│   │   ├── settings/      # Settings: profile, account, appearance, notifications
│   │   ├── workspaces/    # Organization management
│   │   ├── billing/       # Subscription billing
│   │   ├── exclusive/     # Pro plan feature example
│   │   └── profile/       # User profile
│   ├── api/               # API routes (if any)
│   ├── layout.tsx         # Root layout with providers
│   ├── page.tsx           # Landing page
│   ├── global-error.tsx   # Global error boundary
│   └── not-found.tsx      # 404 page
│
├── components/
│   ├── ui/                # shadcn/ui components (50+ components)
│   ├── layout/            # Layout components (sidebar, header, etc.)
│   ├── forms/             # Field components (shadcn TanStack Form anatomy) + demos
│   ├── themes/            # Theme system components
│   ├── kbar/              # Command+K search bar
│   ├── icons.tsx          # Icon registry
│   └── ...
│
├── features/              # Feature-based modules
│   ├── auth/              # Authentication components
│   ├── overview/          # Dashboard analytics
│   ├── products/          # Product management (React Query + nuqs)
│   │   ├── api/
│   │   │   ├── types.ts   # Type contract (response shapes, filters, payloads)
│   │   │   ├── data.ts    # Server-only data access (swap for your backend)
│   │   │   ├── service.ts # Browser calls to /api/products
│   │   │   └── queries.ts # entityQueries (reads) + entityMutations (writes)
│   │   ├── components/    # Listing, form, table components
│   │   ├── schemas/       # Zod schemas
│   │   └── constants/     # Filter options
│   ├── users/             # User management (React Query + nuqs)
│   │   ├── api/           # Same pattern: types.ts, data.ts, service.ts, queries.ts
│   │   └── components/    # Listing, table components
│   ├── react-query-demo/  # React Query showcase (Pokemon API)
│   ├── kanban/            # Kanban board with dnd-kit
│   ├── chat/              # Messaging UI (conversations, bubbles, composer)
│   ├── ai-chat/           # Scripted useChat streaming demo
│   ├── notifications/     # Notification center & store
│   ├── settings/          # Settings forms (demo data, no backend)
│   └── profile/           # Profile management
│
├── config/                # Configuration files
│   ├── nav-config.ts      # Navigation with RBAC
│   └── ...
│
├── hooks/                 # Custom React hooks
│   ├── use-nav.ts         # RBAC navigation filtering
│   ├── use-data-table.ts  # Data table state
│   └── ...
│
├── lib/                   # Utility functions
│   ├── utils.ts           # cn() and formatters
│   ├── searchparams.ts    # Search param utilities
│   └── ...
│
├── types/                 # TypeScript type definitions
│   └── index.ts           # Core types (NavItem, etc.)
│
└── styles/                # Global styles
    ├── globals.css        # Tailwind imports + view transitions
    ├── theme.css          # Theme imports
    └── themes/            # Individual theme files

/docs                      # Documentation
│   ├── local-auth.md      # Local account configuration guide
│   ├── nav-rbac.md        # Navigation RBAC documentation
│   └── themes.md          # Theme customization guide

/scripts                   # Dev tooling
    ├── cleanup.js         # Feature removal, run via `bun run cleanup` (templates in cleanup-templates/, typechecked)
    └── cleanup-templates/ # Replacement files cleanup.js copies into the repo

Dockerfile                 # Node.js production Dockerfile
Dockerfile.bun             # Bun production Dockerfile
.dockerignore              # Docker build exclusions
```

---

## Build & Development Commands

```bash
# Install dependencies
bun install

# Development server
bun run dev          # Starts at http://localhost:3000

# Build for production
bun run build

# Start production server
bun run start

# Linting
bun run lint            # oxlint + lint:deprecated
bun run lint:deprecated # Fails on any use of a @deprecated API (type-aware oxlint)
bun run lint:fix        # Fix oxlint issues and format
bun run lint:strict     # Zero warnings tolerance

bun run typecheck       # tsc --noEmit

# Formatting
bun run format          # Format with oxfmt
bun run format:check    # Check formatting

# Git hooks
bun run prepare      # Install Husky hooks
```

`lint:deprecated` skips `src/components/ui/**`, `src/components/data-table/**` and `src/hooks/use-data-table.ts`: those are kept identical to upstream shadcn/DiceUI and pick up fixes when re-pulled from their registries (today `ui/chart.tsx` still uses Recharts' deprecated `verticalAlign` and `use-data-table.ts` uses nuqs' deprecated `throttleMs`, both exactly as upstream).

`bun run lint` also runs two design-system rules from [`@shadcn/lint`](https://github.com/shadcn-ui/lint) (an Oxlint JS plugin, configured in `.oxlintrc.json`). After changing UI code, run `bun run lint` and fix every error:

- `shadcn/no-raw-colors`: no raw palette colors like `bg-sky-500`. Use theme tokens (`bg-primary`, `text-muted-foreground`, `bg-chart-1`...) so every theme in `src/styles/themes/` applies. For a new color, declare `--color-<name>` in the theme instead.
- `shadcn/no-unknown-classes`: flags classes Tailwind can't generate (typos, undefined utilities or variants). Define custom utilities with `@utility` in `src/styles/globals.css`.

For an intentional exception, disable the rule next to the code and give a reason, e.g. `/* oxlint-disable shadcn/no-raw-colors -- reason */` (see `ui/file-preview.tsx`). Stricter rules such as `shadcn/no-restyle` (blocks restyling components through `className`) are available but not enabled. See the [rules list](https://github.com/shadcn-ui/lint#rules).

---

## Environment Configuration

Run `bun run auth:setup` in a local interactive terminal to generate the secret, run official migrations and initialize the first administrator. No default password. See `env.example.txt` and `docs/local-auth.md`.

`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `AUTH_DATABASE_PATH` configure local authentication. Sentry is optional and disabled in the local pilot.

---

## Code Style Guidelines

### TypeScript

- Strict mode enabled
- Use explicit return types for public functions
- Prefer interface over type for object definitions
- Use `@/*` alias for imports from src

### Formatting (Prettier)

```json
{
  "singleQuote": true,
  "jsxSingleQuote": true,
  "semi": true,
  "trailingComma": "none",
  "tabWidth": 2,
  "arrowParens": "always"
}
```

### ESLint Rules

- `@typescript-eslint/no-unused-vars`: warn
- `no-console`: warn
- `react-hooks/exhaustive-deps`: warn
- `import/no-unresolved`: off (handled by TypeScript)

### Component Conventions

- Use function declarations for components: `function ComponentName() {}`
- Props interface named `{ComponentName}Props`
- shadcn/ui components use `cn()` utility for class merging
- Server components by default, `'use client'` only when needed

---

## Theming System

The project uses a sophisticated multi-theme system with 10 built-in themes:

- `vercel` (default)
- `claude`
- `discord`
- `supabase`
- `mono`
- `notebook`
- `light-green`
- `zen`
- `astro-vista`
- `whatsapp`

### Theme Files

- CSS files: `src/styles/themes/{theme-name}.css`
- Theme registry: `src/components/themes/theme.config.ts`
- Font config: `src/components/themes/font.config.ts`
- Active theme provider: `src/components/themes/active-theme.tsx`

### Adding a New Theme

1. Create `src/styles/themes/your-theme.css` with `[data-theme='your-theme']` selector
2. Import in `src/styles/theme.css`
3. Add to `THEMES` array in `src/components/themes/theme.config.ts`
4. (Optional) Add fonts in `font.config.ts`
5. (Optional) Set as default in `theme.config.ts`

See `docs/themes.md` for detailed theming guide.

---

## Navigation & RBAC System

Use `access: { role: 'admin' }` in `src/config/nav-config.ts` to restrict menu visibility. This is UX only. Validate the live database-backed session and current role in every protected server resource. Roles currently are `admin` and `user`; update validators, plugin configuration, UI and tests together when extending them.

See `docs/nav-rbac.md` and `docs/local-auth.md` for canonical authentication guidance.

---

## Data Fetching Patterns

### Service Layer Architecture

Each feature has a four-file API layer, plus route handlers:

```
src/features/<name>/api/
  types.ts      ← Type contract (response shapes, filters, payloads)
  data.ts       ← Server-only data access (the ONE file to swap for your backend)
  service.ts    ← Browser calls to this app's route handlers (/api/<name>)
  queries.ts    ← entityQueries (keys + queryOptions) and entityMutations (mutationOptions)
src/app/api/<name>/route.ts   ← Route handlers: check auth, call data.ts
```

Requests flow like this:

```
Browser (useSuspenseQuery / useMutation) → service.ts → fetch('/api/<name>') → route handler → data.ts → database or backend
Server prefetch (server component)                                                         → data.ts → database or backend
```

This is TanStack's official [Next.js optimistic updates example](https://github.com/TanStack/query/tree/main/examples/react/nextjs-app-optimistic-updates): `services/todos/api.ts` (browser `fetch('/api/todos')`) is our `service.ts`, `app/api/todos/data.ts` (used by the route handler and by the page prefetch) is our `data.ts`, and `services/todos/queries.ts` is our `queries.ts`.

| File            | Owns                                                                                                         | Never contains                     |
| --------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| `types.ts`      | Data shapes                                                                                                  | Logic                              |
| `data.ts`       | How the server gets data (mock, ORM, external API with a token). Starts with `import 'server-only'`          | React, TanStack Query, UI          |
| route handlers  | Auth check, request parsing, status codes                                                                    | Data access logic (call `data.ts`) |
| `service.ts`    | Browser `fetch` calls to `/api/<name>` via `apiClient`                                                       | Tokens, secrets, database clients  |
| `queries.ts`    | What the cache knows: query keys, `queryOptions` (key + browser fetcher), `mutationOptions` (**`mutationFn` only**) | Callbacks, invalidation, toasts    |
| Component       | What happens after a mutation: invalidation, toast, navigation, closing dialogs                             | Fetch logic                        |

**`data.ts` is the only file you modify when connecting to a real backend.** Route handlers, `service.ts`, queries, and components don't change.

#### Server prefetch uses `data.ts` directly

The browser's `queryFn` calls `/api/<name>`, a relative URL that server code can't fetch with the user's session. So server prefetches reuse the query key and swap in the server function, exactly as TanStack's example page does (`query({ ...todosQueries.list(), queryFn: getTodos })`):

```tsx
import { getEntities } from '../api/data';

void queryClient
  .query({ ...entityQueries.list(filters), queryFn: () => getEntities(filters) })
  .catch(noop);
```

#### Connecting a backend (edit `data.ts` only)

| Backend                                      | `data.ts` body                                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Mock** (default)                           | Calls the in-memory stores in `src/constants/mock-api*.ts`                                             |
| **ORM** (Prisma/Drizzle/Supabase)            | `return db.query.products.findMany({ ... })`                                                           |
| **External API with a token** (Laravel/Go/…) | `fetch` your backend with an `Authorization: Bearer <token>` header (example in the `data.ts` header comment) |


**Don't use Server Actions as a `queryFn`.** TanStack advises against it (Next runs a client's actions one at a time, always as POST). They're fine as a `mutationFn`.

### Query Factories (`queries.ts`)

Each feature exports one object for reads and one for writes, the same shape as `todosQueries` / `todosMutations` in TanStack's examples. Keys live next to the fetcher they belong to, so they can't drift apart:

```tsx
export const entityQueries = {
  all: () => ['entities'] as const,
  list: (filters: EntityFilters) =>
    queryOptions({
      queryKey: [...entityQueries.all(), 'list', filters] as const,
      queryFn: () => getEntities(filters) // from service.ts: fetch('/api/entities?...')
    }),
  detail: (id: number) =>
    queryOptions({
      queryKey: [...entityQueries.all(), 'detail', id] as const,
      queryFn: () => getEntityById(id)
    })
};

export const entityMutations = {
  create: () => mutationOptions({ mutationFn: (data: EntityMutationPayload) => createEntity(data) }),
  delete: () => mutationOptions({ mutationFn: (id: number) => deleteEntity(id) })
};

// Prefetch on the server (same key, server queryFn from data.ts) / read in the browser
void queryClient
  .query({ ...entityQueries.list(filters), queryFn: () => getEntities(filters) }) // getEntities from data.ts
  .catch(noop);
useSuspenseQuery(entityQueries.detail(id));

// Invalidate every entity query (lists + details)
queryClient.invalidateQueries({ queryKey: entityQueries.all() });
```

### React Query (Default for all new pages)

The project uses TanStack React Query with server-side prefetching and client-side cache management:

1. **Query options** defined in `queries.ts` (`entityQueries.list()`): the client hooks use them as is; the server prefetch reuses the key with a `data.ts` `queryFn`
2. **Server prefetch** using `void queryClient.query(...).catch(noop)` + `HydrationBoundary` + `dehydrate` — `void` (fire-and-forget) is the standard TanStack pattern for Next.js App Router. `query()` replaces the deprecated `prefetchQuery()`; unlike it, `query()` rejects on a failed fetch, so the `.catch(noop)` (`noop` from `@tanstack/react-query`) is required to avoid an unhandled rejection on the server
3. **Client fetch** using `useSuspenseQuery()` — integrates with React Suspense so prefetched data streams in without showing a loading skeleton on first load
4. **Suspense boundary** wraps the client component — shows a fallback skeleton only on subsequent client-side navigations when cache is empty

```tsx
// Server component: prefetch + dehydrate
const queryClient = getQueryClient();
void queryClient
  .query({ ...entityQueries.list(filters), queryFn: () => getEntities(filters) }) // getEntities from data.ts
  .catch(noop); // void, not await

return (
  <HydrationBoundary state={dehydrate(queryClient)}>
    <Suspense fallback={<Skeleton />}>
      <EntityTable />
    </Suspense>
  </HydrationBoundary>
);

// Client component: useSuspenseQuery (not useQuery)
const { data } = useSuspenseQuery(entityQueries.list(filters));
```

**Why `void` + `useSuspenseQuery`:**

- `void` fires the prefetch without blocking the server component
- `useSuspenseQuery` integrates with React Suspense — the pending query streams in via Next.js streaming SSR
- With `<Suspense fallback={<Skeleton />}>`: skeleton shows immediately while data streams in — this is expected behavior, the skeleton IS the Suspense fallback during streaming
- Without `<Suspense>` wrapper: no skeleton, but the previous page stays visible until data fully resolves (feels like a slow navigation)
- Once data is cached (within `staleTime`), subsequent visits are instant — no skeleton

**Why NOT `useQuery`:**

- `useQuery` doesn't integrate with Suspense — returns `isLoading: true` and you must handle loading state manually
- Hydrated pending queries from `void` prefetch won't prevent the loading state
- Results in skeleton flash even when data is prefetched

### Mutations

Shared `mutationOptions` contain only the `mutationFn`. The component spreads them and owns everything that happens afterwards, including invalidation, in one block (the pattern from TanStack's [optimistic updates example](https://github.com/TanStack/query/blob/main/examples/react/nextjs-app-optimistic-updates/components/TodoListUI.tsx)):

```tsx
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { entityMutations, entityQueries } from '../api/queries';

const queryClient = useQueryClient();
const createMutation = useMutation({
  ...entityMutations.create(),
  onSuccess: () => {
    toast.success('Created');
    router.push('/dashboard/entities');
  },
  onError: () => toast.error("Couldn't create. Try again."),
  onSettled: () => queryClient.invalidateQueries({ queryKey: entityQueries.all() })
});
```

**Never put callbacks in shared `mutationOptions`.** `useMutation({ ...options, onSuccess })` is plain object spread, so a component's `onSuccess` replaces the shared one; it does not run in addition to it.

### URL State Management

Use `nuqs` for search params state:

- `searchParamsCache` (server) — reads params in server components
- `useQueryState` (client) — reads/writes params in client components with `shallow: true`

### Data Tables

Tables use TanStack Table v9 (DiceUI data table) with React Query:

- Query options in `features/*/api/queries.ts`
- Column definitions in `features/*/components/*-tables/columns.tsx`, typed `ColumnDef<DataTableFeatures, T>[]`
- Table component in `src/components/data-table/data-table.tsx`
- Feature set + `DataTableFeatures` type in `src/lib/data-table-features.ts`; URL parsers in `src/lib/data-table-parsers.ts`
- Column pinning via `initialState.columnPinning` (`{ start: [], end: ['actions'] }`) in `useDataTable`

---

## Error Handling & Monitoring

### Sentry Integration

Sentry is configured for both client and server:

- Client config: `src/instrumentation-client.ts`
- Server config: `src/instrumentation.ts`
- Global error: `src/app/global-error.tsx`

To disable Sentry in development:

```env
NEXT_PUBLIC_SENTRY_DISABLED="true"
```

### Error Boundaries

- `global-error.tsx` - Catches errors in the root layout itself, reports to Sentry
- `app/error.tsx` / `app/dashboard/error.tsx` - Page errors; the dashboard one keeps the sidebar and header, shows the error digest and retries with `router.refresh()` + `reset()`
- `app/not-found.tsx` / `app/dashboard/not-found.tsx` - 404s; `app/dashboard/[...rest]` sends unknown dashboard URLs to the in-shell 404
- Parallel route `error.tsx` files for specific sections
- Full-page states (404, 500, 403, maintenance) are presets in `src/components/status-states.tsx` on top of `StatusPage`; empty lists use shadcn's `Empty` (`src/components/ui/empty.tsx`). All of them are on `/dashboard/elements/states`

---

## Testing Strategy

**Note**: This project does not include a test suite by default. Consider adding:

- **Unit tests**: Vitest or Jest for utilities and hooks
- **Component tests**: React Testing Library for UI components
- **E2E tests**: Playwright for critical user flows

Recommended test locations:

```
/src
  /__tests__           # Unit tests
  /features/*/tests    # Feature tests
/e2e                   # Playwright tests
```

---

## Deployment

Canonical guide: [docs/deployment.md](./docs/deployment.md) (Vercel, production environment variables, Docker).

### Vercel (Recommended)

1. Connect repository to Vercel
2. Add environment variables in dashboard
3. Deploy

### Environment Variables for Production

Set `BETTER_AUTH_SECRET` (unique, >=32 chars), `BETTER_AUTH_URL` (HTTPS for non-local deployment), `AUTH_DATABASE_PATH` (persistent local writable path) and optional Sentry configuration. Run `bun run auth:migrate` before starting a migrated version. Never bake real secrets into build output.

### Docker

Production-ready Dockerfiles are included:

- `Dockerfile` — Node.js-based
- `Dockerfile.bun` — Bun-based

Both use `output: 'standalone'` in `next.config.ts`. Pass `NEXT_PUBLIC_*` vars as `--build-arg` at build time, and runtime secrets via `-e` at run time.

### Build Considerations

- Output: `standalone` (optimized for Docker/self-hosting)
- Images: Configured for `api.slingacademy.com`, local avatar images
- Sentry source maps uploaded automatically in CI

---

## Feature Cleanup System

A single `scripts/cleanup.js` file handles removal of optional features:

```bash
# Interactive mode — prompts for each feature
node scripts/cleanup.js --interactive

# Remove specific features
Authentication removal is disabled in this fork; see docs/local-auth.md
node scripts/cleanup.js kanban          # Remove kanban board
node scripts/cleanup.js chat            # Remove messaging UI
node scripts/cleanup.js ai-chat         # Remove AI chat demo
node scripts/cleanup.js notifications   # Remove notification center
node scripts/cleanup.js themes          # Keep one theme, remove rest
node scripts/cleanup.js sentry          # Remove error tracking

# Remove multiple at once
node scripts/cleanup.js kanban chat notifications

# Preview without changing files
node scripts/cleanup.js --dry-run kanban

# List all features
node scripts/cleanup.js --list
```

**Safety**: Script requires git repository with at least one commit. Use `--force` to skip.

Replacement files live in `scripts/cleanup-templates/` as real `.ts`/`.tsx` files typechecked by `tsc` and `next build`, so template rot fails loudly instead of shipping broken code.

After cleanup, delete `scripts/cleanup.js` and `scripts/cleanup-templates/` — the dev server message auto-cleans on next start.

---

## Icon System

**All icons come from a single source: `src/components/icons.tsx`.**

The project uses `@tabler/icons-react` as the sole icon package. Every icon is re-exported through a centralized `Icons` object — **never import directly from `@tabler/icons-react` or any other icon package**.

### Usage

```tsx
import { Icons } from '@/components/icons';

// In JSX
<Icons.search className='h-4 w-4' />
<Icons.chevronRight className='h-4 w-4' />

// Passing as a prop
icon={Icons.check}
```

### Adding a New Icon

1. Import the tabler icon in `src/components/icons.tsx`
2. Add a semantic key to the `Icons` object
3. Use `Icons.yourKey` everywhere — never the raw import

```tsx
// In src/components/icons.tsx
import { IconNewIcon } from '@tabler/icons-react';

export const Icons = {
  // ...existing icons
  newIcon: IconNewIcon
};
```

### Available Icon Categories

| Category        | Example Keys                                                                  |
| --------------- | ----------------------------------------------------------------------------- |
| General         | `check`, `close`, `search`, `settings`, `trash`, `spinner`, `info`, `warning` |
| Navigation      | `chevronDown`, `chevronLeft`, `chevronRight`, `chevronUp`, `chevronsUpDown`   |
| Layout          | `dashboard`, `kanban`, `panelLeft`                                            |
| User            | `user`, `account`, `profile`, `teams`                                         |
| Communication   | `chat`, `notification`, `phone`, `video`, `send`                              |
| Files           | `page`, `post`, `media`, `fileTypePdf`, `fileTypeDoc`                         |
| Actions         | `add`, `edit`, `upload`, `share`, `login`, `logout`                           |
| Theme           | `sun`, `moon`, `brightness`, `laptop`, `palette`                              |
| Text formatting | `bold`, `italic`, `underline`, `text`                                         |
| Data / Charts   | `trendingUp`, `trendingDown`, `eyeOff`, `adjustments`                         |

### Icon Showcase Page

Browse all available icons at `/dashboard/elements/icons` — a searchable grid of every icon in the registry.

### Why This Pattern?

- **Single source of truth** — swap icon packages by editing one file
- **Semantic naming** — `Icons.trash` is clearer than `IconTrash` scattered across files
- **Discoverability** — autocomplete on `Icons.` shows every available icon
- **No direct dependencies** — components never couple to a specific icon package

---

## Common Development Tasks

### Adding a New Feature (End-to-End)

1. Create `src/features/<name>/api/types.ts` — response types, filter types, mutation payloads
2. Create `src/features/<name>/api/data.ts`: `import 'server-only'` + data access functions (mock by default)
3. Create route handlers in `src/app/api/<name>/` (`route.ts`, `[id]/route.ts`): check auth, call `data.ts`
4. Create `src/features/<name>/api/service.ts`: browser calls to `/api/<name>` via `apiClient`
5. Create `src/features/<name>/api/queries.ts`: `<name>Queries` (keys + `queryOptions`) and `<name>Mutations` (`mutationOptions`, `mutationFn` only)
6. Create page route: `src/app/dashboard/<name>/page.tsx` (prefetch with the `data.ts` function as `queryFn`)
7. Create feature components in `src/features/<name>/components/`
8. Add navigation item in `src/config/nav-config.ts`
9. (Optional) Register new icon in `src/components/icons.tsx`

### Adding a New API Route

1. Create: `src/app/api/my-route/route.ts`
2. Export HTTP method handlers: `GET`, `POST`, etc.
3. Check auth, then call a server-only `data.ts` function; keep data access out of the handler

### Adding a shadcn Component

```bash
npx shadcn add component-name
```

### Adding a New Theme

See "Theming System" section above or `docs/themes.md`.

---

## Troubleshooting

### Common Issues

**Build fails with Tailwind errors**

- Ensure using Tailwind CSS v4 syntax (`@import 'tailwindcss'`)
- Check `postcss.config.js` uses `@tailwindcss/postcss`

**Theme not applying**

- Check theme name matches in CSS `[data-theme]` and `theme.config.ts`
- Verify theme CSS is imported in `theme.css`

**Navigation items not showing**

- Check `access` property in nav config
- Verify user has required org/permission/role

---

## External Documentation

- [Next.js App Router](https://nextjs.org/docs/app)
- [Better Auth](https://better-auth.com/docs)
- [shadcn/ui](https://ui.shadcn.com/docs)
- [Tailwind CSS v4](https://tailwindcss.com/docs)
- [TanStack Table](https://tanstack.com/table/latest)
- [Sentry Next.js](https://docs.sentry.io/platforms/javascript/guides/nextjs/)

---

## Notes for AI Agents

1. **Always use `cn()` for className merging** - never concatenate strings manually
2. **Respect the feature-based structure** - put new feature code in `src/features/`
3. **Server components by default** - only add `'use client'` when using browser APIs or React hooks
4. **Type safety first** - avoid `any`, prefer explicit types
5. **Follow existing patterns** - look at similar components before creating new ones
6. **Environment variables** - prefix with `NEXT_PUBLIC_` for client-side access
7. **shadcn components** - don't modify files in `src/components/ui/` directly; extend them instead
8. **Icons** - NEVER import icons directly from `@tabler/icons-react` or any other icon package. All icons must be registered in `src/components/icons.tsx` and imported as `import { Icons } from '@/components/icons'`. To add a new icon: add the tabler import to `icons.tsx`, add a semantic key to the `Icons` object, then use `Icons.keyName` in your component.
9. **Page headers** - Always use `PageContainer` props (`pageTitle`, `pageDescription`, `pageHeaderAction`) for page headers. Never import `<Heading>` manually in pages — `PageContainer` handles that internally.
10. **Forms** - Use `useAppForm` from `@/lib/form` with `form.AppField` rendering the shared field components (`field.TextField`, `field.SelectField`, …) from `@/components/forms/fields`. Each component follows the official shadcn TanStack Form anatomy; drop down to raw `form.Field` render props for one-off custom fields. Never use `useState` inside a render prop — extract stateful controls into components.
11. **Button loading** - Use `<Button isLoading={isPending}>` for loading states. Uses CSS Grid overlap trick for zero layout shift. When `isLoading` is not passed, button behaves as default shadcn. `SubmitButton` in forms handles this automatically via form `isSubmitting` state.
12. **Link buttons** - Style a `Link` as a button with `cn(buttonVariants({ variant }))`. Raw `buttonVariants()` keeps both `border-transparent` and the variant's border class, so outline links lose their border.
13. **Data layer** - Browser code goes `queries.ts` → `service.ts` → `/api/<name>` route handlers → `data.ts`; server prefetches call `data.ts` directly with the same query key. Components import types from `types.ts` and query/mutation options from `queries.ts`; mutation components own invalidation in `onSettled`. Only `data.ts` imports from `@/constants/mock-api*`.

---

## Architecture and device ownership (manager-confirmed 2026-12-17)

- Read `docs/workbench-architecture.md` and `docs/deployment.md`. Hermes AI employees own authorized task scheduling, data collection and semantic analysis; the department knowledge repository retains raw data, analysis and execution records; standard import tools validate/deduplicate/write safely; the workbench manages business records, statistics and visualization.
- Core development and official releases belong to the main development computer. The brand-department computer runs business operations and Agent integration. Keep its active `dev/brand-department` branch and private runtime configuration.
- The manager reports stage acceptance of brand GEO automation and persistent workbench runtime. Preserve already approved operation; do not infer permission to install, restart or change tasks, expand budgets, alter Hermes or start Docker on this computer.
- Integrate only actually available, reviewed common templates/scripts/docs. Never claim local brand-computer assets were merged if they were not submitted. Keep passwords, tokens, actual machine-specific service files and business data out of public Git.
- Preserve accepted business UI and existing social/model controls. Do not move GEO browser control, question scheduling or collection execution into the workbench. Public code cannot hard-code computer identity or private absolute paths.

## Current Delivery State — V1.2.1 (authoritative)

- V1.2.1 integrates manager-approved PR #3 (`86838755f03688ce4df5104c075087dd8dd69112`) and architecture/deployment documentation `387839b`. Preserve the `dev/brand-department` branch. Release notes are `docs/releases/v1.2.1-upgrade.md`; the exact main commit is resolved from the immutable `v1.2.1` tag.
- This is a runtime/deployment maintenance release, not a business-feature or layout change. The optional macOS controller/template lives under `scripts/macos-workbench/`. It must never be installed or started as an effect of building, testing, Git updates or page requests.
- Use `bun run test:macos-service` for isolated standard-library tests; do not run its real start/stop/restart commands against the main development computer during tests. Process signals target only a session created by this controller. Protect installed private configs and all existing databases.
- Brand-department reports one accepted complete scheduled GEO round, including raw/source archival, GPT analysis, dry-run/apply and duplicate protection. This release does not rerun it or alter Hermes/tasks. Machine reboot/login recovery remains a separate real-device check.

## V1.2.0 business baseline (preserved)

- The manager accepted GEO layout, model display and interaction at `ddf25dc` and authorized release integration. V1.2.0 publishes only `feat/geo-data-import` plus release documentation/schema export; other independent branches are excluded. Resolve the exact release commit using `git rev-parse v1.2.0^{commit}` and the remote main ref.
- GEO architecture is external Hermes collection → private raw knowledge files → external GPT analysis → deterministic `geo:import` → existing raw/normalized JSON. Do not reintroduce browser control, question generation, model orchestration, collection schedules or executor pages into the workbench. Retired `geo-auto` code is not part of main.
- Read `docs/geo-data-import-contract.md`, `docs/geo-data-import.schema.json`, `docs/geo-data-import.md` and `docs/releases/v1.2.0-upgrade.md` before integration. The JSON Schema is generated from the executable Zod contract; hash, path, evidence and cross-field checks remain mandatory in the CLI. Run `bun run geo:schema` after any contract change.
- Import is explicit `--dry-run` / `--apply`, with both source root and destination supplied. Never aim development tests at the production data directory. Preserve prior raw answers, import ledger, historical six-platform samples and human-reviewed evidence; no SQL rewrite or SQLite migration is needed for GEO.
- Natural recommendation and direct brand evaluation have separate eligibility. Keep vendor, family, actual version and channel distinct; Tabbit Hunyuan is not native Yuanbao. Unknown values must stay unknown.
- Preserve the accepted Bento layout, theme gradients and business formulas. The shared registry and locally licensed `AIModelIcon` are reusable via the central icon module. Model selection/order is per user and browser, max eight main-chart items; it changes only display, never global statistics.
- UI acceptance is complete. Import CLI has isolated technical regression coverage, but no new real brand-department batch was imported during release. First real batch must be checked against the contract, dry-run and then applied to that computer's own backed-up GEO directory. Do not equate UI acceptance with real-batch import acceptance.
- Production accounts, databases, manual corrections, model gateway configuration and credentials stay on each computer. Upgrading code does not authorize Docker startup, paid model calls, automatic collection/analysis or replacing local data. Use `ACTIVITY_AUTO_SYNC=false` for this release verification.

## Historical V1.0.0 Delivery State

- Phases 1–4 are manager-accepted and archived. The phase-4 integration commit is `a00a03baaa06c2898960c3a452ef4b57bfae1e78` on `main`; do not redesign or re-sequence the accepted dashboards.
- Release tag `v1.0.0` points to `01e917ce68a4a33ddfb81954527846ab2a20a849`. Project cleanup left only `main` locally and remotely; historical worktrees were removed after their data was archived. See `DEVELOPMENT-HANDOVER.md` for archive paths.
- Preserve the final reputation layout, independent card hover behavior, AI prompt/topic extraction, highest-priority manual corrections, and alert recalculation. Superseded alerts must stay superseded.
- Theme colors must continue to come from theme tokens/CSS variables. Keep business sentiment colors, `--dashboard-accent`, and `--chart-*` series colors separate; do not hard-code palette colors.
- The formal reputation database is `data/reputation.sqlite`. Backups and the idempotent migration record are in `/Users/zhiqian/Documents/Codex/2026-12-09/https-github-com-kiranism-next-shadcn/project-archives/heping-hospital-console/2026-12-13-cleanup/worktrees/reputation-dashboard-redesign/work/`. Never overwrite it with the dev database.
- Preserve manual corrections `classify:comment:7644930078225056564` and `classify:post:7644575352871106432` (`hospital / neutral`) and the `superseded: true` state of their old alerts.
- Port 3000 is the manager acceptance service. All nine specified dashboard pages and five business APIs were verified with the existing admin session; do not reset accounts or passwords.
- At the phase-1–4 archive point the model gateway was unconfigured; this is a historical snapshot, not a statement about current runtime configuration. Follow the device authorization rules above: prefer isolated mocked technical tests, never fabricate formal business results, and obtain the applicable authorization before paid calls or Docker Desktop startup.
- Workflow rule: developers run technical self-tests; the manager performs product acceptance. Technical success does not authorize new features.
- Only recorded next-stage candidates may be considered after explicit approval: WeChat Official Account data, WeChat Channels data, new-media dashboard, real model API, automated social data collection, automated GEO monitoring, and overview dashboard rebuild.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
