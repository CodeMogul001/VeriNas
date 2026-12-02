import { getConfig } from "@/lib/config";
import { buildEvidence, filterModelItems, findUnsupportedRefs } from "./guard";
import type { AgentOutput, Finding, ReportBody } from "./types";
import type { Limitation } from "@/lib/chain/data";

export const DISCLAIMER =
  "Confirmed facts are computed from on-chain data retrieved at report time. Interpretations and risk indicators are heuristic or AI-generated hypotheses, not accusations or legal conclusions. Coverage limits are listed below.";

interface ModelOut {
  executiveSummary: string;
  interpretations: { title: string; text: string; confidence: "low" | "medium" | "high"; txHashes: string[]; addresses: string[] }[];
}

const SCHEMA = {
  type: "OBJECT",
  properties: {
    executiveSummary: { type: "STRING" },
    interpretations: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" }, text: { type: "STRING" }, confidence: { type: "STRING", enum: ["low", "medium", "high"] },
          txHashes: { type: "ARRAY", items: { type: "STRING" } }, addresses: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["title", "text", "confidence", "txHashes", "addresses"],
      },
    },
  },
  required: ["executiveSummary", "interpretations"],
};

const SYSTEM = `You are the VeriNas Intelligence Report Agent. You receive structured findings computed from real X Layer mainnet data.
Rules: (1) Use ONLY the transaction hashes and addresses present in the input; never invent any. (2) Do not state balances or amounts that are not in the input.
(3) Do not accuse anyone or call a wallet criminal; describe patterns and alternative benign explanations. (4) Never claim common ownership from shared activity.
(5) Mention uncertainty and the listed limitations in the summary. (6) You have no knowledge of payment status; do not discuss payments.
Write a concise executive summary (<= 180 words) and up to 4 additional interpretations, each citing supporting txHashes/addresses from the input.`;

export async function callGemini(payload: unknown): Promise<ModelOut> {
  const cfg = getConfig();
  if (!cfg.geminiKey || !cfg.geminiModel) throw new Error("Gemini is not configured (GEMINI_API_KEY / GEMINI_MODEL)");
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.geminiModel)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": cfg.geminiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: "user", parts: [{ text: JSON.stringify(payload) }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0.2 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const j = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = j.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini returned no content");
  const parsed = JSON.parse(text) as ModelOut;
  if (typeof parsed.executiveSummary !== "string" || !Array.isArray(parsed.interpretations)) throw new Error("Gemini output failed schema validation");
  return parsed;
}

export interface BuildReportInput {
  investigationId: string; type: string; objective?: string;
  subject: { address?: string; txHash?: string };
  outputs: AgentOutput[];
  model?: (payload: unknown) => Promise<ModelOut>;
}

export async function buildReport(i: BuildReportInput): Promise<ReportBody> {
  const all = i.outputs.flatMap((o) => o.findings);
  // de-duplicate by (title,text)
  const seen = new Set<string>();
  const findings = all.filter((f) => { const k = f.title + f.text; if (seen.has(k)) return false; seen.add(k); return true; });
  const limitations: Limitation[] = [];
  const lseen = new Set<string>();
  for (const l of i.outputs.flatMap((o) => o.limitations)) { const k = l.code + l.message; if (!lseen.has(k)) { lseen.add(k); limitations.push(l); } }

  const ev = buildEvidence(findings, { txHashes: i.subject.txHash ? [i.subject.txHash] : [], addresses: i.subject.address ? [i.subject.address] : [] });
  const call = i.model ?? callGemini;
  const out = await call({ type: i.type, objective: i.objective, subject: i.subject, findings, limitations });

  const unsupported = findUnsupportedRefs(out.executiveSummary, ev);
  if (unsupported.length) throw new Error(`Model summary referenced data not in evidence (${unsupported.length} item(s)); report rejected`);

  const { kept, dropped } = filterModelItems(out.interpretations, ev);
  if (dropped) limitations.push({ code: "MODEL_FILTER", message: `${dropped} AI-generated item(s) were discarded because they referenced hashes/addresses outside the retrieved evidence.` });
  const modelFindings: Finding[] = kept.slice(0, 4).map((m, idx) => ({
    id: `m-${idx + 1}`, agent: "risk", kind: "interpretation", title: m.title, text: m.text, confidence: m.confidence, txHashes: m.txHashes, addresses: m.addresses,
  }));

  const facts = findings.filter((f) => f.kind === "fact" && f.agent !== "risk");
  const interps = [...findings.filter((f) => f.kind === "interpretation" && f.agent !== "risk"), ...modelFindings];
  const risks = findings.filter((f) => f.agent === "risk");
  const txRefs = [...new Set([...facts, ...interps, ...risks].flatMap((f) => f.txHashes.map((h) => h.toLowerCase())))];

  return {
    investigationId: i.investigationId, generatedAt: new Date().toISOString(), network: "X Layer Mainnet (196)",
    type: i.type, subject: i.subject, objective: i.objective,
    executiveSummary: out.executiveSummary, confirmedFacts: facts, interpretations: interps, riskIndicators: risks,
    flow: i.outputs.find((o) => o.flow)?.flow, txReferences: txRefs, limitations,
    aiModel: getConfigModelSafe(), disclaimer: DISCLAIMER,
  };
}

function getConfigModelSafe() { try { return getConfig().geminiModel ?? "unspecified"; } catch { return "unspecified"; } }
