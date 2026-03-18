import type { OrderBucket } from "../types";

type OrderbookDepthChartProps = {
  buckets: OrderBucket[];
};

function tokenTone(index: number): string {
  const tones = ["#8f6f42", "#b5864c", "#6e5440", "#c8a26c", "#927250"];
  return tones[index % tones.length];
}

function formatBucketDelta(delta: number): string {
  if (delta === 0) {
    return "flat";
  }

  return `${delta > 0 ? "+" : ""}${delta} orders`;
}

export function OrderbookDepthChart({ buckets }: OrderbookDepthChartProps) {
  if (buckets.length === 0) {
    return (
      <section className="chart-shell empty-chart">
        <div className="empty-chart-grid" aria-hidden="true" />
        <div className="empty-chart-copy">
          <p className="eyebrow">Orderbook Analysis</p>
          <h2>No live orders in cache</h2>
          <p>
            The public Parmigiana orders cache is reachable, but it currently reports zero orders. Scroll
            Rack keeps the zero-state visible instead of inventing market depth.
          </p>
        </div>
      </section>
    );
  }

  const visibleBuckets = buckets.slice(0, 8);
  const max = visibleBuckets.reduce((currentMax, bucket) => {
    return bucket.cumulativeRequestedScore > currentMax ? bucket.cumulativeRequestedScore : currentMax;
  }, 1n);

  const width = 760;
  const height = 260;
  const chartPadding = 32;
  const chartHeight = height - chartPadding * 2;
  const chartWidth = width - chartPadding * 2;
  const step = chartWidth / visibleBuckets.length;

  const points = visibleBuckets
    .map((bucket, index) => {
      const x = chartPadding + step * index + step / 2;
      const ratio = Number((bucket.cumulativeRequestedScore * 1000n) / max) / 1000;
      const y = chartPadding + chartHeight - chartHeight * Math.max(ratio, 0.04);
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <section className="chart-shell">
      <div className="chart-copy">
        <p className="eyebrow">Orderbook Analysis</p>
        <h2>Requested depth by destination bucket</h2>
        <p>
          Buckets aggregate requested output amounts across cached signed orders, grouped by destination
          chain and token.
        </p>
      </div>

      <div className="chart-board">
        <svg className="depth-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Orderbook depth chart">
          <defs>
            <linearGradient id="depth-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#b5864c" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#b5864c" stopOpacity="0.08" />
            </linearGradient>
          </defs>

          {[0, 1, 2, 3].map((line) => {
            const y = chartPadding + (chartHeight / 3) * line;
            return <line key={y} x1={chartPadding} y1={y} x2={width - chartPadding} y2={y} className="chart-grid-line" />;
          })}

          {visibleBuckets.map((bucket, index) => {
            const ratio = Number((bucket.cumulativeRequestedScore * 1000n) / max) / 1000;
            const barHeight = chartHeight * Math.max(ratio, 0.04);
            const x = chartPadding + step * index + step * 0.16;
            const y = chartPadding + chartHeight - barHeight;
            const barWidth = step * 0.68;

            return (
              <g key={bucket.key}>
                <rect x={x} y={y} width={barWidth} height={barHeight} rx="10" fill={tokenTone(index)} opacity="0.74" />
                <text x={x + barWidth / 2} y={height - 18} textAnchor="middle" className="chart-label">
                  {bucket.tokenLabel}
                </text>
              </g>
            );
          })}

          <polyline fill="none" stroke="#2d2926" strokeWidth="2.4" points={points} />
          <polygon
            fill="url(#depth-fill)"
            points={`${chartPadding},${height - chartPadding} ${points} ${width - chartPadding},${height - chartPadding}`}
          />
        </svg>

        <div className="bucket-ledger">
          {visibleBuckets.map((bucket, index) => (
            <div className="bucket-row" key={bucket.key}>
              <div className="bucket-index">{String(index + 1).padStart(2, "0")}</div>
              <div className="bucket-copy">
                <div className="bucket-title">
                  <span>{bucket.tokenLabel}</span>
                  <span>{bucket.chainLabel}</span>
                </div>
                <div className="bucket-meta">
                  <span>{bucket.orderCount} orders</span>
                  <span>{bucket.ownerCount} owners</span>
                  <span className={`bucket-delta bucket-delta-${bucket.changeState}`}>
                    {bucket.changeState === "new" ? "new bucket" : formatBucketDelta(bucket.deltaOrderCount)}
                  </span>
                </div>
              </div>
              <div className="bucket-value">{bucket.cumulativeRequestedDisplay}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
