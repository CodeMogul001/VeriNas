import { erc20Abi, formatEther, formatUnits, parseAbiItem, getAddress, type Hex, type PublicClient } from "viem";
import { getClient, assertMainnet } from "./client";
import { getConfig } from "@/lib/config";

/** Every datum carries its source so downstream agents/reports can cite evidence. */
export type Source = "rpc" | "oklink";

export interface Limitation { code: string; message: string }

export interface TxFact {
  hash: Hex; blockNumber: number; timestamp?: number;
  from: string; to: string | null; valueWei: string; status?: "success" | "reverted";
  isContractCall?: boolean; source: Source;
}
export interface TransferFact {
  txHash: Hex; logIndex: number; blockNumber: number; token: string;
  from: string; to: string; amountRaw: string; source: Source;
}
export interface WalletData {
  address: string; network: "X Layer Mainnet (196)";
  nativeBalance: { symbol: "OKB"; wei: string; formatted: string };
  tokenBalances: { token: string; symbol: string; raw: string; formatted: string }[];
  isContract: boolean;
  transactions: TxFact[];
  transfers: TransferFact[];
  limitations: Limitation[];
}
export interface TxData {
  tx: TxFact; gasUsed?: string; effectiveGasPrice?: string; inputSelector?: string;
  transfers: TransferFact[]; confirmations: number; limitations: Limitation[];
}

// --- tiny TTL cache ---
const cache = new Map<string, { exp: number; v: unknown }>();
async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.v as T;
  const v = await fn();
  cache.set(key, { exp: Date.now() + ttlMs, v });
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return v;
}

export async function withRetry<T>(fn: () => Promise<T>, tries = 3, baseMs = 500): Promise<T> {
  let err: unknown;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) {
      err = e;
      await new Promise((r) => setTimeout(r, baseMs * 2 ** i));
    }
  }
  throw err;
}

const TRANSFER_EVENT = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");

async function tokenMeta(client: PublicClient, token: `0x${string}`) {
  return cached(`meta:${token}`, 3_600_000, async () => {
    const [symbol, decimals] = await Promise.all([
      client.readContract({ address: token, abi: erc20Abi, functionName: "symbol" }).catch(() => "?"),
      client.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }).catch(() => 18),
    ]);
    return { symbol: String(symbol), decimals: Number(decimals) };
  });
}

interface OklinkTx {
  txId: string; height: string; transactionTime: string; from: string; to: string;
  amount: string; state: string; isFromContract?: boolean; isToContract?: boolean;
}

/** OKLink explorer API (optional, needs OKLINK_API_KEY). Response shape must be re-verified against current OKLink docs. */
async function oklinkTxList(address: string, pages: number, limits: Limitation[]): Promise<TxFact[]> {
  const key = getConfig().oklinkKey;
  if (!key) {
    limits.push({ code: "NO_INDEXER", message: "No explorer/indexer API key configured: native-token transaction history is unavailable. Only token transfers found by scanning recent blocks are included." });
    return [];
  }
  const out: TxFact[] = [];
  for (let page = 1; page <= pages; page++) {
    const url = `https://www.oklink.com/api/v5/explorer/address/transaction-list?chainShortName=XLAYER&address=${address}&page=${page}&limit=50`;
    const res = await withRetry(async () => {
      const r = await fetch(url, { headers: { "Ok-Access-Key": key } });
      if (r.status === 429) throw new Error("rate limited");
      if (!r.ok) throw new Error(`OKLink HTTP ${r.status}`);
      return r.json() as Promise<{ code: string; msg?: string; data?: { totalPage?: string; transactionLists?: OklinkTx[] }[] }>;
    }).catch((e) => { limits.push({ code: "INDEXER_ERROR", message: `Explorer API failed: ${(e as Error).message}` }); return null; });
    if (!res) break;
    if (res.code !== "0") { limits.push({ code: "INDEXER_ERROR", message: `Explorer API error: ${res.msg ?? res.code}` }); break; }
    const d = res.data?.[0];
    for (const t of d?.transactionLists ?? []) {
      if (!/^0x[0-9a-fA-F]{64}$/.test(t.txId)) continue; // validate; drop malformed rows
      out.push({
        hash: t.txId as Hex, blockNumber: Number(t.height), timestamp: Math.floor(Number(t.transactionTime) / 1000),
        from: t.from, to: t.to || null, valueWei: "unknown", status: t.state === "success" ? "success" : t.state === "fail" ? "reverted" : undefined,
        source: "oklink",
      });
    }
    if (!d?.totalPage || page >= Number(d.totalPage)) break;
  }
  if (out.length >= pages * 50) limits.push({ code: "TRUNCATED", message: `History truncated at ${out.length} transactions.` });
  return out;
}

