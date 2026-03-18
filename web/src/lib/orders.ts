import type {
  ApiOrder,
  ApiOrderOutput,
  NormalizedOrder,
  NormalizedOrderOutput,
  OrderBucket,
  OrderChangeSummary,
} from "../types";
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

function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

function deriveAgeSeconds(createdAt: string | null, updatedAt: string | null): number | null {
  const source = updatedAt ?? createdAt;
  if (!source) {
    return null;
  }

  const epochMs = toEpochMs(source);
  if (epochMs === null) {
    return null;
  }

  return Math.max(0, Math.floor((Date.now() - epochMs) / 1000));
}

function deriveFillability(
  outputs: NormalizedOrderOutput[],
  status: NormalizedOrder["status"],
  deadline: string | null,
  ageSeconds: number | null,
  requestedAmountScore: bigint,
): Pick<NormalizedOrder, "fillabilityScore" | "fillabilityTier" | "urgencyFlags"> {
  let score = 0;

  if (status === "live") {
    score += 28;
  } else if (status === "unknown") {
    score += 12;
  }

  if (ageSeconds === null) {
    score += 6;
  } else if (ageSeconds <= 300) {
    score += 22;
  } else if (ageSeconds <= 1800) {
    score += 16;
  } else if (ageSeconds <= 14_400) {
    score += 8;
  } else {
    score += 2;
  }

  if (outputs.length === 1) {
    score += 14;
  } else if (outputs.length <= 2) {
    score += 9;
  } else if (outputs.length > 0) {
    score += 4;
  }

  const knownTokenCount = outputs.filter((output) => Boolean(getTokenMetadata(output.token))).length;
  if (knownTokenCount === outputs.length && outputs.length > 0) {
    score += 16;
  } else if (knownTokenCount > 0) {
    score += 10;
  } else {
    score += 4;
  }

  const knownChainCount = outputs.filter((output) => output.chainId === 3151908 || output.chainId === 88888).length;
  if (knownChainCount === outputs.length && outputs.length > 0) {
    score += 10;
  } else if (knownChainCount > 0) {
    score += 6;
  } else {
    score += 3;
  }

  if (requestedAmountScore <= 5_000_000n) {
    score += 10;
  } else if (requestedAmountScore <= 50_000_000n) {
    score += 6;
  } else if (requestedAmountScore > 0n) {
    score += 2;
  }

  const fillabilityScore = clampScore(score);
  const fillabilityTier: NormalizedOrder["fillabilityTier"] =
    fillabilityScore >= 70 ? "high" : fillabilityScore >= 45 ? "medium" : "low";
  const urgencyFlags: NormalizedOrder["urgencyFlags"] = [];
  const secondsRemaining = secondsUntil(deadline);

  if (fillabilityTier === "high") {
    urgencyFlags.push("priority");
  }

  if (secondsRemaining !== null && secondsRemaining >= 0 && secondsRemaining <= 300) {
    urgencyFlags.push("expiring-soon");
  }

  if (ageSeconds !== null && ageSeconds >= 21_600) {
    urgencyFlags.push("stale");
  }

  return {
    fillabilityScore,
    fillabilityTier,
    urgencyFlags,
  };
}

function serializeOutputs(outputs: NormalizedOrderOutput[]): string {
  return outputs
    .map((output) =>
      [
        output.token ?? "",
        output.amount ?? "",
        output.recipient ?? "",
        output.chainId ?? "",
      ].join(":"),
    )
    .join("|");
}

function serializePermitted(permitted: Array<{ token: string | null; amount: string | null }>): string {
  return permitted.map((entry) => [entry.token ?? "", entry.amount ?? ""].join(":")).join("|");
}

function deriveOrderFingerprint(order: NormalizedOrder): string {
  return [
    order.owner ?? "",
    order.signature ?? "",
    order.nonce ?? "",
    order.deadline ?? "",
    String(order.deadlineEpochMs ?? ""),
    order.status,
    order.createdAt ?? "",
    order.updatedAt ?? "",
    serializePermitted(order.permitted),
    serializeOutputs(order.outputs),
  ].join("::");
}

