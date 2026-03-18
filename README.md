# Scroll Rack

Scroll Rack is a live Signet Parmigiana orderbook viewer. It proxies the public orders cache through a small Rust server and renders a React frontend for orderbook depth analysis, change tracking, and detailed order inspection.

## Stack

- Rust + `axum` backend
- React + TypeScript frontend with Vite
- Live data sourced from the public Parmigiana orders cache

## Features

- Cached `GET /api/orders` proxy for the public order feed
- Depth chart grouped by destination chain and token
- Sortable and filterable order table
- Snapshot-to-snapshot change annotations for orders and buckets
- Fillability and urgency heuristics for quick triage
- Full-stack local dev mode with frontend hot reload and backend restarts

## Local Development

Install dependencies:

```bash
npm install
```

Run the frontend only:

```bash
npm run dev
```

Run the full stack on the Rust origin with hot reload:

```bash
npm run dev:server
```

Then open `http://127.0.0.1:3000`.

## Production Build

```bash
npm run build
cargo run
```

Then open `http://127.0.0.1:3000`.

## Verification

```bash
npm test
npm run build
cargo check
```

## Notes

- The upstream cache can legitimately return zero orders; the UI is built to handle that as a normal state.
- The backend proxy exists because the public orders endpoint does not expose permissive browser CORS headers.
- Additional project notes and implementation details live in [`SCROLLRACK.md`](./SCROLLRACK.md).
