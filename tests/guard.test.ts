import { describe, it, expect } from "vitest";
import { buildEvidence, filterModelItems, findUnsupportedRefs } from "@/lib/agents/guard";
import { buildReport } from "@/lib/agents/report";
import type { AgentOutput, Finding } from "@/lib/agents/types";

const A = "0x" + "a".repeat(40), B = "0x" + "b".repeat(40), C = "0x" + "c".repeat(40);
const H1 = "0x" + "1".repeat(64), H2 = "0x" + "2".repeat(64);
const f: Finding = { id: "x", agent: "wallet", kind: "fact", title: "t", text: "fact", confidence: "high", txHashes: [H1], addresses: [A, B] };

describe("evidence guard", () => {
  const ev = buildEvidence([f]);
  it("flags invented hashes/addresses in text", () => {
    expect(findUnsupportedRefs(`see ${H2}`, ev)).toHaveLength(1);
    expect(findUnsupportedRefs(`see ${H1} and ${A}`, ev)).toHaveLength(0);
    expect(findUnsupportedRefs(`sent to ${C}`, ev)).toHaveLength(1);
  });
  it("drops model items with unsupported refs", () => {
    const { kept, dropped } = filterModelItems([
      { text: "ok", txHashes: [H1], addresses: [A] },
      { text: "bad", txHashes: [H2], addresses: [] },
      { text: `mentions ${C}`, txHashes: [], addresses: [] },
    ], ev);
    expect(kept).toHaveLength(1); expect(dropped).toBe(2);
  });
});

describe("buildReport", () => {
  const outputs: AgentOutput[] = [{ findings: [f], limitations: [{ code: "L", message: "limited" }] }];
  const base = { investigationId: "i", type: "wallet_intelligence", subject: { address: A }, outputs };
  it("keeps only evidenced model output and records dropped items", async () => {
    const r = await buildReport({ ...base, model: async () => ({ executiveSummary: "Summary.", interpretations: [
      { title: "good", text: "x", confidence: "low", txHashes: [H1], addresses: [] },
      { title: "bad", text: "y", confidence: "low", txHashes: [H2], addresses: [] }] }) });
    expect(r.interpretations.map((i) => i.title)).toEqual(["good"]);
    expect(r.limitations.some((l) => l.code === "MODEL_FILTER")).toBe(true);
    expect(r.confirmedFacts).toHaveLength(1);
  });
  it("rejects a summary that invents a hash", async () => {
    await expect(buildReport({ ...base, model: async () => ({ executiveSummary: `Tx ${H2} did it`, interpretations: [] }) })).rejects.toThrow();
  });
  it("propagates model failure (no fabricated fallback)", async () => {
    await expect(buildReport({ ...base, model: async () => { throw new Error("down"); } })).rejects.toThrow("down");
  });
});