function deriveChangedFields(previous: NormalizedOrder, next: NormalizedOrder): string[] {
  const changedFields: string[] = [];

  if (previous.deadline !== next.deadline || previous.deadlineEpochMs !== next.deadlineEpochMs) {
    changedFields.push("deadline");
  }

  if (previous.status !== next.status) {
    changedFields.push("status");
  }

  if (previous.updatedAt !== next.updatedAt) {
    changedFields.push("updatedAt");
  }

  if (serializePermitted(previous.permitted) !== serializePermitted(next.permitted)) {
    changedFields.push("permitted");
  }

  if (serializeOutputs(previous.outputs) !== serializeOutputs(next.outputs)) {
    changedFields.push("outputs");
  }

  if (previous.requestedAmountScore !== next.requestedAmountScore) {
    changedFields.push("depth");
  }

  if (previous.recipients.join("|") !== next.recipients.join("|")) {
    changedFields.push("recipients");
  }

  return changedFields;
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
    const ageSeconds = deriveAgeSeconds(createdAt, updatedAt);
    const status = deriveStatus(permit.deadline);
    const fillability = deriveFillability(outputs, status, permit.deadline, ageSeconds, requestedAmountScore);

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
      status,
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
      ageSeconds,
      fillabilityScore: fillability.fillabilityScore,
      fillabilityTier: fillability.fillabilityTier,
      urgencyFlags: fillability.urgencyFlags,
      changeState: "unchanged",
      changedFields: [],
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
    .map<OrderBucket>(([key, bucket]) => ({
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
      deltaOrderCount: 0,
      deltaRequestedScore: 0n,
      changeState: "unchanged",
    }))
    .sort((left, right) => {
      if (left.cumulativeRequestedScore === right.cumulativeRequestedScore) {
        return right.orderCount - left.orderCount;
      }

      return left.cumulativeRequestedScore > right.cumulativeRequestedScore ? -1 : 1;
    });
}

export function annotateOrderChanges(
  previousOrders: NormalizedOrder[],
  nextOrders: NormalizedOrder[],
  hasBaseline: boolean,
): { orders: NormalizedOrder[]; summary: OrderChangeSummary } {
  if (!hasBaseline) {
    return {
      orders: nextOrders.map<NormalizedOrder>((order) => ({
        ...order,
        changeState: "unchanged",
        changedFields: [],
      })),
      summary: {
        newOrders: 0,
        updatedOrders: 0,
        unchangedOrders: nextOrders.length,
        goneOrders: 0,
      },
    };
  }

  const previousById = new Map(previousOrders.map((order) => [order.id, order]));
  const seenPreviousIds = new Set<string>();
  const summary: OrderChangeSummary = {
    newOrders: 0,
    updatedOrders: 0,
    unchangedOrders: 0,
    goneOrders: 0,
  };

  const orders = nextOrders.map<NormalizedOrder>((order) => {
    const previousOrder = previousById.get(order.id);

    if (!previousOrder) {
      const changeState: NormalizedOrder["changeState"] = "new";
      summary.newOrders += 1;
      return {
        ...order,
        changeState,
        changedFields: ["arrival"],
      };
    }

    seenPreviousIds.add(order.id);
    if (deriveOrderFingerprint(previousOrder) === deriveOrderFingerprint(order)) {
      const changeState: NormalizedOrder["changeState"] = "unchanged";
      summary.unchangedOrders += 1;
      return {
        ...order,
        changeState,
        changedFields: [],
      };
    }

    const changeState: NormalizedOrder["changeState"] = "updated";
    summary.updatedOrders += 1;
    return {
      ...order,
      changeState,
      changedFields: deriveChangedFields(previousOrder, order),
    };
  });

  summary.goneOrders = previousOrders.reduce((count, order) => count + (seenPreviousIds.has(order.id) ? 0 : 1), 0);

  return { orders, summary };
}

export function annotateBucketChanges(
  previousBuckets: OrderBucket[],
  nextBuckets: OrderBucket[],
  hasBaseline: boolean,
): OrderBucket[] {
  if (!hasBaseline) {
    return nextBuckets.map<OrderBucket>((bucket) => ({
      ...bucket,
      deltaOrderCount: 0,
      deltaRequestedScore: 0n,
      changeState: "unchanged",
    }));
  }

  const previousByKey = new Map(previousBuckets.map((bucket) => [bucket.key, bucket]));

  return nextBuckets.map<OrderBucket>((bucket) => {
    const previousBucket = previousByKey.get(bucket.key);

    if (!previousBucket) {
      const changeState: OrderBucket["changeState"] = "new";
      return {
        ...bucket,
        deltaOrderCount: bucket.orderCount,
        deltaRequestedScore: bucket.cumulativeRequestedScore,
        changeState,
      };
    }

    const deltaOrderCount = bucket.orderCount - previousBucket.orderCount;
    const deltaRequestedScore = bucket.cumulativeRequestedScore - previousBucket.cumulativeRequestedScore;
    const changeState: OrderBucket["changeState"] =
      deltaOrderCount > 0 || deltaRequestedScore > 0n
        ? "expanded"
        : deltaOrderCount < 0 || deltaRequestedScore < 0n
          ? "reduced"
          : "unchanged";

    return {
      ...bucket,
      deltaOrderCount,
      deltaRequestedScore,
      changeState,
    };
  });
}