/** Scans recent blocks for ERC-20 Transfer logs where the address is sender or receiver. Chunked; windows are limited. */
async function scanTransfers(client: PublicClient, address: `0x${string}`, windowBlocks: bigint, limits: Limitation[]): Promise<TransferFact[]> {
  const head = await client.getBlockNumber();
  const from0 = head > windowBlocks ? head - windowBlocks : 0n;
  const chunk = 20_000n;
  const out: TransferFact[] = [];
  let failed = 0;
  for (let start = from0; start <= head; start += chunk) {
    const end = start + chunk - 1n > head ? head : start + chunk - 1n;
    for (const args of [{ from: address }, { to: address }] as const) {
      try {
        const logs = await withRetry(() => client.getLogs({ event: TRANSFER_EVENT, args, fromBlock: start, toBlock: end }), 2, 400);
        for (const l of logs) {
          out.push({ txHash: l.transactionHash!, logIndex: l.logIndex!, blockNumber: Number(l.blockNumber), token: l.address,
            from: l.args.from!, to: l.args.to!, amountRaw: String(l.args.value), source: "rpc" });
        }
      } catch { failed++; }
    }
    if (out.length > 400) { limits.push({ code: "TRUNCATED", message: "Transfer scan stopped after 400 events." }); break; }
  }
  if (failed) limits.push({ code: "SCAN_GAPS", message: `${failed} log-scan range(s) failed (RPC limits); transfer list may be incomplete.` });
  limits.push({ code: "WINDOW", message: `Token transfers cover only the most recent ${windowBlocks} blocks (~${Number(windowBlocks) / 3600}h at 1s blocks). Older activity is not included.` });
  const seen = new Set<string>();
  return out.filter((t) => { const k = `${t.txHash}:${t.logIndex}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => b.blockNumber - a.blockNumber);
}

export async function getWalletData(addressIn: string, opts: { windowBlocks?: bigint; historyPages?: number } = {}): Promise<WalletData> {
  const address = getAddress(addressIn);
  return cached(`wallet:${address}:${opts.windowBlocks ?? ""}`, 60_000, async () => {
    const client = getClient();
    await assertMainnet(client);
    const cfg = getConfig();
    const limitations: Limitation[] = [];
    const [bal, code, usdt0Bal, meta] = await Promise.all([
      withRetry(() => client.getBalance({ address })),
      withRetry(() => client.getCode({ address })),
      withRetry(() => client.readContract({ address: cfg.usdt0, abi: erc20Abi, functionName: "balanceOf", args: [address] })),
      tokenMeta(client, cfg.usdt0),
    ]);
    limitations.push({ code: "TOKEN_COVERAGE", message: "Only USDT0 balance is queried directly. Other token balances require an indexer and are not included." });
    const [transactions, transfers] = await Promise.all([
      oklinkTxList(address, opts.historyPages ?? 2, limitations),
      scanTransfers(client, address, opts.windowBlocks ?? 200_000n, limitations),
    ]);
    return {
      address, network: "X Layer Mainnet (196)",
      nativeBalance: { symbol: "OKB", wei: bal.toString(), formatted: formatEther(bal) },
      tokenBalances: [{ token: cfg.usdt0, symbol: meta.symbol, raw: usdt0Bal.toString(), formatted: formatUnits(usdt0Bal, meta.decimals) }],
      isContract: !!code && code !== "0x",
      transactions, transfers, limitations,
    };
  });
}

export async function getTransactionData(hash: Hex): Promise<TxData> {
  return cached(`tx:${hash}`, 30_000, async () => {
    const client = getClient();
    await assertMainnet(client);
    const limitations: Limitation[] = [];
    const [tx, receipt, head] = await Promise.all([
      withRetry(() => client.getTransaction({ hash })),
      withRetry(() => client.getTransactionReceipt({ hash })).catch(() => null),
      client.getBlockNumber(),
    ]);
    let timestamp: number | undefined;
    if (tx.blockNumber) {
      const b = await client.getBlock({ blockNumber: tx.blockNumber }).catch(() => null);
      timestamp = b ? Number(b.timestamp) : undefined;
    }
    if (!receipt) limitations.push({ code: "NO_RECEIPT", message: "Receipt not available (transaction pending or unknown to this node)." });
    const to = tx.to ? getAddress(tx.to) : null;
    const code = to ? await client.getCode({ address: to }).catch(() => undefined) : undefined;
    const transfers: TransferFact[] = [];
    for (const l of receipt?.logs ?? []) {
      if (l.topics[0] === "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" && l.topics.length === 3) {
        transfers.push({
          txHash: hash, logIndex: l.logIndex, blockNumber: Number(l.blockNumber), token: l.address,
          from: getAddress(`0x${l.topics[1]!.slice(26)}`), to: getAddress(`0x${l.topics[2]!.slice(26)}`),
          amountRaw: BigInt(l.data).toString(), source: "rpc",
        });
      }
    }
    return {
      tx: { hash, blockNumber: Number(tx.blockNumber ?? 0), timestamp, from: getAddress(tx.from), to, valueWei: tx.value.toString(),
        status: receipt ? receipt.status : undefined, isContractCall: !!code && code !== "0x", source: "rpc" },
      gasUsed: receipt?.gasUsed.toString(), effectiveGasPrice: receipt?.effectiveGasPrice?.toString(),
      inputSelector: tx.input.length >= 10 ? tx.input.slice(0, 10) : undefined,
      transfers, confirmations: tx.blockNumber ? Number(head - tx.blockNumber) : 0, limitations,
    };
  });
}
