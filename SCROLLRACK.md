# Scroll Rack

> Scroll Rack is a live Signet Parmigiana orderbook MVP: a polished frontend for browsing the public orders cache, with top-level graphical analysis and a detailed sortable/filterable order table below.

## Product Direction

Scroll Rack is named after the Magic: The Gathering card. The UI should feel precise and a little arcane rather than generic dashboard chrome: warm paper background, dark ink typography, restrained gold/bronze accents, and dense but readable market detail.

The visual palette is based on Signet's current public site styling:

- Background: `#faf7f2`
- Primary ink: `#2d2926`
- Secondary text: `#4a4541`
- Dark surface reference: `#1c1a18`

## Source Material

- Signed Orders: `https://signet.sh/docs/sr-5c8b4a1f/signed-orders/`
- Parmigiana Quickstart: `https://signet.sh/docs/build-on-signet/parmigiana/`
- Supplemental Signet docs corpus: `https://signet.sh/llms-full.txt`

Key protocol facts captured from the docs:

- Parmigiana rollup chain ID: `88888`
- Host chain ID: `3151908`
- Rollup RPC: `https://rpc.parmigiana.signet.sh`
- Public transaction cache base observed live: `https://transactions.parmigiana.signet.sh`
- Signed orders are Permit2-backed and structurally centered on `permit`, `owner`, `signature`, and `outputs`
- Orders typically have about a 10 minute validity window in Signet docs/examples

## Runtime Data Assumptions

Observed on `2026-03-13`:

- `GET https://transactions.parmigiana.signet.sh/orders` responds with JSON shaped like `{ "orders": [...] }`
- Cache payloads align with the Signet signed-order structure: top-level `permit`, `owner`, `signature`, and `outputs`
- The public cache endpoint does not expose browser CORS headers in direct testing, so the app needs a local proxy instead of client-side cross-origin fetches

Observed again during final smoke test on `2026-03-13`:

- The cache had at least one live order, so the MVP now handles both live data and zero-state conditions
- A real sample order included:
  - `permit.permitted[].token`
  - `permit.permitted[].amount`
  - `permit.nonce`
  - `permit.deadline`
  - `owner`
  - `signature`
  - `outputs[].token`
  - `outputs[].amount`
  - `outputs[].recipient`
  - `outputs[].chainId`

## MVP Scope

### Top Analysis

- Live cache status and refresh cadence
- Hero summary cards for order count, unique owners, unique assets, and host-vs-rollup destination split
- A graphical orderbook analysis section that visualizes cumulative demand by destination chain and token
- Recent activity strip showing last refresh, endpoint health, and empty-state reasoning if no orders are present

### Detailed Orderbook

- Sortable table of cached orders
- Text filters for owner, token, recipient, and raw search
- Filter chips for destination chain and token
- Columns for owner, outputs count, destination chains, output assets, total requested amount, deadline, nonce, signature, and status/age when derivable
- Expandable raw JSON inspector per order

### Implementation Constraints

- Frontend should look finished on desktop and mobile
- Use Signet-aligned typography and surfaces instead of default app styling
- Preserve live semantics: real cache first, with explicit empty state instead of fake seeded rows
- If live orders are unavailable, analytics should still render structural zero states rather than fail

## Architecture

- Rust backend using `axum`
- `GET /api/orders` proxies the live Parmigiana orders cache and normalizes transport concerns
- React + TypeScript frontend built with Vite
- Frontend served from Rust in production after build output lands in `dist/`
- Vite dev server now proxies `/api/*` to `http://127.0.0.1:3000` for local frontend development

Why a proxy:

- The public Signet cache endpoint currently lacks permissive browser CORS headers
- A backend proxy keeps the MVP actually runnable while staying faithful to the live cache

## Progress

- [x] Read Signed Orders and Parmigiana docs
- [x] Verify the live Parmigiana orders cache endpoint exists
- [x] Confirm the cache can be empty and can also return live orders
- [x] Confirm direct browser-style access needs a proxy because of CORS
- [x] Scaffold frontend and backend
- [x] Implement live polling and order normalization
- [x] Build the graphical analysis section
- [x] Build the sortable/filterable detailed table
- [x] Verify the full app locally

## Implemented

- Rust `axum` server proxies `GET /api/orders` to the live Parmigiana orders cache
- Proxy response is now typed and passes through the upstream `nextCursor` when present
- The backend throttles upstream order-cache fetches and serves cached responses inside a configurable sleep window
- React + Vite frontend is compiled into `dist/` and served by the Rust app
- The top section includes:
  - cache health
  - last refresh
  - last attempt and stale-data signaling
  - order/owner/asset metrics
  - destination split
  - graphical destination bucket depth analysis
- The detailed section includes:
  - sort controls
  - owner/token/recipient/raw-search/chain filters
  - column visibility toggles
  - CSV export
  - status and deadline rendering
  - expandable raw JSON inspection for each order
- Amount display uses known token decimals for human-readable output formatting
- Deadline sorting now uses numeric time rather than string comparison
- Normalization is resilient to minor schema drift and keeps raw payloads available for inspection
- Unit tests cover normalization and formatting edge cases

## Local Usage

Install and build:

```bash
npm install
npm run build
cargo run
```

Then open `http://127.0.0.1:3000`.

To change the upstream cache sleep window:

```bash
SCROLLRACK_ORDERS_CACHE_SLEEP_MS=30000 cargo run
```

To reduce frontend polling further or disable it entirely:

```bash
VITE_ORDERS_POLL_MS=120000 npm run dev
VITE_ORDERS_POLL_MS=0 npm run dev
```

Verification completed with:

```bash
npm test
npm run build
cargo check
cargo run
curl http://127.0.0.1:3000/api/orders
curl http://127.0.0.1:3000/
```

For frontend-only iteration with hot reload:

```bash
cargo run
npm run dev
```

Then open `http://127.0.0.1:5173`.

For full-stack development on the Scroll Rack origin with frontend hot reload and automatic Rust server restarts:

```bash
npm run dev:server
```

Then open `http://127.0.0.1:3000`. The dev runner starts Vite, serves the Vite client through the Rust server using `SCROLLRACK_DEV_SERVER_URL`, and restarts `cargo run` whenever backend files change.

## Notes

- The live endpoint may return zero or non-zero orders depending on the moment; both are normal product conditions
- Because the cache can legitimately be empty, the UX quality of the zero-data state matters as much as the happy path
- If the Signet cache shape exposes more fields than the public docs describe, the table should surface them in the raw JSON drawer without blocking the summarized view
