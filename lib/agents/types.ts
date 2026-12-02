import type { Limitation } from "@/lib/chain/data";

export type Confidence = "low" | "medium" | "high";

/** A fact is computed by code from retrieved chain data. An interpretation is model/heuristic reasoning about facts. */
export interface Finding {
  id: string;
  agent: "wallet" | "transaction" | "fund_flow" | "relationship" | "risk";
  kind: "fact" | "interpretation";
  title: string;
  text: string;
  confidence: Confidence;
  txHashes: string[];
  addresses: string[];
}

export interface FlowEdge { from: string; to: string; token: string; amountRaw: string; txHash: string; depth: number }

export interface AgentOutput {
  findings: Finding[];
  limitations: Limitation[];
  flow?: { edges: FlowEdge[]; truncated: boolean; maxDepth: number };
}

export interface EvidenceSet { txHashes: Set<string>; addresses: Set<string> }

export interface ReportBody {
  investigationId: string;
  generatedAt: string;
  network: "X Layer Mainnet (196)";
  type: string;
  subject: { address?: string; txHash?: string };
  objective?: string;
  executiveSummary: string;
  confirmedFacts: Finding[];
  interpretations: Finding[];
  riskIndicators: Finding[];
  flow?: AgentOutput["flow"];
  txReferences: string[];
  limitations: Limitation[];
  aiModel: string;
  disclaimer: string;
}
