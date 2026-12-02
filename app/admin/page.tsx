"use client";
import { useApi, Loading, ErrorBox } from "@/components/ui";

export default function Admin() {
  const { data, error, loading } = useApi<any>("/api/admin/stats");
  return (
    <main className="wrap" style={{ padding: "32px 20px" }}>
      <h2>Admin</h2>{loading && <Loading />}{error && <ErrorBox msg={error} />}
      {data && (<>
        <div className="grid g3">
          {data.byStatus.map((s: any) => <div className="card" key={s.status}><div className="muted">{s.status}</div><div className="stat">{s.n}</div></div>)}
          <div className="card"><div className="muted">Verified payments</div><div className="stat">{data.verifiedPayments.n}</div><div className="mono muted">{data.verifiedPayments.units} base units</div></div>
        </div>
        <div className="grid g2" style={{ marginTop: 16 }}>
          <div className="card"><h3>Payment configuration</h3><table><tbody>{Object.entries(data.config).map(([k, v]) => <tr key={k}><th>{k}</th><td className="mono">{String(v ?? "unset")}</td></tr>)}</tbody></table>
            {!data.readiness.ready && <div className="banner">Blockers: {data.readiness.blockers.join("; ")}</div>}</div>
          <div className="card"><h3>System health</h3><table><tbody>{Object.entries(data.health).map(([k, v]) => <tr key={k}><th>{k}</th><td>{String(v)}</td></tr>)}</tbody></table>
            <h3>AI agents</h3><p>Gemini configured: {String(data.agents.geminiConfigured)} · Explorer API configured: {String(data.agents.explorerApiConfigured)}</p></div>
        </div>
        <div className="card" style={{ marginTop: 16 }}><h3>Investigation queue</h3>{data.queue.length ? <table><tbody>{data.queue.map((q: any) => <tr key={q.id}><td className="mono">{q.id}</td><td>{q.type}</td><td>{q.status}</td></tr>)}</tbody></table> : <p className="muted">Queue empty.</p>}</div>
        <div className="card" style={{ marginTop: 16 }}><h3>Recent payment events</h3><table><tbody>{data.recentPaymentEvents.map((e: any, i: number) => <tr key={i}><td>{new Date(e.at).toLocaleString()}</td><td>{e.action}</td><td className="mono">{e.investigation_id}</td></tr>)}</tbody></table></div>
      </>)}
    </main>
  );
}
