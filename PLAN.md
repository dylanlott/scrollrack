# Scroll Rack Implementation Plan

## Milestone 1: Live Change Awareness

- Track per-order diffs across refreshes
- Mark orders as `new`, `updated`, `unchanged`, and `gone`
- Add bucket-level delta indicators and a session summary bar

Progress:
- Implemented baseline-aware order diffing so the first snapshot does not falsely mark every live order as new
- Added refresh delta summary cards, change-state badges in the table, row highlighting, and changed-field detail in expanded rows
- Added bucket delta labels in the orderbook analysis panel and test coverage for order and bucket diff logic

Goal:
- Users can tell what changed since the last view

## Milestone 2: Relevance and Triage

- Add fillability scoring using age, asset familiarity, destination, and size
- Surface `expiring soon`, `stale`, and `priority` badges
- Add a shortlist panel for the most actionable orders

Progress:
- Implemented a client-side fillability heuristic based on freshness, deadline proximity, output complexity, familiar assets, route familiarity, and normalized size
- Added `priority`, `expiring-soon`, and `stale` badges plus fillability tiers in the dashboard and detailed table
- Added a top-actionable shortlist panel to pull the most relevant live orders above the fold

Goal:
- Users can prioritize the cache instead of scanning everything manually

## Milestone 3: Better Search and Navigation

- Add structured query parsing, e.g. `token:WETH chain:3151908 age:<5m`
- Add saved filter presets and quick views
- Add sharable selected-order state or detail route

Goal:
- Users can move quickly between repeated monitoring workflows

## Milestone 4: Short-Term History

- Persist recent snapshots on the backend
- Add 15m / 1h / 24h comparisons and “recently disappeared” views
- Add lightweight trend indicators for counts and bucket sizes

Goal:
- The page explains recent movement, not just current state

## Milestone 5: Action and Integration

- Add richer export options: filtered JSON, selected orders, copyable snippets
- Add TypeScript / Rust / curl snippets for selected orders
- Add explorer deep links and a stronger integrity panel

Goal:
- Scroll Rack becomes directly useful in filler and builder workflows

## Milestone 6: Monitoring Extensions

- Add alerts for filter hits, large orders, and expiring orders
- Add ladder and heatmap views
- Add watchlists for owners, tokens, and chains

Goal:
- The page becomes a real monitoring surface instead of a passive dashboard

## Milestone 7: Advanced Modes

- Add replay and timeline mode
- Add dense monitoring and wallboard layouts
- Add an optional filler cockpit mode

Goal:
- Support power users without making the default UI noisy

## Recommended Order

1. Live change awareness
2. Relevance and triage
3. Better search and navigation
4. Short-term history
5. Action and integration
6. Monitoring extensions
7. Advanced modes
