# Scroll Rack

<p align="center">
  <strong>Live Signet Parmigiana orderflow, rendered as a readable trading surface.</strong>
</p>

<p align="center">
  Scroll Rack is a Rust-backed, React-based orderbook viewer for the public Parmigiana orders cache.
  It turns raw signed-order payloads into a polished market interface with depth analysis, change tracking,
  urgency signals, and a detailed inspection table.
</p>

<p align="center">
  <img alt="Rust backend" src="https://img.shields.io/badge/backend-Rust%20%2B%20axum-000000?style=for-the-badge&logo=rust" />
  <img alt="React frontend" src="https://img.shields.io/badge/frontend-React%2019-1f2937?style=for-the-badge&logo=react" />
  <img alt="TypeScript" src="https://img.shields.io/badge/language-TypeScript-3178c6?style=for-the-badge&logo=typescript&logoColor=white" />
  <img alt="Vite" src="https://img.shields.io/badge/build-Vite-646cff?style=for-the-badge&logo=vite&logoColor=white" />
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-4b7f52?style=for-the-badge" />
</p>

---

## What It Does

Scroll Rack sits in front of the public Signet Parmigiana orders cache and presents live signed orders as a market-facing UI instead of raw JSON. The Rust server handles proxying and caching, while the frontend focuses on ranking, filtering, and visualizing the current book.

The result is an interface that stays useful in both high-signal and zero-order states, which matters because the upstream cache can legitimately be empty at times.

## Highlights

- Live `GET /api/orders` proxy backed by a small Rust `axum` service
- Cached upstream fetches to avoid hammering the public orders endpoint
- Orderbook depth chart grouped by destination chain and token
- Snapshot-to-snapshot change detection for orders and aggregate buckets
- Fillability scoring and urgency flags for quick operator triage
- Sortable, filterable, expandable order table with raw payload inspection
- Full-stack local development mode with Vite hot reload and automatic Rust server restarts

## Stack

| Layer | Technology |
| --- | --- |
| Backend | Rust, `axum`, `tower-http`, `reqwest`, `tokio` |
| Frontend | React 19, TypeScript, Vite |
| Testing | Vitest, `cargo check` |
| Data source | Public Signet Parmigiana orders cache |

## Product Shape

### Top-level readout

- Cache health and refresh cadence
- Order, owner, and asset counts
- Host-vs-rollup destination split
- Refresh delta summary across snapshots
- Actionable order triage with urgency signals

### Detailed inspection

- Multi-field filtering across owner, token, recipient, raw payload, chain, and change state
- Depth-oriented sorting and deadline visibility
- CSV export
- Expandable raw JSON drawer for each order

## Quick Start

Install JavaScript dependencies:

```bash
npm install
```

Run the full stack with frontend hot reload and backend restarts:

```bash
npm run dev:server
```

Then open `http://127.0.0.1:3000`.

## Other Commands

Run just the frontend dev server:

```bash
npm run dev
```

Build the production frontend bundle:

```bash
npm run build
```

Run the Rust server directly:

```bash
cargo run
```

Reduce or disable frontend polling:

```bash
VITE_ORDERS_POLL_MS=120000 npm run dev
VITE_ORDERS_POLL_MS=0 npm run dev
```

Adjust upstream cache sleep on the backend:

```bash
SCROLLRACK_ORDERS_CACHE_SLEEP_MS=30000 cargo run
```

## Verification

```bash
npm test
npm run build
cargo check
```

## Why The Proxy Exists

The public Parmigiana orders endpoint does not expose permissive browser CORS headers, so a browser-only client is not enough. Scroll Rack keeps the app runnable by proxying the upstream feed through the Rust server and serving the frontend on the same origin.

## Repository Notes

- The project notes, implementation details, and product brief live in [`SCROLLRACK.md`](./SCROLLRACK.md).
- The roadmap and planning docs are kept in [`ROADMAP.md`](./ROADMAP.md) and [`PLAN.md`](./PLAN.md).
- The repository is licensed under the MIT License in [`LICENSE`](./LICENSE).
