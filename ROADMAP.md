# Scroll Rack Roadmap

> Prioritized roadmap for the Scroll Rack orderbook page.

## Must-Have

These are the highest-value improvements for the page as it exists today. They make the data more useful, the UI calmer, and the page more actionable for people actually watching the Signet cache.

### 1. Order Change Tracking

- Mark orders as `new`, `updated`, `unchanged`, or `gone since last refresh`
- Highlight bucket-level changes without reanimating the whole page
- Add a small session summary: new orders, removed orders, largest bucket change

Why this matters:
- The page is live, so users need to see what changed, not just the current snapshot

### 2. Better Fillability Signals

- Add a simple fillability score based on age, token familiarity, destination chain, and size
- Show “expiring soon” and “possibly stale” badges
- Surface likely easy fills in a dedicated shortlist

Why this matters:
- A raw cache view is informative, but a ranked “what should I care about first” layer is much more useful

### 3. Saved Filters and Query Language

- Save named filter presets
- Add a structured search bar with terms like `token:WETH`, `chain:3151908`, `age:<5m`
- Include a quick preset row for common views like `Host exits`, `Expiring`, and `Large asks`

Why this matters:
- Once the cache becomes busy, manual filtering will become the bottleneck

### 4. Historical Snapshot Layer

- Persist recent snapshots locally on the backend
- Add 15m / 1h / 24h comparisons for counts and bucket sizes
- Show “recently disappeared” orders

Why this matters:
- The page currently answers “what exists now,” but not “what just happened”

### 5. Sharable Order Detail View

- Add a dedicated order detail route or panel state with a copyable URL
- Include normalized summary, raw payload, explorer links, and SDK snippets

Why this matters:
- Specific orders should be easy to discuss, share, and inspect deeply

## Next Release

These are strong follow-ups once the must-have layer is in place.

### 6. Ladder and Heatmap Views

- Depth ladder by token and chain
- Heatmap of requested liquidity concentration
- Compact mode for monitoring multiple buckets at once

### 7. Alerts

- Browser alerts for filter hits
- Webhook / Discord / Telegram notifications
- Alerts for new matching orders, expiring orders, and large orders

### 8. Export and Integration Tools

- JSON export for selected rows or filtered views
- Prebuilt TypeScript / Rust / curl snippets for a selected order
- Public normalized API docs for Scroll Rack’s backend response

### 9. Watchlists

- Watch owners, tokens, recipients, and chains
- Dedicated “watched activity” panel
- Pin favorite token buckets

### 10. Data Quality and Integrity Panel

- Schema-confidence badge
- Derived order hash display
- Unknown-token and malformed-payload warnings
- Better distinction between `expired`, `stale`, and `vanished`

## Later

These are worthwhile, but they should come after the page is stronger as a monitoring and inspection tool.

### 11. Replay and Timeline Mode

- Scrollable event timeline of orderbook changes
- Point-in-time playback
- Bucket evolution sparklines

### 12. Filler Cockpit Mode

- Separate advanced layout for active fillers
- Bundle-prep checklist for selected orders
- Batch triage for groups of fillable intents

### 13. Multi-Network Support

- Support multiple Signet environments if more public caches appear
- Environment switcher and cross-environment comparison

### 14. Comparative Analytics

- Top owners by active size
- Asset mix over time
- Destination-chain mix over time
- Lifetime and disappearance distribution

### 15. Presentation Mode

- Dense monitoring layout
- TV / wallboard mode
- Reduced-interaction live view for operations screens

## Suggested Sequence

If built in order, the recommended sequence is:

1. Order change tracking
2. Fillability signals
3. Saved filters and structured search
4. Historical snapshot layer
5. Sharable detail view
6. Alerts
7. Ladder / heatmap views

## Notes

- Scroll Rack should bias toward being a calm, trustworthy monitoring surface rather than an over-animated trading UI
- The most important near-term shift is from “static snapshot” to “live state with understandable change”
- Features that require stronger persistence or longer-term storage should stay behind the historical snapshot milestone rather than being built ad hoc
