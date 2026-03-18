import { Fragment, useDeferredValue, useMemo, useState } from "react";

import {
  formatAddress,
  formatChainLabel,
  formatCsvCell,
  formatDeadlineWindow,
  formatTimestamp,
  shortenHex,
} from "../lib/format";
import type { NormalizedOrder } from "../types";

type SortKey = "owner" | "outputs" | "deadline" | "requested" | "status";
type SortDirection = "asc" | "desc";

type OrdersTableProps = {
  orders: NormalizedOrder[];
  nextCursorId: string | null;
};

function compareValues(left: NormalizedOrder, right: NormalizedOrder, key: SortKey): number {
  switch (key) {
    case "owner":
      return (left.owner ?? "").localeCompare(right.owner ?? "");
    case "outputs":
      return left.outputCount - right.outputCount;
    case "deadline":
      return (left.deadlineEpochMs ?? Number.MAX_SAFE_INTEGER) - (right.deadlineEpochMs ?? Number.MAX_SAFE_INTEGER);
    case "requested":
      return left.requestedAmountScore === right.requestedAmountScore
        ? 0
        : left.requestedAmountScore > right.requestedAmountScore
          ? 1
          : -1;
    case "status":
      return left.status.localeCompare(right.status);
  }
}

export function OrdersTable({ orders, nextCursorId }: OrdersTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>("requested");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [tokenFilter, setTokenFilter] = useState("");
  const [recipientFilter, setRecipientFilter] = useState("");
  const [rawSearchFilter, setRawSearchFilter] = useState("");
  const [chainFilter, setChainFilter] = useState("all");
  const [changeFilter, setChangeFilter] = useState("all");
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [visibleColumns, setVisibleColumns] = useState({
    owner: true,
    outputs: true,
    requested: true,
    destination: true,
    deadline: true,
    nonce: true,
    depth: true,
    status: true,
  });

  const deferredOwner = useDeferredValue(ownerFilter);
  const deferredToken = useDeferredValue(tokenFilter);
  const deferredRecipient = useDeferredValue(recipientFilter);
  const deferredRawSearch = useDeferredValue(rawSearchFilter);

  const uniqueChains = useMemo(() => {
    const chains = new Set<number>();
    for (const order of orders) {
      for (const chain of order.destinationChains) {
        chains.add(chain);
      }
    }
    return [...chains].sort((left, right) => left - right);
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const ownerNeedle = deferredOwner.trim().toLowerCase();
    const tokenNeedle = deferredToken.trim().toLowerCase();
    const recipientNeedle = deferredRecipient.trim().toLowerCase();
    const rawNeedle = deferredRawSearch.trim().toLowerCase();

    return orders
      .filter((order) => {
        if (chainFilter !== "all" && !order.destinationChains.includes(Number(chainFilter))) {
          return false;
        }

        if (changeFilter !== "all" && order.changeState !== changeFilter) {
          return false;
        }

        if (ownerNeedle && !(order.owner ?? "").toLowerCase().includes(ownerNeedle)) {
          return false;
        }

        if (
          tokenNeedle &&
          !order.outputs.some(
            (output) =>
              output.tokenLabel.toLowerCase().includes(tokenNeedle) ||
              (output.token ?? "").toLowerCase().includes(tokenNeedle),
          )
        ) {
          return false;
        }

        if (
          recipientNeedle &&
          !order.recipients.some((recipient) => (recipient ?? "").toLowerCase().includes(recipientNeedle))
        ) {
          return false;
        }

        if (rawNeedle && !order.searchIndex.includes(rawNeedle)) {
          return false;
        }

        return true;
      })
      .sort((left, right) => {
        const comparison = compareValues(left, right, sortKey);
        return sortDirection === "asc" ? comparison : comparison * -1;
      });
  }, [chainFilter, changeFilter, deferredOwner, deferredRawSearch, deferredRecipient, deferredToken, orders, sortDirection, sortKey]);

  const visibleColumnCount = Object.values(visibleColumns).filter(Boolean).length;

  function toggleSort(nextKey: SortKey) {
    if (sortKey === nextKey) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }

    setSortKey(nextKey);
    setSortDirection(nextKey === "owner" ? "asc" : "desc");
  }

  function toggleColumn(column: keyof typeof visibleColumns) {
    setVisibleColumns((current) => ({
      ...current,
      [column]: !current[column],
    }));
  }

  function exportCsv() {
    const rows = [
      [
        "owner",
        "signature",
        "outputs",
        "requested",
        "destinationChains",
        "deadline",
        "nonce",
        "changeState",
        "changedFields",
        "status",
      ],
      ...filteredOrders.map((order) => [
        order.owner ?? "",
        order.signature ?? "",
        String(order.outputCount),
        order.requestedAmountDisplay,
        order.destinationChains.map((chainId) => formatChainLabel(chainId)).join(" | "),
        order.deadline ?? "",
        order.nonce ?? "",
        order.changeState,
        order.changedFields.join(" | "),
        order.status,
      ]),
    ];

    const csv = rows.map((row) => row.map((cell) => formatCsvCell(cell)).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "scroll-rack-orders.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="table-section">
      <div className="section-header">
        <div>
          <p className="eyebrow">Detailed Orderbook</p>
          <h2>Sortable cache view</h2>
        </div>
        <div className="table-actions">
          <div className="table-count">{filteredOrders.length} visible</div>
          <button className="table-action-button" type="button" onClick={exportCsv}>
            Export CSV
          </button>
        </div>
      </div>

      <div className="filters">
        <label>
          <span>Owner</span>
          <input value={ownerFilter} onChange={(event) => setOwnerFilter(event.target.value)} placeholder="0xabc…" />
        </label>
        <label>
          <span>Token</span>
          <input value={tokenFilter} onChange={(event) => setTokenFilter(event.target.value)} placeholder="WETH or 0x…" />
        </label>
        <label>
          <span>Recipient</span>
          <input
            value={recipientFilter}
            onChange={(event) => setRecipientFilter(event.target.value)}
            placeholder="Destination address"
          />
        </label>
        <label>
          <span>Raw search</span>
          <input
            value={rawSearchFilter}
            onChange={(event) => setRawSearchFilter(event.target.value)}
            placeholder="signature, nonce, JSON field…"
          />
        </label>
        <label>
          <span>Chain</span>
          <select value={chainFilter} onChange={(event) => setChainFilter(event.target.value)}>
            <option value="all">All chains</option>
            {uniqueChains.map((chainId) => (
              <option key={chainId} value={chainId}>
                {formatChainLabel(chainId)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Change</span>
          <select value={changeFilter} onChange={(event) => setChangeFilter(event.target.value)}>
            <option value="all">All change states</option>
            <option value="new">New</option>
            <option value="updated">Updated</option>
            <option value="unchanged">Unchanged</option>
          </select>
        </label>
      </div>

      <div className="table-toolbar">
        <details className="column-picker">
          <summary>Visible columns</summary>
          <div className="column-picker-grid">
            {Object.entries(visibleColumns).map(([column, enabled]) => (
              <label key={column} className="column-toggle">
                <input
                  checked={enabled}
                  onChange={() => toggleColumn(column as keyof typeof visibleColumns)}
                  type="checkbox"
                />
                <span>{column}</span>
              </label>
            ))}
          </div>
        </details>
        {nextCursorId ? <div className="cursor-pill">Next cursor: {shortenHex(nextCursorId, 6, 6)}</div> : null}
      </div>

      <div className="table-shell">
        <table className="orders-table">
          <thead>
            <tr>
              {visibleColumns.owner ? (
                <th>
                  <button type="button" onClick={() => toggleSort("owner")}>
                    Owner
                  </button>
                </th>
              ) : null}
              {visibleColumns.outputs ? (
                <th>
                  <button type="button" onClick={() => toggleSort("outputs")}>
                    Outputs
                  </button>
                </th>
              ) : null}
              {visibleColumns.requested ? <th>Requested Assets</th> : null}
              {visibleColumns.destination ? <th>Destination</th> : null}
              {visibleColumns.deadline ? (
                <th>
                  <button type="button" onClick={() => toggleSort("deadline")}>
                    Deadline
                  </button>
                </th>
              ) : null}
              {visibleColumns.nonce ? <th>Nonce</th> : null}
              {visibleColumns.depth ? (
                <th>
                  <button type="button" onClick={() => toggleSort("requested")}>
                    Depth
                  </button>
                </th>
              ) : null}
              {visibleColumns.status ? (
                <th>
                  <button type="button" onClick={() => toggleSort("status")}>
                    Status
                  </button>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {filteredOrders.map((order) => {
              const expanded = expandedOrderId === order.id;

              return (
                <Fragment key={order.id}>
                  <tr
                    className={`table-row table-row-${order.changeState}`}
                    onClick={() => setExpandedOrderId(expanded ? null : order.id)}
                  >
                    {visibleColumns.owner ? (
                      <td>
                        <div className="owner-cell">
                          <div className="owner-cell-title">
                            <span className={`change-pill change-pill-${order.changeState}`}>{order.changeState}</span>
                            <strong>{formatAddress(order.owner)}</strong>
                          </div>
                          <span>{shortenHex(order.signature, 5, 4)}</span>
                        </div>
                      </td>
                    ) : null}
                    {visibleColumns.outputs ? <td>{order.outputCount}</td> : null}
                    {visibleColumns.requested ? (
                      <td>
                        <div className="asset-pill-list">
                          {order.outputs.length === 0 ? (
                            <span className="asset-pill muted">No outputs</span>
                          ) : (
                            order.outputs.slice(0, 3).map((output, index) => (
                              <span className="asset-pill" key={`${order.id}-asset-${index}`}>
                                {output.amountDisplay}
                              </span>
                            ))
                          )}
                          {order.outputs.length > 3 ? (
                            <span className="asset-pill muted">+{order.outputs.length - 3}</span>
                          ) : null}
                        </div>
                      </td>
                    ) : null}
                    {visibleColumns.destination ? (
                      <td>
                        <div className="destination-list">
                          {order.destinationChains.length === 0
                            ? "Unknown"
                            : order.destinationChains.map((chainId) => formatChainLabel(chainId)).join(", ")}
                        </div>
                      </td>
                    ) : null}
                    {visibleColumns.deadline ? (
                      <td>
                        <div className="deadline-cell">
                          <div>{formatDeadlineWindow(order.deadline)}</div>
                          <span>{formatTimestamp(order.deadline)}</span>
                        </div>
                      </td>
                    ) : null}
                    {visibleColumns.nonce ? <td>{order.nonce ?? "Unknown"}</td> : null}
                    {visibleColumns.depth ? <td>{order.requestedAmountDisplay}</td> : null}
                    {visibleColumns.status ? (
                      <td>
                        <div className="status-stack">
                          <span className={`status-pill status-${order.status}`}>{order.status}</span>
                          <span className={`signal-pill signal-pill-${order.fillabilityTier}`}>
                            {order.fillabilityTier} {order.fillabilityScore}
                          </span>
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
                        </div>
                      </td>
                    ) : null}
                  </tr>
                  {expanded ? (
                    <tr className="expanded-row">
                      <td colSpan={Math.max(visibleColumnCount, 1)}>
                        <div className="expanded-shell">
                          <div className="expanded-meta">
                            <div>
                              <span>Created</span>
                              <strong>{formatTimestamp(order.createdAt)}</strong>
                            </div>
                            <div>
                              <span>Updated</span>
                              <strong>{formatTimestamp(order.updatedAt)}</strong>
                            </div>
                            <div>
                              <span>Recipients</span>
                              <strong>
                                {order.recipients.length > 0
                                  ? order.recipients.map((recipient) => formatAddress(recipient)).join(", ")
                                  : "Unknown"}
                              </strong>
                            </div>
                            <div>
                              <span>Requested mix</span>
                              <strong>{order.requestedAmountDisplay}</strong>
                            </div>
                            <div>
                              <span>Changed fields</span>
                              <strong>{order.changedFields.length > 0 ? order.changedFields.join(", ") : "No diff"}</strong>
                            </div>
                            <div>
                              <span>Fillability</span>
                              <strong>{`${order.fillabilityTier} ${order.fillabilityScore}`}</strong>
                            </div>
                          </div>
                          <pre>{JSON.stringify(order.raw, null, 2)}</pre>
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>

        {filteredOrders.length === 0 ? (
          <div className="table-empty">
            No orders match the current filters. Adjust the search, change-state, or chain filters and try again.
          </div>
        ) : null}
      </div>
    </section>
  );
}
