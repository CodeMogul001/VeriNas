"use client";
import { use } from "react";
import { useApi, Loading, ErrorBox } from "@/components/ui";
import type { Finding, ReportBody } from "@/lib/agents/types";

const copy = (t: string) => navigator.clipboard?.writeText(t);

function F({ f, kind }: { f: Finding; kind: "fact" | "interp" }) {
  return (
    <div className={kind === "fact" ? "fact" : "interp"}>
      <strong>{f.title}</strong> <span className="pill">{f.confidence} confidence</span>
      <div>{f.text}</div>
      {f.txHashes.length > 0 && <div className="mono muted">{f.txHashes.map((h) => <div key={h}>tx {h}</div>)}</div>}
      <button className="btn ghost" style={{ marginTop: 6, padding: "4px 10px" }} onClick={() => copy(`${f.title}: ${f.text}${f.txHashes.length ? `\n${f.txHashes.join("\n")}` : ""}`)}>Copy finding</button>
    </div>
  );
}

export default function Report({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: r, error, loading } = useApi<ReportBody>(`/api/reports/${id}`);
  return (
    <main className="wrap" style={{ padding: "32px 20px" }}>
      {loading && <Loading />}{error && <ErrorBox msg={error} />}
      {r && (<>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}><h2 style={{ margin: 0 }}>Investigation report</h2><span className="pill">{r.network}</span><span className="spacer" />
          <a className="btn" href={`/api/reports/${id}?format=pdf`}>Download PDF</a></div>
        <div className="card" style={{ marginTop: 16 }}>
          <div className="mono">ID {r.investigationId}</div><div className="muted">{new Date(r.generatedAt).toLocaleString()} · {r.type.replace(/_/g, " ")}</div>
          <div className="mono">{r.subject.address ?? r.subject.txHash}</div>{r.objective && <p>Objective: {r.objective}</p>}
        </div>
        <div className="card" style={{ marginTop: 16 }}><h3>Executive summary <span className="pill warn">AI-generated</span></h3><p>{r.executiveSummary}</p><p className="muted">{r.disclaimer}</p></div>
        <div className="card" style={{ marginTop: 16 }}><h3>Confirmed on-chain facts</h3>{r.confirmedFacts.map((f) => <F key={f.id} f={f} kind="fact" />)}</div>
        {r.interpretations.length > 0 && <div className="card" style={{ marginTop: 16 }}><h3>Interpretations and hypotheses</h3>{r.interpretations.map((f) => <F key={f.id} f={f} kind="interp" />)}</div>}
        {r.riskIndicators.length > 0 && <div className="card" style={{ marginTop: 16 }}><h3>Risk indicators</h3>{r.riskIndicators.map((f) => <F key={f.id} f={f} kind={f.kind === "fact" ? "fact" : "interp"} />)}</div>}
        {r.flow && r.flow.edges.length > 0 && <div className="card" style={{ marginTop: 16, overflowX: "auto" }}><h3>Fund flow (ERC-20, depth {r.flow.maxDepth}){r.flow.truncated && " · incomplete"}</h3>
          <table><thead><tr><th>Depth</th><th>From</th><th>To</th><th>Token</th><th>Raw amount</th><th>Tx</th></tr></thead><tbody>
            {r.flow.edges.map((e, i) => <tr key={i}><td>{e.depth}</td><td className="mono">{e.from}</td><td className="mono">{e.to}</td><td className="mono">{e.token.slice(0, 10)}…</td><td className="mono">{e.amountRaw}</td><td className="mono">{e.txHash.slice(0, 12)}…</td></tr>)}</tbody></table></div>}
        <div className="card" style={{ marginTop: 16 }}><h3>Transaction references</h3>{r.txReferences.length ? r.txReferences.map((h) => <div key={h} className="mono">{h}</div>) : <p className="muted">None.</p>}</div>
        <div className="card" style={{ marginTop: 16 }}><h3>Data limitations</h3><ul>{r.limitations.map((l, i) => <li key={i}>{l.message}</li>)}</ul></div>
      </>)}
    </main>
  );
}
