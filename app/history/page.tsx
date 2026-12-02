"use client";
import Link from "next/link";
import { useState } from "react";
import { useApi, StatusPill, PAY_LABEL, STATUS_LABEL, Loading, ErrorBox } from "@/components/ui";

type Item = { id: string; type: string; subject_address: string | null; subject_tx_hash: string | null; status: string; payment_status: string; created_at: string; has_report: boolean };

export default function History() {
  const [q, setQ] = useState(""); const [status, setStatus] = useState("");
  const { data, error, loading } = useApi<{ items: Item[] }>(`/api/investigations?q=${encodeURIComponent(q)}${status ? `&status=${status}` : ""}`);
  return (
    <main className="wrap" style={{ padding: "32px 20px" }}>
      <h2>Investigation history</h2>
      <div className="grid g2"><div><label htmlFor="q">Search address, hash or ID</label><input id="q" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div><label htmlFor="st">Status</label><select id="st" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div></div>
      <div className="card" style={{ marginTop: 16, overflowX: "auto" }}>
        {loading && <Loading />}{error && <ErrorBox msg={error} />}
        {data && <table><thead><tr><th>ID</th><th>Subject</th><th>Type</th><th>Payment</th><th>Status</th><th>Created</th><th>Report</th></tr></thead><tbody>
          {data.items.map((i) => <tr key={i.id}><td className="mono">{i.id.slice(0, 8)}</td><td className="mono">{i.subject_address ?? i.subject_tx_hash}</td><td>{i.type.replace(/_/g, " ")}</td>
            <td>{PAY_LABEL[i.payment_status]}</td><td><StatusPill s={i.status} /></td><td>{new Date(i.created_at).toLocaleString()}</td>
            <td>{i.has_report ? <Link href={`/reports/${i.id}`}>Open</Link> : i.status === "awaiting_payment" || i.status === "queued" ? <Link href={`/investigate?resume=${i.id}`}>Continue</Link> : "—"}</td></tr>)}
          {!data.items.length && <tr><td colSpan={7} className="muted">No matching investigations.</td></tr>}
        </tbody></table>}
      </div>
    </main>
  );
}
