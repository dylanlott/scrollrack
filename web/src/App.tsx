import { useEffect, useMemo, useState } from "react";

import { MetricCard } from "./components/MetricCard";
import { OrderbookDepthChart } from "./components/OrderbookDepthChart";
import { OrdersTable } from "./components/OrdersTable";
import { fetchOrders } from "./lib/api";
import { formatBigIntCompact, formatTimestamp } from "./lib/format";
import { buildOrderBuckets, normalizeOrders } from "./lib/orders";
import type { OrdersApiResponse } from "./types";

const POLL_MS = 15_000;

export function App() {
  const [response, setResponse] = useState<OrdersApiResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let intervalId: number | null = null;

    const run = async () => {
      const controller = new AbortController();

      try {
        setIsLoading(true);

        const next = await fetchOrders(controller.signal);

        if (!active) {
          return;
        }

        setResponse(next);
        setError(null);
      } catch (caught) {
        if (!active) {
          return;
        }

        const message = caught instanceof Error ? caught.message : "Unknown request failure";
        setError(message);
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    };

    void run();
    intervalId = window.setInterval(() => {
      void run();
    }, POLL_MS);

    return () => {
      active = false;
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
    };
  }, []);

  const orders = useMemo(() => normalizeOrders(response?.orders ?? []), [response]);
  const buckets = useMemo(() => buildOrderBuckets(orders), [orders]);

  const uniqueOwners = new Set(orders.map((order) => order.owner).filter(Boolean)).size;
  const uniqueAssets = new Set(orders.flatMap((order) => order.destinationTokens)).size;
  const hostSideCount = orders.filter((order) => order.destinationChains.includes(3151908)).length;
  const rollupSideCount = orders.filter((order) => order.destinationChains.includes(88888)).length;
  const depthScore = orders.reduce((total, order) => total + order.requestedAmountScore, 0n);

  return (
    <div className="page-shell">
      <div className="page-backdrop" aria-hidden="true" />

      <header className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Scroll Rack</p>
          <h1>Live Signet orderflow, rendered like a ledger instead of a log dump.</h1>
          <p className="hero-description">
            Scroll Rack watches the Parmigiana orders cache, summarizes the active orderbook, and exposes every cached
            order in a sortable inspection table.
          </p>
        </div>

        <div className="hero-status">
          <div className="status-panel">
            <div className="status-line">
              <span>Cache source</span>
              <strong>{response?.source ?? "Connecting…"}</strong>
            </div>
            <div className="status-line">
              <span>Last refresh</span>
              <strong>{response ? formatTimestamp(response.fetchedAt) : "Pending"}</strong>
            </div>
            <div className="status-line">
              <span>Poll interval</span>
              <strong>15s</strong>
            </div>
            <div className={`status-banner ${error ? "status-banner-error" : "status-banner-ok"}`}>
              {error ? `Proxy error: ${error}` : isLoading ? "Loading live cache…" : "Proxy healthy"}
            </div>
          </div>
        </div>
      </header>

      <section className="metrics-grid">
        <MetricCard label="Cached Orders" value={String(orders.length)} detail="Live orders currently visible from the public cache." />
        <MetricCard label="Unique Owners" value={String(uniqueOwners)} detail="Distinct signer addresses represented in cache." />
        <MetricCard label="Requested Assets" value={String(uniqueAssets)} detail="Unique destination token addresses requested by outputs." />
        <MetricCard
          label="Host vs Rollup"
          value={`${hostSideCount}:${rollupSideCount}`}
          detail="Order count split across Parmigiana host and rollup destinations."
        />
      </section>

      <section className="insight-strip">
        <div>
          <p className="eyebrow">Cache Readout</p>
          <h2>{orders.length === 0 ? "Zero-state, but live." : "Depth snapshot from current cache."}</h2>
          <p>
            Total requested score: <strong>{formatBigIntCompact(depthScore)}</strong>. This is a raw aggregate of output
            amounts grouped without decimal normalization, useful for relative depth rather than pricing.
          </p>
        </div>
        <div className="insight-note">
          The Signet docs describe orders as Permit2-backed user intents. Scroll Rack surfaces the cache as-is, while
          keeping a raw JSON drawer available for schema drift.
        </div>
      </section>

      <OrderbookDepthChart buckets={buckets} />
      <OrdersTable orders={orders} />
    </div>
  );
}
