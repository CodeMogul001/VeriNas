"use client";
import Link from "next/link";
import { useApi, StatusPill, PAY_LABEL, short, Loading, ErrorBox } from "@/components/ui";

type Item = { id: string; type: string; subject_address: string | null; subject_tx_hash: string | null; status: string; payment_status: string; created_at: string; has_report: boolean };

export default function Dashboard() {
  const me = useApi<{ address: string | null }>("/api/me");
  const { data, error, loading } = useApi<{ items: Item[] }>("/api/investigations");
  const items = data?.items ?? [];
  const n = (f: (i: Item) => boolean) => items.filter(f).length;
  return (
    <main className="wrap" style={{ padding: "32px 20px" }}>
      <h2>Dashboard</h2>
      {loading && <Loading />}
      {error && <ErrorBox msg={error} />}
      {data && (<>
        <div className="grid g3">
          <div className="card"><div className="muted">Total investigations</div><div className="stat">{items.length}</div></div>
          <div className="card"><div className="muted">Completed</div><div className="stat">{n((i) => i.status === "completed")}</div></div>
          <div className="card"><div className="muted">Pending</div><div className="stat">{n((i) => !["completed", "failed"].includes(i.status))}</div></div>
        </div>
        <div className="grid g2" style={{ marginTop: 16 }}>
          <div className="card"><h3>Connected wallet</h3><div className="mono">{me.data?.address ?? "—"}</div><p className="muted">Network: X Layer Mainnet (196)</p>
            <Link className="btn" href="/investigate">New investigation</Link></div>
          <div className="card"><h3>Recent reports</h3>
            {items.filter((i) => i.has_report).slice(0, 5).map((i) => <div key={i.id}><Link href={`/reports/${i.id}`}>{i.type.replace(/_/g, " ")} · <span className="mono">{short(i.subject_address ?? i.subject_tx_hash)}</span></Link></div>)}
            {!items.some((i) => i.has_report) && <p className="muted">No completed reports yet.</p>}</div>
        </div>
        <div className="card" style={{ marginTop: 16 }}><h3>Recent activity</h3>
          {items.length === 0 ? <p className="muted">No investigations yet.</p> :
            <table><thead><tr><th>Subject</th><th>Type</th><th>Payment</th><th>Status</th></tr></thead><tbody>
              {items.slice(0, 8).map((i) => <tr key={i.id}><td className="mono"><Link href={`/investigate?resume=${i.id}`}>{short(i.subject_address ?? i.subject_tx_hash)}</Link></td><td>{i.type.replace(/_/g, " ")}</td><td>{PAY_LABEL[i.payment_status]}</td><td><StatusPill s={i.status} /></td></tr>)}
            </tbody></table>}
        </div>
      </>)}
    </main>
  );
}
