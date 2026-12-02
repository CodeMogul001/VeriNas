import { getConfig } from "@/lib/config";

/** What must be configured before users may pay. Returns human-readable blockers (no secrets). */
export function readiness() {
  const c = getConfig();
  const blockers: string[] = [];
  if (c.priceUnits === undefined && !c.free) {
    if (!c.paymentsContract) blockers.push("VERINAS_PAYMENTS_CONTRACT not set (contract not yet deployed by the operator)");
    if (!c.treasury) blockers.push("VERINAS_TREASURY_ADDRESS not set");
    if (c.usdt0Decimals === undefined) blockers.push("USDT0_DECIMALS not set (confirm on-chain value, then set)");
    if (c.priceUnits === undefined) blockers.push("VERINAS_FIXED_PRICE_USDT0 not set (use 0 for free investigations)");
  } else if (!c.free) {
    if (!c.paymentsContract) blockers.push("VERINAS_PAYMENTS_CONTRACT not set (contract not yet deployed by the operator)");
    if (!c.treasury) blockers.push("VERINAS_TREASURY_ADDRESS not set");
  }
  if (!c.geminiKey || !c.geminiModel) blockers.push("GEMINI_API_KEY / GEMINI_MODEL not set");
  return { ready: blockers.length === 0, blockers };
}

export function publicConfig() {
  const c = getConfig();
  return {
    network: { name: "X Layer Mainnet", chainId: c.chainId, explorerUrl: c.explorerUrl, nativeSymbol: "OKB" },
    free: c.free, freeDailyLimit: c.freeDailyLimit,
    payment: { token: c.usdt0, symbol: "USDT0", decimals: c.usdt0Decimals ?? null, price: c.priceHuman ?? null, priceUnits: c.priceUnits?.toString() ?? null,
      contract: c.paymentsContract ?? null, treasury: c.treasury ?? null },
    ...readiness(),
  };
}
