import PDFDocument from "pdfkit";
import type { Finding, ReportBody } from "@/lib/agents/types";

const ACCENT = "#7778C8", TEXT = "#24243A", MUTED = "#77788D";

export function renderReportPdf(r: ReportBody): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50, info: { Title: `VeriNas Report ${r.investigationId}`, Author: "VeriNas" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const h = (t: string) => { doc.moveDown(0.8).font("Helvetica-Bold").fontSize(13).fillColor(ACCENT).text(t).moveDown(0.2); };
    const p = (t: string, mono = false) => doc.font(mono ? "Courier" : "Helvetica").fontSize(mono ? 8 : 10).fillColor(TEXT).text(t);
    const finding = (f: Finding) => {
      doc.font("Helvetica-Bold").fontSize(10).fillColor(TEXT).text(`${f.title}  [${f.confidence} confidence]`);
      p(f.text);
      if (f.txHashes.length) { doc.fillColor(MUTED); p(f.txHashes.map((x) => `tx ${x}`).join("\n"), true); }
      doc.moveDown(0.5);
    };

    doc.font("Helvetica-Bold").fontSize(22).fillColor(ACCENT).text("VeriNas");
    doc.font("Helvetica").fontSize(10).fillColor(MUTED).text("Understand the activity. Follow the money. Discover the connections.");
    doc.moveDown().font("Helvetica-Bold").fontSize(16).fillColor(TEXT).text("Investigation Report");
    p(`Investigation ID: ${r.investigationId}`);
    p(`Generated: ${r.generatedAt}`);
    p(`Network: ${r.network}`);
    p(`Type: ${r.type}`);
    if (r.subject.address) p(`Subject wallet: ${r.subject.address}`);
    if (r.subject.txHash) p(`Subject transaction: ${r.subject.txHash}`);
    if (r.objective) p(`Objective: ${r.objective}`);

    h("Executive summary (AI-generated interpretation)");
    p(r.executiveSummary);
    doc.moveDown(0.3).fillColor(MUTED).fontSize(8).text(r.disclaimer);

    h("Confirmed on-chain facts"); r.confirmedFacts.forEach(finding);
    if (r.interpretations.length) { h("Interpretations and hypotheses"); r.interpretations.forEach(finding); }
    if (r.riskIndicators.length) { h("Risk indicators"); r.riskIndicators.forEach(finding); }
    if (r.flow?.edges.length) {
      h("Fund-flow paths (ERC-20 transfers)");
      for (const e of r.flow.edges.slice(0, 40)) p(`d${e.depth}  ${e.from} -> ${e.to}  token ${e.token}  raw ${e.amountRaw}\n    tx ${e.txHash}`, true);
      if (r.flow.edges.length > 40) p(`… ${r.flow.edges.length - 40} more edges omitted from PDF.`);
    }
    h("Supporting transaction references"); r.txReferences.length ? p(r.txReferences.join("\n"), true) : p("None.");
    h("Data limitations"); r.limitations.forEach((l) => p(`• ${l.message}`));
    doc.moveDown().fillColor(MUTED).fontSize(8).text(`AI model: ${r.aiModel}. VeriNas reports describe observed activity; they are not legal, financial or compliance determinations.`);
    doc.end();
  });
}
