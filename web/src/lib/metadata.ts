export type ChainMetadata = {
  id: number;
  label: string;
  family: "host" | "rollup" | "other";
};

export type TokenMetadata = {
  address: string;
  symbol: string;
  decimals: number;
  chainIds?: number[];
};

export const CHAIN_METADATA = new Map<number, ChainMetadata>([
  [1, { id: 1, label: "Ethereum", family: "host" }],
  [88888, { id: 88888, label: "Parmigiana Rollup", family: "rollup" }],
  [3151908, { id: 3151908, label: "Parmigiana Host", family: "host" }],
  [17000, { id: 17000, label: "Holesky", family: "other" }],
  [17001, { id: 17001, label: "Signet Host", family: "host" }],
]);

const TOKEN_LIST: TokenMetadata[] = [
  {
    address: "0x0000000000000000007369676e65742d77657468",
    symbol: "WETH",
    decimals: 18,
    chainIds: [88888],
  },
  {
    address: "0x0000000000000000007369676e65742d77627463",
    symbol: "WBTC",
    decimals: 8,
    chainIds: [88888],
  },
  {
    address: "0x0000000000000000007369676e65742d77757364",
    symbol: "WUSD",
    decimals: 6,
    chainIds: [88888],
  },
  {
    address: "0xd1278f17e86071f1e658b656084c65b7fd3c90ef",
    symbol: "WETH",
    decimals: 18,
    chainIds: [3151908],
  },
  {
    address: "0xfb29f7d7a4ce607d6038d44150315e5f69bea08a",
    symbol: "WBTC",
    decimals: 8,
    chainIds: [3151908],
  },
  {
    address: "0x65fb255585458de1f9a246b476aa8d5c5516f6fd",
    symbol: "USDC",
    decimals: 6,
    chainIds: [3151908],
  },
  {
    address: "0xb9df1b911b6cf6935b2a918ba03df2372e94e267",
    symbol: "USDT",
    decimals: 6,
    chainIds: [3151908],
  },
];

const TOKEN_METADATA = new Map<string, TokenMetadata>(
  TOKEN_LIST.map((token) => [token.address.toLowerCase(), token]),
);

export function getChainMetadata(chainId: number | null): ChainMetadata | null {
  if (chainId === null) {
    return null;
  }

  return CHAIN_METADATA.get(chainId) ?? null;
}

export function getTokenMetadata(token: string | null): TokenMetadata | null {
  if (!token) {
    return null;
  }

  return TOKEN_METADATA.get(token.toLowerCase()) ?? null;
}
