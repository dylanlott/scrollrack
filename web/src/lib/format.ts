import { getChainMetadata, getTokenMetadata } from "./metadata";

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

  return getChainMetadata(chainId)?.label ?? `Chain ${chainId}`;
}

export function formatTokenLabel(token: string | null): string {
  if (!token) {
    return "Unknown asset";
  }

  return getTokenMetadata(token)?.symbol ?? shortenHex(token.toLowerCase(), 4, 4);
}

export function parseBigIntValue(value: string | null | undefined): bigint {
  if (!value) {
    return 0n;
  }

  try {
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

export function toEpochMs(value: string | null): number | null {
  if (!value) {
    return null;
  }

  const asBigInt = parseBigIntValue(value);

  if (asBigInt > 0n) {
    const normalized = asBigInt <= 10_000_000_000n ? asBigInt * 1000n : asBigInt;
    const numeric = Number(normalized);
    return Number.isFinite(numeric) ? numeric : null;
  }

  const parsed = Date.parse(value);
  if (!Number.isNaN(parsed)) {
    return parsed;
  }

  return null;
}

export function formatTimestamp(value: string | null): string {
  const numeric = toEpochMs(value);

  if (numeric === null) {
    if (!value) {
      return "Unknown";
    }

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
  const epochMs = toEpochMs(deadline);
  if (epochMs === null) {
    return null;
  }

  return Math.floor(epochMs / 1000) - Math.floor(Date.now() / 1000);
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

export function scaleAmountToScore(raw: bigint, decimals: number, scoreDecimals = 6): bigint {
  const power = 10n ** BigInt(Math.max(decimals - scoreDecimals, 0));
  if (decimals >= scoreDecimals) {
    return raw / power;
  }

  return raw * 10n ** BigInt(scoreDecimals - decimals);
}

export function formatTokenAmount(rawValue: string | null, token: string | null): string {
  const raw = parseBigIntValue(rawValue);
  const decimals = getTokenMetadata(token)?.decimals ?? 0;
  const symbol = formatTokenLabel(token);

  if (raw === 0n) {
    return `0 ${symbol}`;
  }

  const divisor = 10n ** BigInt(decimals);
  const whole = decimals === 0 ? raw : raw / divisor;
  const fraction = decimals === 0 ? 0n : raw % divisor;
  const fractionText =
    decimals === 0
      ? ""
      : fraction
          .toString()
          .padStart(decimals, "0")
          .replace(/0+$/, "")
          .slice(0, 6);

  return fractionText.length > 0 ? `${whole}.${fractionText} ${symbol}` : `${whole} ${symbol}`;
}

export function formatPercent(value: number): string {
  return new Intl.NumberFormat(undefined, {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatCsvCell(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }

  return value;
}
