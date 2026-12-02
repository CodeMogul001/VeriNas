import { decodeEventLog, getAddress, keccak256, toBytes, parseAbi, type Hex, type PublicClient } from "viem";

export const PAYMENTS_ABI = parseAbi([
  "event InvestigationPaid(bytes32 indexed investigationId, address indexed payer, address indexed token, uint256 amount, address treasury)",
]);

/** Deterministic bytes32 id derived from the backend's investigation UUID. */
export function investigationIdToBytes32(uuid: string): Hex {
  return keccak256(toBytes(uuid));
}

export interface VerifyParams {
  client: Pick<PublicClient, "getChainId" | "getTransactionReceipt" | "getBlockNumber">;
  txHash: Hex;
  chainId: number;
  paymentsContract: `0x${string}`;
  usdt0: `0x${string}`;
  expectedPayer: `0x${string}`;
  investigationId: string; // backend UUID
  expectedAmount: bigint;
  expectedTreasury?: `0x${string}`;
  confirmations: number;
  /** returns true if this tx hash was already bound to a *different* investigation */
  hashUsedElsewhere: (txHash: Hex) => Promise<boolean>;
}

export type VerifyResult =
  | { ok: true; blockNumber: bigint; amount: bigint }
  | { ok: false; reason: string; retryable: boolean };

export async function verifyPayment(p: VerifyParams): Promise<VerifyResult> {
  const chain = await p.client.getChainId();
  if (chain !== p.chainId || p.chainId !== 196) return { ok: false, reason: `Wrong network (chain ${chain})`, retryable: false };

  if (await p.hashUsedElsewhere(p.txHash)) return { ok: false, reason: "Payment transaction already used for another investigation", retryable: false };

  let receipt;
  try { receipt = await p.client.getTransactionReceipt({ hash: p.txHash }); }
  catch { return { ok: false, reason: "Transaction receipt not found yet", retryable: true }; }

  if (receipt.status !== "success") return { ok: false, reason: "Transaction reverted", retryable: false };
  if (getAddress(receipt.to ?? "0x0000000000000000000000000000000000000000") !== getAddress(p.paymentsContract))
    return { ok: false, reason: "Transaction was not sent to the VeriNas payments contract", retryable: false };

  const head = await p.client.getBlockNumber();
  const conf = head - receipt.blockNumber + 1n;
  if (conf < BigInt(p.confirmations)) return { ok: false, reason: `Waiting for confirmations (${conf}/${p.confirmations})`, retryable: true };

  const wantId = investigationIdToBytes32(p.investigationId);
  for (const log of receipt.logs) {
    if (getAddress(log.address) !== getAddress(p.paymentsContract)) continue;
    let ev;
    try { ev = decodeEventLog({ abi: PAYMENTS_ABI, data: log.data, topics: log.topics }); } catch { continue; }
    if (ev.eventName !== "InvestigationPaid") continue;
    const a = ev.args;
    if (a.investigationId.toLowerCase() !== wantId.toLowerCase()) continue;
    if (getAddress(a.token) !== getAddress(p.usdt0)) return { ok: false, reason: "Wrong payment token", retryable: false };
    if (getAddress(a.payer) !== getAddress(p.expectedPayer)) return { ok: false, reason: "Payer does not match the investigation owner", retryable: false };
    if (a.amount !== p.expectedAmount) return { ok: false, reason: `Amount mismatch (paid ${a.amount}, expected ${p.expectedAmount})`, retryable: false };
    if (p.expectedTreasury && getAddress(a.treasury) !== getAddress(p.expectedTreasury))
      return { ok: false, reason: "Treasury mismatch", retryable: false };
    return { ok: true, blockNumber: receipt.blockNumber, amount: a.amount };
  }
  return { ok: false, reason: "No matching payment event for this investigation in the transaction", retryable: false };
}
