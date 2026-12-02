"use client";
import { useApi, Loading, ErrorBox, short } from "@/components/ui";

type Item = { id: string; payment_status: string; subject_address: string | null; created_at: string };
export default function Settings() {
  const me = useApi<{ address: string | null }>("/api/me");
  const cfg = useApi<{ network: { name: string; chainId: number }; payment: { token: string; contract: string | null } }>("/api/config");
  const inv = useApi<{ items: Item[] }>("/api/investigations");
  return (
    <main className="wrap" style={{ padding: "32px 20px" }}>
      <h2>Wallet and account</h2>
      {(me.loading || cfg.loading) && <Loading />}
      <div className="grid g2">
        <div className="card"><h3>Connected wallet</h3><div className="mono">{me.data?.address ?? "Not signed in"}</div></div>
        <div className="card"><h3>Network status</h3><p>{cfg.data?.network.name} · chain {cfg.data?.network.chainId}</p><p className="muted">Transactions on any other network are blocked.</p></div>
      </div>
      <div className="card" style={{ marginTop: 16 }}><h3>Payment history</h3>
        {inv.error ? <ErrorBox msg={inv.error} /> : <table><thead><tr><th>Investigation</th><th>Payment</th><th>Date</th></tr></thead><tbody>
          {(inv.data?.items ?? []).filter((i) => i.payment_status !== "none").map((i) => <tr key={i.id}><td className="mono">{short(i.id)}</td><td>{i.payment_status}</td><td>{new Date(i.created_at).toLocaleString()}</td></tr>)}</tbody></table>}</div>
      <div className="card" style={{ marginTop: 16 }}><h3>Security</h3><ul>
        <li>Sign-in uses a wallet signature that cannot move funds.</li>
        <li>VeriNas never asks for or stores private keys or recovery phrases. If anything asks you for one, stop.</li>
        <li>Approvals are for the exact price only. You can review or revoke allowances in your wallet.</li>
        <li>Sessions expire after 8 hours.</li></ul></div>
    </main>
  );
}
