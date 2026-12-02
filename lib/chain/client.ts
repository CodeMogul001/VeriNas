import { createPublicClient, http, erc20Abi, type PublicClient } from "viem";
import { getConfig } from "@/lib/config";

let _client: PublicClient | undefined;

export function getClient(): PublicClient {
  if (_client) return _client;
  const cfg = getConfig();
  _client = createPublicClient({
    transport: http(cfg.rpcUrl, { retryCount: 3, retryDelay: 400, timeout: 15_000 }),
  }) as PublicClient;
  return _client;
}

/** Confirms the RPC is really X Layer mainnet (chain 196) before any chain-dependent work. */
export async function assertMainnet(client: PublicClient = getClient()) {
  const id = await client.getChainId();
  if (id !== 196) throw new Error(`RPC reports chain ${id}, expected X Layer mainnet (196). Refusing.`);
}

/** Reads USDT0 decimals from chain and checks against USDT0_DECIMALS if set. */
export async function usdt0Decimals(client: PublicClient = getClient()): Promise<number> {
  const cfg = getConfig();
  const onChain = Number(await client.readContract({ address: cfg.usdt0, abi: erc20Abi, functionName: "decimals" }));
  if (cfg.usdt0Decimals !== undefined && cfg.usdt0Decimals !== onChain) {
    throw new Error(`USDT0_DECIMALS=${cfg.usdt0Decimals} but chain says ${onChain}`);
  }
  return onChain;
}
