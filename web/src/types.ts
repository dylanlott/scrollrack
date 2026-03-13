export type RawOrder = Record<string, unknown>;

export type RawOrderOutput = {
  token: string | null;
  amount: string | null;
  recipient: string | null;
  chainId: number | null;
};

export type NormalizedOrder = {
  id: string;
  owner: string | null;
  signature: string | null;
  nonce: string | null;
  deadline: string | null;
  status: "live" | "expired" | "unknown";
  outputs: RawOrderOutput[];
  permitted: Array<{ token: string | null; amount: string | null }>;
  destinationChains: number[];
  destinationTokens: string[];
  recipients: string[];
  createdAt: string | null;
  updatedAt: string | null;
  outputCount: number;
  requestedAmountScore: bigint;
  raw: RawOrder;
};

export type OrdersApiResponse = {
  count: number;
  fetchedAt: string;
  source: string;
  orders: RawOrder[];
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
};
