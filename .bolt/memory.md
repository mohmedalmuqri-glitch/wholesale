# Project memory

## Product intent & audience

- Arabic-language (RTL) storefront e-commerce app built with Vite + React, backed by Supabase (~70 products).
- Main UI: header, search bar, category chips, product grid, bottom navigation bar; plus an Admin page sharing the same data source and types as the storefront.
- Mobile-first; users expect instant app open.

## Brand personality & voice

- Arabic UI copy; friendly, direct error messaging with an explicit retry button.
- Error messages now surface the actual cause in Arabic (network outage, Supabase error code, timeout), not generic text.

## Visual design & UX direction

- No full-screen loading spinners or blocking splash screens; app shell renders immediately on first paint.
- Loading pattern: skeleton cards confined to the products section only.
- Error pattern: inline error notice with retry, scoped to the affected section, never blocking the page.
- Stale-cache pattern: when cached data exists and refresh fails, a subtle yellow banner above products shows "تُعرض بيانات محفوظة سابقاً" with last-successful-update time and a "تحديث الآن" button.
- Tailwind CSS + lucide-react icons per `.bolt/prompt` instructions.

## Decisions, constraints & rationale

- Non-blocking data fetching: primary UI renders instantly; Supabase data fetched in background. Auth session check and non-critical requests (notifications, customer data) never block rendering.
- Stale-while-revalidate localStorage cache for products and categories; 15-second fetch timeout so the app never hangs.
- Realtime subscription has automatic retry (up to 5 attempts, increasing backoff); failure never drops the page.
- Data hooks return empty arrays while loading; loading/error state surfaced only in the Storefront products section.
- DB verified healthy: products/categories tables and columns match the app query, no is_active-style exclusion column, and RLS SELECT is open to anonymous visitors — diagnosis should start client-side when fetch errors occur.
- Service Worker ignores external/Supabase requests; not a source of fetch interference.
- Admin and storefront share identical data pipeline (same query, types, mapping functions).
- Project modules imported via `@/` alias (per `.bolt/prompt`). Supabase keys injected via environment at deploy time; keep credentials only in secure storage/env, never in code.

## Open questions & assumptions

- Cache invalidation policy beyond background refresh (TTL, cache versioning) not yet defined.
- Offline write behavior for Admin flows unresolved.
- Root cause of user-visible fetch failure remains likely transient network/connectivity; if errors recur, the new detailed messages (e.g. HTTP code like 42501) should guide next steps.