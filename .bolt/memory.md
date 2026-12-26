# Project memory

## Product intent & audience

- Arabic-language (RTL) storefront e-commerce app built with Vite + React, backed by Supabase.
- Main UI: header, search bar, category chips, product grid, bottom navigation bar; plus an Admin page that works gracefully with empty lists (no early-return blocking on data).
- Users expect instant app open on mobile-first entry.

## Brand personality & voice

- Arabic UI copy; friendly, direct error messaging (e.g. "تعذر تحميل المنتجات") with an explicit retry button.

## Visual design & UX direction

- No full-screen loading spinners or blocking splash screens; app shell renders immediately on first paint.
- Loading pattern: animated skeleton cards confined to the products section only.
- Error pattern: lightweight inline error notice with retry, scoped to the affected section, never blocking the page.
- Tailwind CSS + lucide-react icons per `.bolt/prompt` instructions.

## Decisions, constraints & rationale

- Non-blocking data fetching: primary UI renders instantly; Supabase data fetched in background.
- Stale-while-revalidate localStorage cache for products and categories — cached data shown instantly on subsequent opens, refreshed silently in background.
- 15-second fetch timeout plus try/catch so the app never hangs in a loading state.
- Auth session check and other non-critical requests (notifications, customer data) run in background and never block rendering.
- Data hooks return empty arrays while loading rather than propagating loading state to Admin; loading/error state surfaced only in Storefront products section.
- Project modules imported via `@/` alias (per `.bolt/prompt`).

## Open questions & assumptions

- Cache invalidation policy beyond background refresh (e.g. TTL, cache versioning) not yet defined.
- Auth (Supabase sessions) assumed already in place; credentials/tokens must live only in secure storage, never in code or memory.
- Admin editing flows assume Supabase connection; offline behavior for writes is unresolved.