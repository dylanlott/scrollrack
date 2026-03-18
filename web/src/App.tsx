import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import { MetricCard } from "./components/MetricCard";
import { OrderbookDepthChart } from "./components/OrderbookDepthChart";
import { OrdersTable } from "./components/OrdersTable";
import { fetchOrders } from "./lib/api";
import { formatAddress, formatDeadlineWindow, formatPercent, formatTimestamp } from "./lib/format";
import { annotateBucketChanges, annotateOrderChanges, buildOrderBuckets, normalizeOrders } from "./lib/orders";
import type { OrderBucket, OrdersApiResponse } from "./types";

const DEFAULT_POLL_MS = 1_000;
const configuredPollMs = Number(import.meta.env.VITE_ORDERS_POLL_MS ?? DEFAULT_POLL_MS);
const POLL_MS = Number.isFinite(configuredPollMs) ? Math.max(configuredPollMs, 0) : DEFAULT_POLL_MS;

export function App() {
  const [response, setResponse] = useState<OrdersApiResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSuccessfulAt, setLastSuccessfulAt] = useState<string | null>(null);
  const [lastAttemptAt, setLastAttemptAt] = useState<string | null>(null);
  const previousOrdersRef = useRef<ReturnType<typeof normalizeOrders>>([]);
  const previousBucketsRef = useRef<OrderBucket[]>([]);
  const hasBaselineRef = useRef(false);

  const refreshOrders = useEffectEvent(async (reason: "initial" | "poll" | "manual") => {
    const controller = new AbortController();

    try {
      if (reason === "initial") {
        setLastAttemptAt(new Date().toISOString());
        setIsLoading(true);
      } else if (reason === "manual") {
        setLastAttemptAt(new Date().toISOString());
        setIsRefreshing(true);
      }

      const next = await fetchOrders(controller.signal);
      setResponse((current) => (current?.fetchedAt === next.fetchedAt ? current : next));
      setLastSuccessfulAt((current) => (current === next.fetchedAt ? current : next.fetchedAt));
      setError(null);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Unknown request failure";
      setError(message);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  });

  useEffect(() => {
    void refreshOrders("initial");
    if (POLL_MS <= 0) {
      return;
    }

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshOrders("poll");
      }
    }, POLL_MS);

    const handleVisibilityChange = () => {
      const lastSuccessAge = lastSuccessfulAt ? Date.now() - new Date(lastSuccessfulAt).getTime() : Number.POSITIVE_INFINITY;
      if (document.visibilityState === "visible" && lastSuccessAge >= POLL_MS) {
        void refreshOrders("poll");
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [lastSuccessfulAt, refreshOrders]);

  const orders = useMemo(() => normalizeOrders(response?.orders ?? []), [response]);
  const { annotatedOrders, buckets, changeSummary } = useMemo(() => {
    const nextBuckets = buildOrderBuckets(orders);
    const orderChanges = annotateOrderChanges(previousOrdersRef.current, orders, hasBaselineRef.current);
    const bucketChanges = annotateBucketChanges(previousBucketsRef.current, nextBuckets, hasBaselineRef.current);

    return {
      annotatedOrders: orderChanges.orders,
      buckets: bucketChanges,
      changeSummary: orderChanges.summary,
    };
  }, [orders]);

  useEffect(() => {
    previousOrdersRef.current = orders;
    previousBucketsRef.current = buildOrderBuckets(orders);
    hasBaselineRef.current = response !== null;
  }, [orders, response]);

  const uniqueOwners = new Set(annotatedOrders.map((order) => order.owner).filter(Boolean)).size;
  const uniqueAssets = new Set(annotatedOrders.flatMap((order) => order.destinationTokens)).size;
  const hostSideCount = annotatedOrders.filter((order) => order.destinationChains.includes(3151908)).length;
  const rollupSideCount = annotatedOrders.filter((order) => order.destinationChains.includes(88888)).length;
  const hostShare = annotatedOrders.length > 0 ? hostSideCount / annotatedOrders.length : 0;
  const isStale =
    Boolean(error && lastSuccessfulAt) &&
    Date.now() - new Date(lastSuccessfulAt ?? 0).getTime() > POLL_MS * 2;
  const pollLabel = POLL_MS <= 0 ? "Manual only" : `${Math.round(POLL_MS / 1000)}s`;
  const changedBucketCount = buckets.filter((bucket) => bucket.changeState !== "unchanged").length;
  const priorityCount = annotatedOrders.filter((order) => order.urgencyFlags.includes("priority")).length;
  const expiringSoonCount = annotatedOrders.filter((order) => order.urgencyFlags.includes("expiring-soon")).length;
  const actionableOrders = useMemo(() => {
    return [...annotatedOrders]
      .filter((order) => order.status !== "expired")
      .sort((left, right) => {
        if (left.fillabilityScore !== right.fillabilityScore) {
          return right.fillabilityScore - left.fillabilityScore;
        }

        return (left.deadlineEpochMs ?? Number.MAX_SAFE_INTEGER) - (right.deadlineEpochMs ?? Number.MAX_SAFE_INTEGER);
      })
      .slice(0, 3);
  }, [annotatedOrders]);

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
              <strong>{lastSuccessfulAt ? formatTimestamp(lastSuccessfulAt) : "Pending"}</strong>
            </div>
            <div className="status-line">
              <span>Poll interval</span>
              <strong>{pollLabel}</strong>
            </div>
            <div className="status-line">
              <span>Cursor</span>
              <strong>{response?.nextCursor?.id ?? "End of visible page"}</strong>
            </div>
            <button className="refresh-button" type="button" onClick={() => void refreshOrders("manual")}>
              {isRefreshing ? "Refreshing…" : "Refresh now"}
            </button>
            <div
              className={`status-banner ${
                error ? "status-banner-error" : isStale ? "status-banner-stale" : "status-banner-ok"
              }`}
            >
              {error
                ? `Proxy error: ${error}`
                : isLoading
                  ? "Loading live cache…"
                  : isRefreshing
                    ? "Refreshing live cache…"
                    : POLL_MS <= 0
                      ? "Manual refresh mode"
                      : "Proxy healthy"}
            </div>
            {lastAttemptAt ? <div className="status-meta">Last attempt: {formatTimestamp(lastAttemptAt)}</div> : null}
            {isStale ? <div className="status-meta">Displaying stale but last-known-good data.</div> : null}
          </div>
        </div>
      </header>

      <section className="metrics-grid">
        <MetricCard
          label="Cached Orders"
          value={String(annotatedOrders.length)}
          detail="Live orders currently visible from the public cache."
        />
        <MetricCard
          label="Unique Owners"
          value={String(uniqueOwners)}
          detail="Distinct signer addresses represented in cache."
        />
        <MetricCard
          label="Requested Assets"
          value={String(uniqueAssets)}
          detail="Unique destination token addresses requested by outputs."
        />
        <MetricCard
          label="Host vs Rollup"
          value={`${hostSideCount}:${rollupSideCount}`}
          detail="Order count split across Parmigiana host and rollup destinations."
        />
      </section>

      <section className="session-summary">
        <div>
          <p className="eyebrow">Refresh Deltas</p>
          <h2>{response ? "What changed since the previous cache snapshot" : "Waiting for baseline snapshot"}</h2>
        </div>
        <div className="session-summary-grid">
          <div className="session-chip session-chip-new">
            <span>New</span>
            <strong>{changeSummary.newOrders}</strong>
          </div>
          <div className="session-chip session-chip-updated">
            <span>Updated</span>
            <strong>{changeSummary.updatedOrders}</strong>
          </div>
          <div className="session-chip">
            <span>Unchanged</span>
            <strong>{changeSummary.unchangedOrders}</strong>
          </div>
          <div className="session-chip session-chip-gone">
            <span>Gone</span>
            <strong>{changeSummary.goneOrders}</strong>
          </div>
          <div className="session-chip">
            <span>Changed Buckets</span>
            <strong>{changedBucketCount}</strong>
          </div>
        </div>
      </section>

      <section className="insight-strip">
        <div>
          <p className="eyebrow">Cache Readout</p>
          <h2>{annotatedOrders.length === 0 ? "Zero-state, but live." : "Depth snapshot from current cache."}</h2>
          <p>
            Requested amounts are decimal-normalized per token before ranking buckets and sorting orders. Cross-asset
            comparisons are still directional rather than price-aware, so Scroll Rack surfaces token-level buckets and
            human-readable amount strings instead of pretending there is one canonical notional.
          </p>
        </div>
        <div className="insight-note">
          <strong>{formatPercent(hostShare)}</strong> of visible orders target the Parmigiana host side. The proxy also
          passes through the upstream cursor so the next page boundary is observable even before pagination UI lands.
        </div>
      </section>

      <section className="triage-strip">
        <div className="triage-copy">
          <p className="eyebrow">Triage</p>
          <h2>Most actionable orders right now</h2>
          <p>
            Fillability is a heuristic based on freshness, deadline proximity, requested complexity, familiar assets,
            and normalized size. It is intentionally opinionated and directional rather than pretending to be an
            execution guarantee.
          </p>
          <div className="triage-meta">
            <span>{priorityCount} priority orders</span>
            <span>{expiringSoonCount} expiring soon</span>
          </div>
        </div>
        <div className="actionable-list">
          {actionableOrders.length === 0 ? (
            <div className="actionable-card actionable-card-empty">
              No currently actionable live orders. Wait for new cache entries or refresh the snapshot.
            </div>
          ) : (
            actionableOrders.map((order) => (
              <article className="actionable-card" key={order.id}>
                <div className="actionable-card-topline">
                  <strong>{formatAddress(order.owner)}</strong>
                  <span className={`signal-pill signal-pill-${order.fillabilityTier}`}>
                    {order.fillabilityTier} {order.fillabilityScore}
                  </span>
                </div>
                <p>{order.requestedAmountDisplay}</p>
                <div className="actionable-meta">
                  <span>{formatDeadlineWindow(order.deadline)}</span>
                  <span>{order.destinationChains.length > 0 ? `${order.destinationChains.length} destination chains` : "Unknown route"}</span>
                </div>
                <div className="signal-pill-row">
                  {order.urgencyFlags.length === 0 ? (
                    <span className="signal-pill signal-pill-neutral">steady</span>
                  ) : (
                    order.urgencyFlags.map((flag) => (
                      <span className={`signal-pill signal-pill-${flag}`} key={`${order.id}-${flag}`}>
                        {flag}
                      </span>
                    ))
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      </section>

      <OrderbookDepthChart buckets={buckets} />
      <OrdersTable nextCursorId={response?.nextCursor?.id ?? null} orders={annotatedOrders} />
    </div>
  );
}
