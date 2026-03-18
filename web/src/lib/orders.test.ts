import { describe, expect, it } from "vitest";

import { annotateBucketChanges, annotateOrderChanges, buildOrderBuckets, normalizeOrders } from "./orders";

describe("order normalization", () => {
  it("normalizes signed-order payloads from the cache", () => {
    const orders = normalizeOrders([
      {
        owner: "0xabc",
        signature: "0xsig",
        permit: {
          nonce: "0x10",
          deadline: "0x67d3b050",
          permitted: [{ token: "0x65fb255585458de1f9a246b476aa8d5c5516f6fd", amount: "0xf4240" }],
        },
        outputs: [
          {
            token: "0x65fb255585458de1f9a246b476aa8d5c5516f6fd",
            amount: "0xf4240",
            recipient: "0xdef",
            chainId: 3151908,
          },
        ],
      },
    ]);

    expect(orders).toHaveLength(1);
    expect(orders[0]?.requestedAmountDisplay).toContain("1 USDC");
    expect(orders[0]?.deadlineEpochMs).not.toBeNull();
    expect(orders[0]?.searchIndex).toContain("0xsig");
  });

  it("builds token-chain buckets with normalized display amounts", () => {
    const orders = normalizeOrders([
      {
        owner: "0xabc",
        signature: "0xsig-a",
        outputs: [
          {
            token: "0x65fb255585458de1f9a246b476aa8d5c5516f6fd",
            amount: "1000000",
            recipient: "0xdef",
            chainId: 3151908,
          },
        ],
      },
      {
        owner: "0xabc",
        signature: "0xsig-b",
        outputs: [
          {
            token: "0x65fb255585458de1f9a246b476aa8d5c5516f6fd",
            amount: "2000000",
            recipient: "0x123",
            chainId: 3151908,
          },
        ],
      },
    ]);

    const buckets = buildOrderBuckets(orders);
    expect(buckets).toHaveLength(1);
    expect(buckets[0]?.cumulativeRequestedDisplay).toContain("3 USDC");
    expect(buckets[0]?.orderCount).toBe(2);
  });

  it("treats the first snapshot as a baseline instead of flagging every order as new", () => {
    const currentOrders = normalizeOrders([
      {
        owner: "0xabc",
        signature: "0xsig-a",
        outputs: [{ token: "0x65fb255585458de1f9a246b476aa8d5c5516f6fd", amount: "1000000", chainId: 3151908 }],
      },
    ]);

    const changes = annotateOrderChanges([], currentOrders, false);

    expect(changes.summary).toEqual({
      newOrders: 0,
      updatedOrders: 0,
      unchangedOrders: 1,
      goneOrders: 0,
    });
    expect(changes.orders[0]?.changeState).toBe("unchanged");
  });

  it("marks newly arrived, updated, and gone orders between snapshots", () => {
    const previousOrders = normalizeOrders([
      {
        owner: "0xabc",
        signature: "0xsig-a",
        permit: { deadline: "2000000000" },
        outputs: [{ token: "0x65fb255585458de1f9a246b476aa8d5c5516f6fd", amount: "1000000", chainId: 3151908 }],
      },
      {
        owner: "0xdef",
        signature: "0xsig-b",
        outputs: [{ token: "0x65fb255585458de1f9a246b476aa8d5c5516f6fd", amount: "2500000", chainId: 3151908 }],
      },
    ]);

    const nextOrders = normalizeOrders([
      {
        owner: "0xabc",
        signature: "0xsig-a",
        permit: { deadline: "2000000000" },
        outputs: [{ token: "0x65fb255585458de1f9a246b476aa8d5c5516f6fd", amount: "3000000", chainId: 3151908 }],
      },
      {
        owner: "0x123",
        signature: "0xsig-c",
        outputs: [{ token: "0x65fb255585458de1f9a246b476aa8d5c5516f6fd", amount: "1500000", chainId: 3151908 }],
      },
    ]);

    const changes = annotateOrderChanges(previousOrders, nextOrders, true);

    expect(changes.summary).toEqual({
      newOrders: 1,
      updatedOrders: 1,
      unchangedOrders: 0,
      goneOrders: 1,
    });
    expect(changes.orders[0]?.changeState).toBe("updated");
    expect(changes.orders[0]?.changedFields).toContain("outputs");
    expect(changes.orders[1]?.changeState).toBe("new");
  });

  it("tracks bucket expansion and contraction between snapshots", () => {
    const previousBuckets = buildOrderBuckets(
      normalizeOrders([
        {
          owner: "0xabc",
          signature: "0xsig-a",
          outputs: [{ token: "0x65fb255585458de1f9a246b476aa8d5c5516f6fd", amount: "1000000", chainId: 3151908 }],
        },
      ]),
    );

    const nextBuckets = buildOrderBuckets(
      normalizeOrders([
        {
          owner: "0xabc",
          signature: "0xsig-a",
          outputs: [{ token: "0x65fb255585458de1f9a246b476aa8d5c5516f6fd", amount: "3000000", chainId: 3151908 }],
        },
      ]),
    );

    const annotatedBuckets = annotateBucketChanges(previousBuckets, nextBuckets, true);

    expect(annotatedBuckets).toHaveLength(1);
    expect(annotatedBuckets[0]?.changeState).toBe("expanded");
    expect(annotatedBuckets[0]?.deltaOrderCount).toBe(0);
    expect(annotatedBuckets[0]?.deltaRequestedScore).toBeGreaterThan(0n);

    const reducedBuckets = annotateBucketChanges(nextBuckets, previousBuckets, true);
    expect(reducedBuckets[0]?.changeState).toBe("reduced");
    expect(reducedBuckets[0]?.deltaRequestedScore).toBeLessThan(0n);
  });

  it("derives fillability tiers and urgency flags for live and stale orders", () => {
    const freshCreatedAt = new Date(Date.now() - 60_000).toISOString();
    const staleCreatedAt = new Date(Date.now() - 86_400_000).toISOString();
    const soonDeadline = String(Math.floor(Date.now() / 1000) + 180);
    const expiredDeadline = String(Math.floor(Date.now() / 1000) - 180);

    const orders = normalizeOrders([
      {
        owner: "0xabc",
        signature: "0xsig-a",
        createdAt: freshCreatedAt,
        permit: { deadline: soonDeadline },
        outputs: [{ token: "0x65fb255585458de1f9a246b476aa8d5c5516f6fd", amount: "1000000", chainId: 3151908 }],
      },
      {
        owner: "0xdef",
        signature: "0xsig-b",
        createdAt: staleCreatedAt,
        permit: { deadline: expiredDeadline },
        outputs: [{ token: "0xdeadbeef", amount: "999999999999999999999", chainId: 1 }],
      },
    ]);

    expect(orders[0]?.fillabilityTier).toBe("high");
    expect(orders[0]?.urgencyFlags).toContain("priority");
    expect(orders[0]?.urgencyFlags).toContain("expiring-soon");
    expect(orders[1]?.fillabilityTier).toBe("low");
    expect(orders[1]?.urgencyFlags).toContain("stale");
  });
});
