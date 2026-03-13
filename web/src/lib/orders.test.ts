import { describe, expect, it } from "vitest";

import { buildOrderBuckets, normalizeOrders } from "./orders";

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
});
