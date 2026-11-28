import dotenv from "dotenv";
import { isAddress } from "viem";

dotenv.config();

export const XLAYER_TESTNET_CHAIN_ID = 1952;
export const XLAYER_MAINNET_CHAIN_ID = 196;
export const MAINNET_USDT0_ADDRESS = "0x779ded0c9e1022225f8e0630b35a9b54be713736";

function resolveServerPort(): number {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--port" && argv[i + 1]) {
      const p = Number(argv[i + 1]);
      if (Number.isFinite(p) && p > 0) return p;
    }
    if (argv[i].startsWith("--port=")) {
      const p = Number(argv[i].slice("--port=".length));
      if (Number.isFinite(p) && p > 0) return p;
    }
  }
  const customPort = Number(process.env.VERINAS_PORT);
  if (Number.isFinite(customPort) && customPort > 0) return customPort;
  return 3000;
}

export const VERINAS_CONFIG = {
  port: resolveServerPort(),
  xlayerChainId: Number(process.env.XLAYER_CHAIN_ID || XLAYER_TESTNET_CHAIN_ID),
  xlayerRpcUrl: process.env.XLAYER_RPC_URL || "https://testrpc.xlayer.tech/terigon",
  xlayerAltRpcUrl: process.env.XLAYER_ALT_RPC_URL || "https://xlayertestrpc.okx.com/terigon",
  xlayerExplorerUrl:
    process.env.XLAYER_EXPLORER_URL || "https://www.okx.com/web3/explorer/xlayer-test",
  usdt0ContractAddress: (process.env.USDT0_CONTRACT_ADDRESS || "").trim(),
  tokenSymbol: (process.env.VERINAS_TEST_TOKEN_SYMBOL || "vUSDT").trim() || "vUSDT",
  usdt0Decimals: Number(process.env.USDT0_DECIMALS || 6),
  defaultFixedPriceUsdt0: process.env.VERINAS_FIXED_PRICE_USDT0 || "5.00",
  paymentsContractAddress: (process.env.VERINAS_PAYMENTS_CONTRACT || "").trim(),
  registryContractAddress: (process.env.VERINAS_REGISTRY_CONTRACT || "").trim(),
  treasuryAddress: (process.env.VERINAS_TREASURY_ADDRESS || "").trim(),
  adminAddress: (process.env.VERINAS_ADMIN_ADDRESS || "").trim().toLowerCase(),
  allowTestnetEscrow:
    (process.env.VERINAS_ALLOW_TESTNET_ESCROW || "true").trim().toLowerCase() === "true",
  okbFaucetUrl: "https://web3.okx.com/xlayer/faucet",
  testnetNotice:
    "VeriNas is currently operating on X Layer Testnet. All tokens used in this environment are for testing and have no real monetary value.",
};

export function validateXLayerTestnetConfig(): {
  valid: boolean;
  paymentReady: boolean;
  errors: string[];
  missing: string[];
} {
  const errors: string[] = [];
  const missing: string[] = [];

  if (VERINAS_CONFIG.xlayerChainId !== XLAYER_TESTNET_CHAIN_ID) {
    errors.push(
      `Invalid XLAYER_CHAIN_ID=${VERINAS_CONFIG.xlayerChainId}. VeriNas is locked to X Layer Testnet (${XLAYER_TESTNET_CHAIN_ID}) and refuses Mainnet (${XLAYER_MAINNET_CHAIN_ID}) fallback.`
    );
  }

  if (
    VERINAS_CONFIG.xlayerRpcUrl.includes("https://rpc.xlayer.tech") ||
    VERINAS_CONFIG.xlayerRpcUrl.includes("https://xlayerrpc.okx.com")
  ) {
    errors.push(
      "XLAYER_RPC_URL points to X Layer Mainnet. Configure https://testrpc.xlayer.tech/terigon instead."
    );
  }

  const token = VERINAS_CONFIG.usdt0ContractAddress;
  if (!token) {
    missing.push("USDT0_CONTRACT_ADDRESS (deployed VeriNasTestUSD / vUSDT address)");
  } else if (!isAddress(token)) {
    errors.push("USDT0_CONTRACT_ADDRESS is not a valid EVM address.");
  } else if (token.toLowerCase() === MAINNET_USDT0_ADDRESS) {
    errors.push(
      "USDT0_CONTRACT_ADDRESS must not reuse X Layer Mainnet USDT0 (0x779Ded0c9e1022225f8E0630b35a9b54bE713736) on X Layer Testnet."
    );
  }

  const hasPayments = isAddress(VERINAS_CONFIG.paymentsContractAddress);
  const hasTreasury = isAddress(VERINAS_CONFIG.treasuryAddress);
  const hasRegistry = isAddress(VERINAS_CONFIG.registryContractAddress);
  if (!hasPayments && !hasTreasury) {
    missing.push("VERINAS_PAYMENTS_CONTRACT or VERINAS_TREASURY_ADDRESS");
  }
  if (!hasRegistry) {
    missing.push("VERINAS_REGISTRY_CONTRACT");
  }

  return {
    valid: errors.length === 0,
    paymentReady: errors.length === 0 && isAddress(token) && (hasPayments || hasTreasury),
    errors,
    missing,
  };
}

export function usdt0ToRawUnits(
  displayAmount: string,
  decimals = VERINAS_CONFIG.usdt0Decimals
): bigint {
  const trimmed = displayAmount.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid ${VERINAS_CONFIG.tokenSymbol} amount format: ${displayAmount}`);
  }
  const [whole, frac = ""] = trimmed.split(".");
  const paddedFrac = frac.padEnd(decimals, "0").slice(0, decimals);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(paddedFrac || "0");
}

export function rawUnitsToUsdt0(
  raw: bigint | string,
  decimals = VERINAS_CONFIG.usdt0Decimals
): string {
  const val = typeof raw === "string" ? BigInt(raw) : raw;
  const divisor = 10n ** BigInt(decimals);
  const whole = val / divisor;
  const frac = (val % divisor).toString().padStart(decimals, "0").replace(/0+$/, "");
  return frac.length > 0 ? `${whole}.${frac.padEnd(2, "0")}` : `${whole}.00`;
}
