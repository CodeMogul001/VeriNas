import { describe, it, expect } from "vitest";
import { encodeAbiParameters, encodeEventTopics, getAddress, pad } from "viem";
import { PAYMENTS_ABI, investigationIdToBytes32, verifyPayment, type VerifyParams } from "@/lib/payments/verify";

const PAY = getAddress("0x1111111111111111111111111111111111111111");
const TOKEN = getAddress("0x779Ded0c9e1022225f8E0630b35a9b54bE713736");
const PAYER = getAddress("0x2222222222222222222222222222222222222222");
const TREAS = getAddress("0x3333333333333333333333333333333333333333");
const INV = "11111111-1111-4111-8111-111111111111";
const HASH = ("0x" + "ab".repeat(32)) as `0x${string}`;

function receipt(over: { amount?: bigint; payer?: string; token?: string; invId?: string; status?: "success" | "reverted"; to?: string; block?: bigint } = {}) {
  const topics = encodeEventTopics({ abi: PAYMENTS_ABI, eventName: "InvestigationPaid", args: {
    investigationId: investigationIdToBytes32(over.invId ?? INV), payer: (over.payer ?? PAYER) as `0x${string}`, token: (over.token ?? TOKEN) as `0x${string}` } });
  const data = encodeAbiParameters([{ type: "uint256" }, { type: "address" }], [over.amount ?? 5_000_000n, TREAS]);
  return { status: over.status ?? "success", to: over.to ?? PAY, blockNumber: over.block ?? 100n,
    logs: [{ address: PAY, topics, data }] };
}

function params(rec: ReturnType<typeof receipt> | null, over: Partial<VerifyParams> = {}): VerifyParams {
  return {
    client: {
      getChainId: async () => 196,
      getTransactionReceipt: async () => { if (!rec) throw new Error("nf"); return rec as never; },
      getBlockNumber: async () => 110n,
    } as never,
    txHash: HASH, chainId: 196, paymentsContract: PAY, usdt0: TOKEN, expectedPayer: PAYER, investigationId: INV,
    expectedAmount: 5_000_000n, expectedTreasury: TREAS, confirmations: 3, hashUsedElsewhere: async () => false, ...over,
  };
}

describe("verifyPayment", () => {
  it("accepts a correct payment", async () => { expect((await verifyPayment(params(receipt()))).ok).toBe(true); });
  it("rejects wrong chain", async () => {
    const p = params(receipt()); (p.client as any).getChainId = async () => 1952;
    const r = await verifyPayment(p); expect(r.ok).toBe(false);
  });
  it("rejects reverted tx", async () => { expect((await verifyPayment(params(receipt({ status: "reverted" })))).ok).toBe(false); });
  it("rejects wrong contract target", async () => { expect((await verifyPayment(params(receipt({ to: TREAS })))).ok).toBe(false); });
  it("rejects underpayment", async () => {
    const r = await verifyPayment(params(receipt({ amount: 4_999_999n }))); expect(r.ok).toBe(false);
  });
  it("rejects wrong payer", async () => { expect((await verifyPayment(params(receipt({ payer: TREAS })))).ok).toBe(false); });
  it("rejects wrong token", async () => { expect((await verifyPayment(params(receipt({ token: TREAS })))).ok).toBe(false); });
  it("rejects payment for a different investigation", async () => {
    const r = await verifyPayment(params(receipt({ invId: "22222222-2222-4222-8222-222222222222" }))); expect(r.ok).toBe(false);
  });
  it("rejects a tx hash already used elsewhere", async () => {
    expect((await verifyPayment(params(receipt(), { hashUsedElsewhere: async () => true }))).ok).toBe(false);
  });
  it("waits for confirmations (retryable)", async () => {
    const r = await verifyPayment(params(receipt({ block: 109n })));
    expect(r.ok).toBe(false); if (!r.ok) expect(r.retryable).toBe(true);
  });
  it("missing receipt is retryable", async () => {
    const r = await verifyPayment(params(null)); expect(r.ok).toBe(false); if (!r.ok) expect(r.retryable).toBe(true);
  });
});
