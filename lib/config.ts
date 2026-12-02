import { getAddress, isAddress, parseUnits } from "viem";

/** Official X Layer mainnet constants verified from OKX / chainlist docs (see docs/VERIFIED_VALUES.md). */
export const XLAYER_MAINNET = {
  chainId: 196,
  name: "X Layer Mainnet",
  nativeSymbol: "OKB",
  nativeDecimals: 18,
  defaultRpc: "https://rpc.xlayer.tech",
  defaultExplorer: "https://www.okx.com/web3/explorer/xlayer",
} as const;

export const USDT0_VERIFIED_ADDRESS = "0x779Ded0c9e1022225f8E0630b35a9b54bE713736";

function addr(v?: string): `0x${string}` | undefined {
  if (!v) return undefined;
  if (!isAddress(v)) throw new Error(`Invalid address in config: ${v}`);
  return getAddress(v);
}

export function getConfig() {
  const chainId = Number(process.env.XLAYER_CHAIN_ID ?? XLAYER_MAINNET.chainId);
  if (chainId !== XLAYER_MAINNET.chainId) {
    throw new Error(`XLAYER_CHAIN_ID must be 196 (X Layer mainnet). Got ${chainId}. Other networks are disabled.`);
  }
  const usdt0 = addr(process.env.USDT0_CONTRACT_ADDRESS ?? USDT0_VERIFIED_ADDRESS)!;
  if (usdt0 !== getAddress(USDT0_VERIFIED_ADDRESS)) {
    throw new Error("USDT0_CONTRACT_ADDRESS differs from the verified official X Layer USDT0 address. Re-verify before changing.");
  }
  const decimals = process.env.USDT0_DECIMALS ? Number(process.env.USDT0_DECIMALS) : undefined;
  const priceHuman = process.env.VERINAS_FIXED_PRICE_USDT0;
  // Operator-chosen free mode: price explicitly set to 0. Never inferred from a missing value.
  const free = priceHuman !== undefined && /^0+(\.0+)?$/.test(priceHuman.trim());
  return {
    free,
    freeDailyLimit: Number(process.env.VERINAS_FREE_DAILY_LIMIT ?? 5),
    chainId,
    rpcUrl: process.env.XLAYER_RPC_URL ?? XLAYER_MAINNET.defaultRpc,
    explorerUrl: process.env.XLAYER_EXPLORER_URL ?? XLAYER_MAINNET.defaultExplorer,
    usdt0,
    usdt0Decimals: decimals,
    priceHuman,
    priceUnits: free ? 0n : priceHuman && decimals !== undefined ? parseUnits(priceHuman, decimals) : undefined,
    paymentsContract: addr(process.env.VERINAS_PAYMENTS_CONTRACT),
    treasury: addr(process.env.VERINAS_TREASURY_ADDRESS),
    admins: (process.env.VERINAS_ADMIN_ADDRESS ?? "").split(",").map((s) => s.trim()).filter(Boolean).map((a) => getAddress(a)),
    confirmations: Number(process.env.VERINAS_CONFIRMATIONS ?? 3),
    oklinkKey: process.env.OKLINK_API_KEY,
    geminiKey: process.env.GEMINI_API_KEY,
    geminiModel: process.env.GEMINI_MODEL,
  };
}

export function sessionSecret(): string {
  const s = process.env.VERINAS_SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("VERINAS_SESSION_SECRET must be set (>= 32 chars)");
  return s;
}
