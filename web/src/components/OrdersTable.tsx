import { Fragment, useMemo, useState } from "react";

import {
  formatAddress,
  formatBigIntCompact,
  formatChainLabel,
  formatDeadlineWindow,
  formatTimestamp,
  formatTokenLabel,
  shortenHex,
} from "../lib/format";
import type { NormalizedOrder } from "../types";

type SortKey = "owner" | "outputs" | "deadline" | "requested" | "status";
type SortDirection = "asc" | "desc";

type OrdersTableProps = {
  orders: NormalizedOrder[];
};

function compareValues(left: NormalizedOrder, right: NormalizedOrder, key: SortKey): number {
  switch (key) {
    case "owner":
      return (left.owner ?? "").localeCompare(right.owner ?? "");
    case "outputs":
      return left.outputCount - right.outputCount;
    case "deadline":
      return (left.deadline ?? "").localeCompare(right.deadline ?? "");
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

export function OrdersTable({ orders }: OrdersTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>("requested");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [tokenFilter, setTokenFilter] = useState("");
  const [recipientFilter, setRecipientFilter] = useState("");
  const [chainFilter, setChainFilter] = useState("all");
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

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
    const ownerNeedle = ownerFilter.trim().toLowerCase();
    const tokenNeedle = tokenFilter.trim().toLowerCase();
    const recipientNeedle = recipientFilter.trim().toLowerCase();

    return orders
      .filter((order) => {
        if (chainFilter !== "all" && !order.destinationChains.includes(Number(chainFilter))) {
          return false;
        }

        if (ownerNeedle && !(order.owner ?? "").toLowerCase().includes(ownerNeedle)) {
          return false;
        }

        if (
          tokenNeedle &&
          !order.destinationTokens.some((token) => (token ?? "").toLowerCase().includes(tokenNeedle))
        ) {
          return false;
        }

        if (
          recipientNeedle &&
          !order.recipients.some((recipient) => (recipient ?? "").toLowerCase().includes(recipientNeedle))
        ) {
          return false;
        }

        return true;
      })
      .sort((left, right) => {
        const comparison = compareValues(left, right, sortKey);
        return sortDirection === "asc" ? comparison : comparison * -1;
      });
  }, [chainFilter, orders, ownerFilter, recipientFilter, sortDirection, sortKey, tokenFilter]);

  function toggleSort(nextKey: SortKey) {
    if (sortKey === nextKey) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }

    setSortKey(nextKey);
    setSortDirection(nextKey === "owner" ? "asc" : "desc");
  }

  return (
    <section className="table-section">
      <div className="section-header">
        <div>
          <p className="eyebrow">Detailed Orderbook</p>
          <h2>Sortable cache view</h2>
        </div>
        <div className="table-count">{filteredOrders.length} visible</div>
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
      </div>

      <div className="table-shell">
        <table className="orders-table">
          <thead>
            <tr>
              <th>
                <button type="button" onClick={() => toggleSort("owner")}>
                  Owner
                </button>
              </th>
              <th>
                <button type="button" onClick={() => toggleSort("outputs")}>
                  Outputs
                </button>
              </th>
              <th>Requested Assets</th>
              <th>Destination</th>
              <th>
                <button type="button" onClick={() => toggleSort("deadline")}>
                  Deadline
                </button>
              </th>
              <th>Nonce</th>
              <th>
                <button type="button" onClick={() => toggleSort("requested")}>
                  Depth
                </button>
              </th>
              <th>
                <button type="button" onClick={() => toggleSort("status")}>
                  Status
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredOrders.map((order) => {
              const expanded = expandedOrderId === order.id;

              return (
                <Fragment key={order.id}>
                  <tr
                    className="table-row"
                    onClick={() => setExpandedOrderId(expanded ? null : order.id)}
                  >
                    <td>
                      <div className="owner-cell">
                        <div>{formatAddress(order.owner)}</div>
                        <span>{shortenHex(order.signature, 5, 4)}</span>
                      </div>
                    </td>
                    <td>{order.outputCount}</td>
                    <td>
                      <div className="asset-pill-list">
                        {order.outputs.length === 0 ? (
                          <span className="asset-pill muted">No outputs</span>
                        ) : (
                          order.outputs.slice(0, 3).map((output, index) => (
                            <span className="asset-pill" key={`${order.id}-asset-${index}`}>
                              {formatTokenLabel(output.token)} {formatBigIntCompact(BigInt(output.amount ?? "0"))}
                            </span>
                          ))
                        )}
                        {order.outputs.length > 3 ? <span className="asset-pill muted">+{order.outputs.length - 3}</span> : null}
                      </div>
                    </td>
                    <td>
                      <div className="destination-list">
                        {order.destinationChains.length === 0
                          ? "Unknown"
                          : order.destinationChains.map((chainId) => formatChainLabel(chainId)).join(", ")}
                      </div>
                    </td>
                    <td>
                      <div className="deadline-cell">
                        <div>{formatDeadlineWindow(order.deadline)}</div>
                        <span>{formatTimestamp(order.deadline)}</span>
                      </div>
                    </td>
                    <td>{order.nonce ?? "Unknown"}</td>
                    <td>{formatBigIntCompact(order.requestedAmountScore)}</td>
                    <td>
                      <span className={`status-pill status-${order.status}`}>{order.status}</span>
                    </td>
                  </tr>
                  {expanded ? (
                    <tr className="expanded-row">
                      <td colSpan={8}>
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
            No orders match the current filters. Adjust the search fields or wait for new cache entries.
          </div>
        ) : null}
      </div>
    </section>
  );
}
