"use client";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { formatUnits, type Hex } from "viem";
import { INVESTIGATION_TYPES, TYPE_LABELS, type InvestigationType } from "@/lib/chain/validate";
import { investigationIdToBytes32 } from "@/lib/payments/verify";
import { approveExact, currentAccount, payInvestigation, readAllowance } from "@/lib/client/wallet";
import { ErrorBox, StatusPill } from "@/components/ui";

type Cfg = { free?: boolean; freeDailyLimit?: number; ready: boolean; blockers: string[]; network: { name: string; chainId: number; explorerUrl: string };
  payment: { token: Hex; symbol: string; decimals: number | null; price: string | null; priceUnits: string | null; contract: Hex | null; treasury: Hex | null } };
type Inv = { id: string; status: string; payment_status: string; payment_failure?: string; error?: string; price_units: string; type: string };

function Inner() {
  const resume = useSearchParams().get("resume");
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [type, setType] = useState<InvestigationType>("wallet_intelligence");
  const [subject, setSubject] = useState(""); const [objective, setObjective] = useState(""); const [depth, setDepth] = useState(2);
  const [id, setId] = useState<string | null>(resume);
  const [inv, setInv] = useState<Inv | null>(null);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(""); const [err, setErr] = useState(""); const [note, setNote] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => { fetch("/api/config").then((r) => r.json()).then(setCfg); }, []);
  const refresh = useCallback(async (iid: string) => {
    const r = await fetch(`/api/investigations/${iid}`); const j = await r.json();
    if (!r.ok) { setErr(j.error); return null; }
    setInv(j); return j as Inv;
  }, []);
  useEffect(() => { if (id) refresh(id); return () => clearTimeout(timer.current); }, [id, refresh]);

  const poll = useCallback((iid: string) => {
    timer.current = setTimeout(async () => {
      const j = await refresh(iid);
      if (j && !["completed", "failed"].includes(j.status)) poll(iid);
    }, 3000);
  }, [refresh]);
  useEffect(() => { if (inv && inv.status === "processing") poll(inv.id); }, [inv?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function create() {
    setErr(""); setBusy("create");
    const body: Record<string, unknown> = { type, objective: objective || undefined, maxDepth: type === "fund_flow" ? depth : undefined };
    if (type === "transaction_analysis") body.txHash = subject.trim(); else body.address = subject.trim();
    const r = await fetch("/api/investigations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json(); setBusy("");
    if (!r.ok) { setErr(j.blockers ? `${j.error}: ${j.blockers.join("; ")}` : j.error); return; }
    setId(j.id);
  }

  async function verifyLoop(txHash: Hex, iid: string) {
    for (let i = 0; i < 40; i++) {
      const r = await fetch("/api/payments/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ investigationId: iid, txHash }) });
      const j = await r.json();
      if (r.ok && j.paymentStatus === "verified") return true;
      if (r.status === 202) { setNote(j.reason ?? "Waiting for confirmations…"); await new Promise((s) => setTimeout(s, 4000)); continue; }
      throw new Error(j.reason ?? j.error ?? "Payment could not be verified");
    }
    throw new Error("Timed out waiting for confirmations. Re-check later from History.");
  }

  async function payFlow() {
    if (!cfg || !inv || !cfg.payment.contract) return;
    setErr(""); setNote("");
    try {
      const acct = await currentAccount(); if (!acct) throw new Error("Connect your wallet first");
      const price = BigInt(inv.price_units);
      setBusy("approve");
      const allowance = await readAllowance(cfg.payment.token, acct, cfg.payment.contract);
      if (allowance < price) { setNote("Confirm the approval in your wallet…"); await approveExact(cfg.payment.token, cfg.payment.contract, price, acct); setNote("Approval sent. Confirm the payment next."); await new Promise((s) => setTimeout(s, 3000)); }
      setBusy("pay"); setNote("Confirm the payment in your wallet…");
      const hash = await payInvestigation(cfg.payment.contract, investigationIdToBytes32(inv.id), price, acct);
      setBusy("verify"); setNote("Payment submitted. Verifying on-chain…");
      await verifyLoop(hash, inv.id);
      await refresh(inv.id);
      setNote("Payment verified.");
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }

  async function execute() {
    if (!inv) return; setErr(""); setBusy("exec");
    const r = await fetch(`/api/investigations/${inv.id}/execute`, { method: "POST" }); const j = await r.json(); setBusy("");
    if (!r.ok) { setErr(j.error); return; }
    await refresh(inv.id);
  }

  const dec = cfg?.payment.decimals ?? 6;
  const priceH = inv ? formatUnits(BigInt(inv.price_units), dec) : cfg?.payment.price;

  return (
    <main className="wrap page">
      <h2>Investigation workspace</h2>
      {cfg && !cfg.ready && <div className="banner" role="status"><strong>{cfg.free ? "Investigations are not enabled yet." : "Payments are not enabled yet."}</strong> The operator still needs to configure: {cfg.blockers.join("; ")}.</div>}
      {err && <ErrorBox msg={err} />}

      {!inv && (
        <div className="card" style={{ marginTop: 16 }}>
          <label htmlFor="t">Investigation type</label>
          <select id="t" value={type} onChange={(e) => setType(e.target.value as InvestigationType)}>{INVESTIGATION_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}</select>
          <label htmlFor="s">{type === "transaction_analysis" ? "Transaction hash" : "Wallet address"}</label>
          <input id="s" className="mono" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="0x…" />
          {type === "fund_flow" && (<><label htmlFor="d">Tracing depth (1–4)</label><input id="d" type="number" min={1} max={4} value={depth} onChange={(e) => setDepth(Number(e.target.value))} /></>)}
          <label htmlFor="o">Objective (optional)</label>
          <textarea id="o" rows={3} maxLength={500} value={objective} onChange={(e) => setObjective(e.target.value)} />
          <p className="muted">Network: X Layer Mainnet (196) · {cfg?.free ? `Free: no payment or wallet transaction needed (limit ${cfg.freeDailyLimit} per wallet per day).` : `Price: ${cfg?.payment.price ? `${cfg.payment.price} USDT0` : "not configured"} per investigation. You'll review everything before any payment.`}</p>
          <button className="btn" disabled={!subject || !cfg?.ready || busy === "create"} onClick={create}>{busy === "create" ? "Creating…" : cfg?.free ? "Create investigation" : "Continue to review"}</button>
        </div>
      )}

      {inv && (
        <div className="card" style={{ marginTop: 16 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><h3 style={{ margin: 0 }}>Investigation <span className="mono">{inv.id}</span></h3><StatusPill s={inv.status} /></div>
          {inv.payment_failure && <div className="banner err" style={{ marginTop: 10 }}>Last payment attempt rejected: {inv.payment_failure}</div>}

          {inv.status === "awaiting_payment" && !cfg?.free && cfg?.payment.contract && (<>
            <h3 style={{ marginTop: 18 }}>Review payment</h3>
            <div className="banner">⚠ <strong>Real funds on mainnet.</strong> This sends real USDT0 on X Layer Mainnet. Check every line before confirming.</div>
            <table><tbody>
              <tr><th>Network</th><td>{cfg.network.name} (chain {cfg.network.chainId})</td></tr>
              <tr><th>Token</th><td>{cfg.payment.symbol} <span className="mono">{cfg.payment.token}</span></td></tr>
              <tr><th>Amount</th><td><strong>{priceH} {cfg.payment.symbol}</strong> (exact; the contract reverts if the price changed)</td></tr>
              <tr><th>Recipient (treasury)</th><td className="mono">{cfg.payment.treasury}</td></tr>
              <tr><th>Payment contract</th><td className="mono">{cfg.payment.contract}</td></tr>
              <tr><th>Purpose</th><td>One {TYPE_LABELS[inv.type as InvestigationType] ?? inv.type} investigation · ID <span className="mono">{inv.id.slice(0, 8)}</span></td></tr>
              <tr><th>Steps</th><td>1) Approve exactly {priceH} {cfg.payment.symbol} to the payment contract (not unlimited). 2) Confirm the payment. Both need gas in OKB.</td></tr>
            </tbody></table>
            <label style={{ display: "flex", gap: 8, alignItems: "center", color: "inherit" }}><input type="checkbox" style={{ width: "auto" }} checked={ack} onChange={(e) => setAck(e.target.checked)} />I have reviewed the details above and want to pay {priceH} {cfg.payment.symbol} on X Layer mainnet.</label>
            <p><button className="btn" disabled={!ack || !!busy} onClick={payFlow}>{busy ? "Working…" : `Approve & pay ${priceH} ${cfg.payment.symbol}`}</button></p>
          </>)}

          {note && <p className="muted" role="status">{note}</p>}
          {inv.status === "queued" && <p style={{ marginTop: 18, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}><button className="btn" disabled={busy === "exec"} onClick={execute}>Start investigation</button><span className="muted">{inv.payment_status === "waived" ? "No payment required." : "Payment verified."}</span></p>}
          {inv.status === "processing" && <p className="muted" role="status">Agents are analysing on-chain data. This page updates automatically.</p>}
          {inv.status === "completed" && <p><Link className="btn" href={`/reports/${inv.id}`}>View report</Link></p>}
          {inv.status === "failed" && <div className="banner err">Investigation failed: {inv.error ?? "unknown error"}. It is not marked as completed. Contact the operator with ID {inv.id} regarding your payment.</div>}
        </div>
      )}
    </main>
  );
}
export default function Page() { return <Suspense><Inner /></Suspense>; }
