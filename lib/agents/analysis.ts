import { formatUnits, getAddress } from "viem";
import type { WalletData, TxData, TransferFact } from "@/lib/chain/data";
import { getWalletData } from "@/lib/chain/data";
import type { AgentOutput, Finding, FlowEdge } from "./types";

let n = 0;
const fid = (p: string) => `${p}-${++n}`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** Agent 1 — Wallet Intelligence (deterministic facts; no model involved). */
export function walletAgent(w: WalletData): AgentOutput {
  const f: Finding[] = [];
  f.push({ id: fid("w"), agent: "wallet", kind: "fact", title: "Native balance", confidence: "high", txHashes: [], addresses: [w.address],
    text: `${w.address} holds ${w.nativeBalance.formatted} OKB on X Layer mainnet (read from RPC at report time).` });
  for (const t of w.tokenBalances)
    f.push({ id: fid("w"), agent: "wallet", kind: "fact", title: `${t.symbol} balance`, confidence: "high", txHashes: [], addresses: [w.address, t.token],
      text: `Holds ${t.formatted} ${t.symbol} (token ${t.token}).` });
  f.push({ id: fid("w"), agent: "wallet", kind: "fact", title: "Account type", confidence: "high", txHashes: [], addresses: [w.address],
    text: w.isContract ? "The address has contract code (it is a smart contract)." : "The address has no contract code (externally owned account)." });

  const counts = new Map<string, { n: number; hashes: Set<string> }>();
  for (const t of w.transfers) {
    const other = t.from.toLowerCase() === w.address.toLowerCase() ? t.to : t.from;
    const c = counts.get(other) ?? { n: 0, hashes: new Set() };
    c.n++; c.hashes.add(t.txHash); counts.set(other, c);
  }
  const top = [...counts.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 5);
  if (top.length)
    f.push({ id: fid("w"), agent: "wallet", kind: "fact", title: "Most frequent token counterparties", confidence: "high",
      txHashes: top.flatMap(([, c]) => [...c.hashes].slice(0, 2)), addresses: top.map(([a]) => a),
      text: top.map(([a, c]) => `${a} (${c.n} transfers)`).join("; ") + ` — within the scanned window (${w.transfers.length} transfers).` });
  if (w.transactions.length)
    f.push({ id: fid("w"), agent: "wallet", kind: "fact", title: "Indexed transaction history", confidence: "high",
      txHashes: w.transactions.slice(0, 5).map((t) => t.hash), addresses: [w.address],
      text: `${w.transactions.length} transactions retrieved from the explorer API; newest at block ${Math.max(...w.transactions.map((t) => t.blockNumber))}.` });
  return { findings: f, limitations: w.limitations };
}

/** Agent 2 — Transaction Investigation. */
export function transactionAgent(t: TxData): AgentOutput {
  const f: Finding[] = [];
  f.push({ id: fid("t"), agent: "transaction", kind: "fact", title: "Transaction execution", confidence: "high", txHashes: [t.tx.hash],
    addresses: [t.tx.from, ...(t.tx.to ? [t.tx.to] : [])],
    text: `Tx ${t.tx.hash} in block ${t.tx.blockNumber}: from ${t.tx.from} to ${t.tx.to ?? "(contract creation)"}, native value ${formatUnits(BigInt(t.tx.valueWei), 18)} OKB, status ${t.tx.status ?? "unknown"}, ${t.confirmations} confirmations${t.gasUsed ? `, gas used ${t.gasUsed}` : ""}.` });
  if (t.tx.isContractCall)
    f.push({ id: fid("t"), agent: "transaction", kind: "fact", title: "Contract interaction", confidence: "high", txHashes: [t.tx.hash], addresses: t.tx.to ? [t.tx.to] : [],
      text: `Recipient is a contract${t.inputSelector ? `; call selector ${t.inputSelector}` : ""}. The function name is not decoded (no ABI available).` });
  for (const tr of t.transfers.slice(0, 15))
    f.push({ id: fid("t"), agent: "transaction", kind: "fact", title: "ERC-20 transfer event", confidence: "high", txHashes: [t.tx.hash], addresses: [tr.from, tr.to, tr.token],
      text: `Token ${tr.token}: ${tr.from} → ${tr.to}, raw amount ${tr.amountRaw} (log ${tr.logIndex}).` });
  if (t.transfers.length > 15) t.limitations.push({ code: "TRUNCATED", message: `Only the first 15 of ${t.transfers.length} transfer events are listed.` });
  return { findings: f, limitations: t.limitations };
}

