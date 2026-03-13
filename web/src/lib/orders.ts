import type { ApiOrder, ApiOrderOutput, NormalizedOrder, NormalizedOrderOutput, OrderBucket } from "../types";
import {
  formatChainLabel,
  formatTokenAmount,
  formatTokenLabel,
  parseBigIntValue,
  scaleAmountToScore,
  secondsUntil,
  toEpochMs,
} from "./format";
import { getTokenMetadata } from "./metadata";

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) {
    return value;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.length > 0) {
    const numeric = value.startsWith("0x") ? Number.parseInt(value, 16) : Number.parseInt(value, 10);
    return Number.isFinite(numeric) ? numeric : null;
  }

  return null;
}

function firstString(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const parts = key.split(".");
    let current: unknown = record;
    let found = true;

    for (const part of parts) {
      const currentRecord = asRecord(current);
      if (!currentRecord || !(part in currentRecord)) {
        found = false;
        break;
      }
      current = currentRecord[part];
    }

    if (!found) {
      continue;
    }

    const value = asString(current);
    if (value) {
      return value;
    }
  }

  return null;
}

function parseOutputs(source: Record<string, unknown>): ApiOrderOutput[] {
  const candidates = [source.outputs, asRecord(source.order)?.outputs, asRecord(source.signedOrder)?.outputs];

  for (const candidate of candidates) {
    const outputs = asArray(candidate).map((item) => {
      const record = asRecord(item);
      return {
        token: record ? asString(record.token) : null,
        amount: record ? asString(record.amount) : null,
        recipient: record ? asString(record.recipient) : null,
        chainId: record ? asNumber(record.chainId) : null,
      };
    });

    if (outputs.length > 0) {
      return outputs;
    }
  }

  return [];
}

function parsePermit(source: Record<string, unknown>): {
  nonce: string | null;
  deadline: string | null;
  permitted: Array<{ token: string | null; amount: string | null }>;
} {
  const permitSource =
    asRecord(source.permit) ??
    asRecord(asRecord(source.permit2)?.permit) ??
    asRecord(asRecord(source.order)?.permit) ??
    asRecord(asRecord(source.signedOrder)?.permit);

  const permitted = asArray(permitSource?.permitted).map((item) => {
    const record = asRecord(item);
    return {
      token: record ? asString(record.token) : null,
      amount: record ? asString(record.amount) : null,
    };
  });

  return {
    nonce: permitSource ? asString(permitSource.nonce) : null,
    deadline: permitSource ? asString(permitSource.deadline) : null,
    permitted,
  };
}

function deriveStatus(deadline: string | null): "live" | "expired" | "unknown" {
  const seconds = secondsUntil(deadline);
  if (seconds === null) {
    return "unknown";
  }

  return seconds < 0 ? "expired" : "live";
}

function normalizeOutput(output: ApiOrderOutput): NormalizedOrderOutput {
  const token = asString(output.token);
  const amount = asString(output.amount);
  const amountRaw = parseBigIntValue(amount);
  const decimals = getTokenMetadata(token)?.decimals ?? 0;
  const chainId = asNumber(output.chainId);

  return {
    token,
    tokenLabel: formatTokenLabel(token),
    amount,
    amountRaw,
    amountNormalizedScore: scaleAmountToScore(amountRaw, decimals),
    amountDisplay: formatTokenAmount(amount, token),
    recipient: asString(output.recipient),
    chainId,
    chainLabel: formatChainLabel(chainId),
  };
}

function summarizeRequested(outputs: NormalizedOrderOutput[]): string {
  if (outputs.length === 0) {
    return "No requested outputs";
  }

  return outputs.map((output) => output.amountDisplay).join(" | ");
}

export function normalizeOrders(rawOrders: ApiOrder[]): NormalizedOrder[] {
  return rawOrders.map((raw, index) => {
    const permit = parsePermit(raw);
    const outputs = parseOutputs(raw).map(normalizeOutput);
    const owner = firstString(raw, ["owner", "permit2.owner", "order.owner", "signedOrder.owner"]);
    const signature = firstString(raw, ["signature", "permit2.signature", "order.signature"]);
    const createdAt = firstString(raw, ["createdAt", "insertedAt", "timestamp", "submittedAt"]);
    const updatedAt = firstString(raw, ["updatedAt", "modifiedAt"]);
    const id = firstString(raw, ["id", "orderId", "hash", "orderHash"]) ?? signature ?? `${owner ?? "order"}-${index}`;

    const requestedAmountScore = outputs.reduce((total, output) => {
      return total + output.amountNormalizedScore;
    }, 0n);

    const destinationChains = Array.from(
      new Set(outputs.map((output) => output.chainId).filter((value): value is number => value !== null)),
    );

    const destinationTokens = Array.from(
      new Set(outputs.map((output) => output.token).filter((value): value is string => Boolean(value))),
    );

    const recipients = Array.from(
      new Set(outputs.map((output) => output.recipient).filter((value): value is string => Boolean(value))),
    );

    return {
      id,
      owner,
      signature,
      nonce: permit.nonce,
      deadline: permit.deadline,
      deadlineEpochMs: toEpochMs(permit.deadline),
      status: deriveStatus(permit.deadline),
      outputs,
      permitted: permit.permitted,
      destinationChains,
      destinationTokens,
      recipients,
      createdAt,
      updatedAt,
      outputCount: outputs.length,
      requestedAmountScore,
      requestedAmountDisplay: summarizeRequested(outputs),
      searchIndex: JSON.stringify(raw).toLowerCase(),
      raw,
    };
  });
}

export function buildOrderBuckets(orders: NormalizedOrder[]): OrderBucket[] {
  const buckets = new Map<
    string,
    {
      chainId: number | null;
      token: string | null;
      owners: Set<string>;
      orderIds: Set<string>;
      cumulativeRequested: bigint;
      cumulativeRequestedScore: bigint;
    }
  >();

  for (const order of orders) {
    for (const output of order.outputs) {
      const key = `${output.chainId ?? "unknown"}:${(output.token ?? "unknown").toLowerCase()}`;
      const existing = buckets.get(key) ?? {
        chainId: output.chainId,
        token: output.token,
        owners: new Set<string>(),
        orderIds: new Set<string>(),
        cumulativeRequested: 0n,
        cumulativeRequestedScore: 0n,
      };

      if (order.owner) {
        existing.owners.add(order.owner);
      }

      existing.orderIds.add(order.id);
      existing.cumulativeRequested += output.amountRaw;
      existing.cumulativeRequestedScore += output.amountNormalizedScore;
      buckets.set(key, existing);
    }
  }

  return [...buckets.entries()]
    .map(([key, bucket]) => ({
      key,
      chainId: bucket.chainId,
      chainLabel: formatChainLabel(bucket.chainId),
      token: bucket.token,
      tokenLabel: formatTokenLabel(bucket.token),
      orderCount: bucket.orderIds.size,
      ownerCount: bucket.owners.size,
      cumulativeRequested: bucket.cumulativeRequested,
      cumulativeRequestedScore: bucket.cumulativeRequestedScore,
      cumulativeRequestedDisplay: formatTokenAmount(bucket.cumulativeRequested.toString(), bucket.token),
    }))
    .sort((left, right) => {
      if (left.cumulativeRequestedScore === right.cumulativeRequestedScore) {
        return right.orderCount - left.orderCount;
      }

      return left.cumulativeRequestedScore > right.cumulativeRequestedScore ? -1 : 1;
    });
}
