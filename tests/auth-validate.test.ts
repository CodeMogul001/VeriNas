import { describe, it, expect, beforeAll } from "vitest";
import { getAddress } from "viem";
import { makeToken, readToken } from "@/lib/auth";
import { createInvestigationSchema } from "@/lib/chain/validate";
import { getConfig } from "@/lib/config";
import { riskAgent, relationshipAgent } from "@/lib/agents/analysis";
import type { WalletData } from "@/lib/chain/data";

beforeAll(() => { process.env.VERINAS_SESSION_SECRET = "x".repeat(40); });
const ADDR = getAddress("0x" + "ab".repeat(20));

describe("session tokens", () => {
  it("round-trips", () => { expect(readToken(makeToken(ADDR))).toBe(ADDR); });
  it("rejects tampering", () => {
    const [b, s] = makeToken(ADDR).split(".");
    const forged = Buffer.from(JSON.stringify({ a: getAddress("0x" + "cd".repeat(20)), e: 9999999999 })).toString("base64url");
    expect(readToken(`${forged}.${s}`)).toBeNull(); expect(readToken(`${b}.AAAA`)).toBeNull();
  });
  it("rejects expired", () => { expect(readToken(makeToken(ADDR, 0), Date.now())).toBeNull(); });
  it("rejects missing", () => { expect(readToken(undefined)).toBeNull(); });
});

describe("input validation", () => {
  it("requires tx hash for transaction analysis and address otherwise", () => {
    expect(createInvestigationSchema.safeParse({ type: "transaction_analysis", address: ADDR }).success).toBe(false);
    expect(createInvestigationSchema.safeParse({ type: "wallet_intelligence" }).success).toBe(false);
    expect(createInvestigationSchema.safeParse({ type: "wallet_intelligence", address: ADDR }).success).toBe(true);
    expect(createInvestigationSchema.safeParse({ type: "transaction_analysis", txHash: "0x" + "1".repeat(64) }).success).toBe(true);
    expect(createInvestigationSchema.safeParse({ type: "wallet_intelligence", address: "0x123" }).success).toBe(false);
    expect(createInvestigationSchema.safeParse({ type: "nope", address: ADDR }).success).toBe(false);
  });
});

describe("config", () => {
  it("refuses non-mainnet chain id", () => {
    process.env.XLAYER_CHAIN_ID = "1952";
    expect(() => getConfig()).toThrow(/196/);
    delete process.env.XLAYER_CHAIN_ID;
  });
  it("refuses a different USDT0 address", () => {
    process.env.USDT0_CONTRACT_ADDRESS = ADDR;
    expect(() => getConfig()).toThrow(/verified/);
    delete process.env.USDT0_CONTRACT_ADDRESS;
  });
  it("leaves price unset until decimals and price are provided", () => { expect(getConfig().priceUnits).toBeUndefined(); });
});

function wallet(transfers: WalletData["transfers"]): WalletData {
  return { address: ADDR, network: "X Layer Mainnet (196)", nativeBalance: { symbol: "OKB", wei: "0", formatted: "0" }, tokenBalances: [], isContract: false,
    transactions: [], transfers, limitations: [] };
}
const T = "0x" + "9".repeat(40);
const tr = (i: number, dir: "in" | "out", block: number, amt = "100") => ({ txHash: ("0x" + String(i).padStart(64, "0")) as `0x${string}`, logIndex: 0, blockNumber: block, token: T,
  from: dir === "in" ? "0x" + "e".repeat(40) : ADDR, to: dir === "in" ? ADDR : "0x" + "e".repeat(40), amountRaw: amt, source: "rpc" as const });

describe("heuristics", () => {
  it("flags repeated pass-through with explanation and evidence", () => {
    const r = riskAgent(wallet([tr(1, "in", 10), tr(2, "out", 12), tr(3, "in", 50), tr(4, "out", 55)]));
    const f = r.findings.find((x) => x.title.includes("pass-through"))!;
    expect(f.kind).toBe("interpretation"); expect(f.txHashes.length).toBeGreaterThan(0); expect(f.text).toMatch(/also with routine/);
  });
  it("does not claim ownership for repeated interaction", () => {
    const r = relationshipAgent(wallet([tr(1, "in", 1), tr(2, "in", 2), tr(3, "out", 3), tr(4, "out", 4)]));
    expect(r.findings[0].text).toMatch(/does not establish common ownership/);
  });
  it("says so when no indicators fire", () => {
    const r = riskAgent(wallet([]));
    expect(r.findings[0].title).toMatch(/No heuristic/); expect(r.limitations.some((l) => l.code === "RISK_SCOPE")).toBe(true);
  });
});

describe("free mode config", () => {
  it("is on only when price is explicitly 0", () => {
    delete process.env.VERINAS_FIXED_PRICE_USDT0; expect(getConfig().free).toBe(false);
    process.env.VERINAS_FIXED_PRICE_USDT0 = "5"; expect(getConfig().free).toBe(false);
    process.env.VERINAS_FIXED_PRICE_USDT0 = ""; expect(getConfig().free).toBe(false);
    for (const v of ["0", "0.0", "00"]) { process.env.VERINAS_FIXED_PRICE_USDT0 = v; expect(getConfig().free).toBe(true); expect(getConfig().priceUnits).toBe(0n); }
    delete process.env.VERINAS_FIXED_PRICE_USDT0;
  });
});