/** Agent 3 — Fund Flow: BFS over outgoing ERC-20 transfers within the scan window. */
export async function fundFlowAgent(root: WalletData, maxDepth: number, maxNodes = 12): Promise<AgentOutput> {
  const limitations = [...root.limitations.filter((l) => l.code !== "TOKEN_COVERAGE")];
  const edges: FlowEdge[] = [];
  const visited = new Set([root.address.toLowerCase()]);
  let frontier: WalletData[] = [root];
  let truncated = false;
  for (let depth = 1; depth <= maxDepth; depth++) {
    const next: WalletData[] = [];
    for (const w of frontier) {
      const out = w.transfers.filter((t) => t.from.toLowerCase() === w.address.toLowerCase());
      for (const t of out.slice(0, 20)) {
        edges.push({ from: t.from, to: t.to, token: t.token, amountRaw: t.amountRaw, txHash: t.txHash, depth });
        const key = t.to.toLowerCase();
        if (visited.has(key)) continue;
        if (visited.size >= maxNodes) { truncated = true; continue; }
        visited.add(key);
        if (depth < maxDepth) next.push(await getWalletData(t.to, { windowBlocks: 100_000n }));
      }
    }
    frontier = next;
    if (!frontier.length) break;
  }
  if (truncated) limitations.push({ code: "NODE_LIMIT", message: `Tracing stopped expanding after ${maxNodes} addresses; some paths are incomplete.` });
  limitations.push({ code: "FLOW_SCOPE", message: `Flow covers ERC-20 transfers only (native OKB transfers are not traced), to depth ${maxDepth}. Paths beyond the scan window are not visible. Contracts/exchanges are not distinguished from private wallets.` });
  const findings: Finding[] = [];
  if (edges.length) {
    const dests = new Map<string, number>();
    for (const e of edges) dests.set(e.to, (dests.get(e.to) ?? 0) + 1);
    const topD = [...dests.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    findings.push({ id: fid("f"), agent: "fund_flow", kind: "fact", title: "Observed outgoing token paths", confidence: "high",
      txHashes: edges.slice(0, 10).map((e) => e.txHash), addresses: [root.address, ...topD.map(([a]) => a)],
      text: `${edges.length} outgoing token transfers were traced from ${root.address} across ${visited.size} addresses. Most frequent recipients: ${topD.map(([a, c]) => `${short(a)} (${c})`).join(", ")}.` });
  } else {
    findings.push({ id: fid("f"), agent: "fund_flow", kind: "fact", title: "No outgoing token transfers found", confidence: "medium", txHashes: [], addresses: [root.address],
      text: "No outgoing ERC-20 transfers were found in the scanned window. This does not rule out native OKB transfers or older activity." });
  }
  return { findings, limitations, flow: { edges, truncated, maxDepth } };
}

/** Agent 4 — Wallet Relationship: transparent heuristics only; never asserts common ownership. */
export function relationshipAgent(w: WalletData): AgentOutput {
  const me = w.address.toLowerCase();
  const stats = new Map<string, { sent: number; recv: number; hashes: string[] }>();
  for (const t of w.transfers) {
    const out = t.from.toLowerCase() === me;
    const other = out ? t.to : t.from;
    const s = stats.get(other) ?? { sent: 0, recv: 0, hashes: [] };
    out ? s.sent++ : s.recv++; s.hashes.push(t.txHash); stats.set(other, s);
  }
  const findings: Finding[] = [];
  const twoWay = [...stats.entries()].filter(([, s]) => s.sent >= 2 && s.recv >= 2);
  if (twoWay.length)
    findings.push({ id: fid("r"), agent: "relationship", kind: "interpretation", title: "Repeated two-way interaction", confidence: "medium",
      txHashes: twoWay.flatMap(([, s]) => s.hashes.slice(0, 2)), addresses: twoWay.map(([a]) => a),
      text: `Addresses with ≥2 transfers in each direction with the subject: ${twoWay.map(([a, s]) => `${a} (${s.sent} out / ${s.recv} in)`).join("; ")}. Repeated interaction shows a relationship in activity only; it does not establish common ownership.` });
  const oneWay = [...stats.entries()].filter(([, s]) => s.sent + s.recv >= 5);
  if (oneWay.length)
    findings.push({ id: fid("r"), agent: "relationship", kind: "fact", title: "High-frequency counterparties", confidence: "high",
      txHashes: oneWay.flatMap(([, s]) => s.hashes.slice(0, 1)), addresses: oneWay.map(([a]) => a),
      text: `${oneWay.length} address(es) have ≥5 transfers with the subject in the scanned window.` });
  const lim = [...w.limitations, { code: "REL_SCOPE", message: "Relationship analysis uses only the subject's own transfer set; shared-counterparty analysis across other wallets was not performed." }];
  return { findings, limitations: lim };
}

/** Agent 5 — Risk Intelligence: explainable indicators, each with evidence and confidence. */
export function riskAgent(w: WalletData): AgentOutput {
  const me = w.address.toLowerCase();
  const f: Finding[] = [];
  const byToken = new Map<string, TransferFact[]>();
  for (const t of w.transfers) { const l = byToken.get(t.token) ?? []; l.push(t); byToken.set(t.token, l); }

  // Pass-through: inbound followed by outbound of equal amount within a short block span.
  for (const [token, list] of byToken) {
    const ins = list.filter((t) => t.to.toLowerCase() === me), outs = list.filter((t) => t.from.toLowerCase() === me);
    const pairs: [TransferFact, TransferFact][] = [];
    for (const i of ins) {
      const o = outs.find((x) => x.amountRaw === i.amountRaw && x.blockNumber >= i.blockNumber && x.blockNumber - i.blockNumber <= 300);
      if (o) pairs.push([i, o]);
    }
    if (pairs.length >= 2)
      f.push({ id: fid("k"), agent: "risk", kind: "interpretation", title: "Rapid pass-through pattern", confidence: pairs.length >= 4 ? "medium" : "low",
        txHashes: pairs.slice(0, 4).flatMap(([a, b]) => [a.txHash, b.txHash]), addresses: [w.address, token],
        text: `${pairs.length} cases where an incoming transfer of token ${token} was followed by an outgoing transfer of the identical amount within ~300 blocks. This pattern is consistent with relaying/forwarding, but also with routine payments or exchange deposits. Raised because identical-amount rapid forwarding repeated ${pairs.length} times.` });
  }
  const cps = new Set(w.transfers.map((t) => (t.from.toLowerCase() === me ? t.to : t.from).toLowerCase()));
  if (w.transfers.length >= 20 && cps.size / w.transfers.length > 0.8)
    f.push({ id: fid("k"), agent: "risk", kind: "interpretation", title: "Many distinct counterparties", confidence: "low",
      txHashes: w.transfers.slice(0, 3).map((t) => t.txHash), addresses: [w.address],
      text: `${cps.size} distinct counterparties across ${w.transfers.length} transfers (ratio ${(cps.size / w.transfers.length).toFixed(2)}). This can indicate distribution/airdrop activity or a service wallet; it is not by itself evidence of wrongdoing.` });
  const zero = w.transfers.filter((t) => t.amountRaw === "0");
  if (zero.length >= 3)
    f.push({ id: fid("k"), agent: "risk", kind: "fact", title: "Zero-value token transfers", confidence: "high",
      txHashes: zero.slice(0, 3).map((t) => t.txHash), addresses: [w.address],
      text: `${zero.length} zero-amount ERC-20 transfer events involve this address. Zero-value transfers are sometimes used for address-poisoning, but also occur in normal contract flows.` });
  const lim = [...w.limitations, { code: "RISK_SCOPE", message: "No external risk/sanctions/label database was consulted. Absence of indicators is not evidence of safety." }];
  if (!f.length) f.push({ id: fid("k"), agent: "risk", kind: "fact", title: "No heuristic indicators raised", confidence: "low", txHashes: [], addresses: [w.address],
    text: "None of the implemented heuristics fired on the available data. Coverage is limited (see limitations)." });
  return { findings: f, limitations: lim };
}

export { getAddress };
