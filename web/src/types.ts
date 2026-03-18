export type ApiCursor = {
  id?: string | null;
  [key: string]: unknown;
};

export type ApiTokenPermission = {
  token?: string | null;
  amount?: string | null;
  [key: string]: unknown;
};

export type ApiPermit = {
  permitted?: ApiTokenPermission[];
  nonce?: string | null;
  deadline?: string | null;
  [key: string]: unknown;
};

export type ApiOrderOutput = {
  token?: string | null;
  amount?: string | null;
  recipient?: string | null;
  chainId?: number | null;
  [key: string]: unknown;
};

export type ApiOrder = {
  permit?: ApiPermit | null;
  owner?: string | null;
  signature?: string | null;
  outputs?: ApiOrderOutput[];
  createdAt?: string | null;
  updatedAt?: string | null;
  [key: string]: unknown;
};

export type NormalizedOrderOutput = {
  token: string | null;
  tokenLabel: string;
  amount: string | null;
  amountRaw: bigint;
  amountNormalizedScore: bigint;
  amountDisplay: string;
  recipient: string | null;
  chainId: number | null;
  chainLabel: string;
};

export type NormalizedOrder = {
  id: string;
  owner: string | null;
  signature: string | null;
  nonce: string | null;
  deadline: string | null;
  deadlineEpochMs: number | null;
  status: "live" | "expired" | "unknown";
  outputs: NormalizedOrderOutput[];
  permitted: Array<{ token: string | null; amount: string | null }>;
  destinationChains: number[];
  destinationTokens: string[];
  recipients: string[];
  createdAt: string | null;
  updatedAt: string | null;
  outputCount: number;
  requestedAmountScore: bigint;
  requestedAmountDisplay: string;
  ageSeconds: number | null;
  fillabilityScore: number;
  fillabilityTier: "high" | "medium" | "low";
  urgencyFlags: Array<"priority" | "expiring-soon" | "stale">;
  changeState: "new" | "updated" | "unchanged";
  changedFields: string[];
  searchIndex: string;
  raw: ApiOrder;
};

export type OrderChangeSummary = {
  newOrders: number;
  updatedOrders: number;
  unchangedOrders: number;
  goneOrders: number;
};

export type OrdersApiResponse = {
  count: number;
  fetchedAt: string;
  source: string;
  nextCursor: ApiCursor | null;
  orders: ApiOrder[];
};

export type OrderBucket = {
  key: string;
  chainId: number | null;
  chainLabel: string;
  token: string | null;
  tokenLabel: string;
  orderCount: number;
  ownerCount: number;
  cumulativeRequested: bigint;
  cumulativeRequestedScore: bigint;
  cumulativeRequestedDisplay: string;
  deltaOrderCount: number;
  deltaRequestedScore: bigint;
  changeState: "new" | "expanded" | "reduced" | "unchanged";
};
