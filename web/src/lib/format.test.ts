import { describe, expect, it } from "vitest";

import {
  formatTokenAmount,
  parseBigIntValue,
  scaleAmountToScore,
  secondsUntil,
  toEpochMs,
} from "./format";

describe("format helpers", () => {
  it("parses hex bigint strings", () => {
    expect(parseBigIntValue("0x3e8")).toBe(1000n);
  });

  it("turns RFC3339 timestamps into epoch milliseconds", () => {
    expect(toEpochMs("2026-03-13T06:00:00Z")).toBe(1773381600000);
  });

  it("treats second-based deadlines as future seconds", () => {
    const future = String(Math.floor(Date.now() / 1000) + 120);
    const seconds = secondsUntil(future);
    expect(seconds).not.toBeNull();
    expect(seconds!).toBeGreaterThanOrEqual(119);
  });

  it("normalizes token amounts using known decimals", () => {
    expect(formatTokenAmount("1000000", "0x65fb255585458de1f9a246b476aa8d5c5516f6fd")).toBe("1 USDC");
    expect(formatTokenAmount("1000000000000000000", "0xd1278f17e86071f1e658b656084c65b7fd3c90ef")).toBe(
      "1 WETH",
    );
  });

  it("scales raw amounts to a stable score precision", () => {
    expect(scaleAmountToScore(1_000_000n, 6)).toBe(1_000_000n);
    expect(scaleAmountToScore(1_000_000_000_000_000_000n, 18)).toBe(1_000_000n);
  });
});
