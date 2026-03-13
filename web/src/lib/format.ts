const KNOWN_CHAIN_LABELS = new Map<number, string>([
  [1, "Ethereum"],
  [88888, "Parmigiana Rollup"],
  [3151908, "Parmigiana Host"],
  [17000, "Holesky"],
  [17001, "Signet Host"],
]);

const KNOWN_TOKEN_LABELS = new Map<string, string>([
  ["0x0000000000000000007369676e65742d77657468", "WETH"],
  ["0x0000000000000000007369676e65742d77627463", "WBTC"],
  ["0x0000000000000000007369676e65742d77757364", "WUSD"],
  ["0xd1278f17e86071f1e658b656084c65b7fd3c90ef", "WETH"],
  ["0xfb29f7d7a4ce607d6038d44150315e5f69bea08a", "WBTC"],
  ["0x65fb255585458de1f9a246b476aa8d5c5516f6fd", "USDC"],
  ["0xb9df1b911b6cf6935b2a918ba03df2372e94e267", "USDT"],
]);

export function shortenHex(value: string | null, start = 6, end = 4): string {
  if (!value) {
    return "Unknown";
  }

  if (value.length <= start + end + 2) {
    return value;
  }

  return `${value.slice(0, start + 2)}…${value.slice(-end)}`;
}

export function formatAddress(value: string | null): string {
  return shortenHex(value, 6, 4);
}

export function formatChainLabel(chainId: number | null): string {
  if (chainId === null) {
    return "Unknown chain";
  }

  return KNOWN_CHAIN_LABELS.get(chainId) ?? `Chain ${chainId}`;
}

export function formatTokenLabel(token: string | null): string {
  if (!token) {
    return "Unknown asset";
  }

  const lower = token.toLowerCase();
  return KNOWN_TOKEN_LABELS.get(lower) ?? shortenHex(lower, 4, 4);
}

export function parseBigIntValue(value: string | null | undefined): bigint {
  if (!value) {
    return 0n;
  }

  try {
    if (value.startsWith("0x") || value.startsWith("0X")) {
      return BigInt(value);
    }

    return BigInt(value);
  } catch {
    return 0n;
  }
}

export function formatBigIntCompact(value: bigint): string {
  const negative = value < 0n;
  const input = negative ? value * -1n : value;
  const units = [
    { suffix: "T", threshold: 1_000_000_000_000n },
    { suffix: "B", threshold: 1_000_000_000n },
    { suffix: "M", threshold: 1_000_000n },
    { suffix: "K", threshold: 1_000n },
  ];

  for (const unit of units) {
    if (input >= unit.threshold) {
      const whole = input / unit.threshold;
      const fraction = (input % unit.threshold) / (unit.threshold / 10n);
      const formatted = fraction > 0n ? `${whole}.${fraction}` : `${whole}`;
      return `${negative ? "-" : ""}${formatted}${unit.suffix}`;
    }
  }

  return `${negative ? "-" : ""}${input}`;
}

export function formatTimestamp(value: string | null): string {
  if (!value) {
    return "Unknown";
  }

  let numeric: number | null = null;
  const asBigInt = parseBigIntValue(value);

  if (asBigInt > 0n) {
    numeric = Number(asBigInt <= 10_000_000_000n ? asBigInt * 1000n : asBigInt);
  } else {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) {
      numeric = parsed;
    }
  }

  if (!numeric) {
    return value;
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(numeric);
}

export function formatRelative(seconds: number): string {
  const absolute = Math.abs(seconds);

  if (absolute < 60) {
    return `${absolute}s`;
  }

  if (absolute < 3600) {
    return `${Math.round(absolute / 60)}m`;
  }

  if (absolute < 86400) {
    return `${Math.round(absolute / 3600)}h`;
  }

  return `${Math.round(absolute / 86400)}d`;
}

export function secondsUntil(deadline: string | null): number | null {
  if (!deadline) {
    return null;
  }

  const raw = parseBigIntValue(deadline);
  if (raw <= 0n) {
    return null;
  }

  const epochSeconds = Number(raw <= 10_000_000_000n ? raw : raw / 1000n);
  if (!Number.isFinite(epochSeconds)) {
    return null;
  }

  return epochSeconds - Math.floor(Date.now() / 1000);
}

export function formatDeadlineWindow(deadline: string | null): string {
  const seconds = secondsUntil(deadline);

  if (seconds === null) {
    return "Unknown";
  }

  if (seconds < 0) {
    return `Expired ${formatRelative(seconds)} ago`;
  }

  return `${formatRelative(seconds)} left`;
}
