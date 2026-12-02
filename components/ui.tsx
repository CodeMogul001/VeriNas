"use client";
import { useEffect, useState } from "react";

export function useApi<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!url);
  const reload = () => {
    if (!url) return;
    setLoading(true);
    fetch(url).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`); setData(j); setError(null); })
      .catch((e) => setError((e as Error).message)).finally(() => setLoading(false));
  };
  useEffect(reload, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, loading, reload };
}

export const STATUS_LABEL: Record<string, string> = {
  awaiting_payment: "Awaiting Payment", payment_confirmed: "Payment Confirmed", queued: "Queued", processing: "Processing", completed: "Completed", failed: "Failed",
};
export function StatusPill({ s }: { s: string }) {
  const cls = s === "completed" ? "ok" : s === "failed" ? "bad" : s === "awaiting_payment" ? "warn" : "";
  return <span className={`pill ${cls}`}>{STATUS_LABEL[s] ?? s}</span>;
}
export const PAY_LABEL: Record<string, string> = { none: "Not paid", waived: "Free", pending: "Pending", verified: "Verified", failed: "Failed" };
export const short = (a?: string | null) => (a ? `${a.slice(0, 8)}…${a.slice(-6)}` : "—");
export function Loading() { return <div className="card"><div className="skeleton" style={{ width: "40%" }} /><br /><div className="skeleton" /></div>; }
export function ErrorBox({ msg }: { msg: string }) {
  return <div className="banner err" role="alert">{msg}{msg === "Not signed in" && " — connect your wallet using the button above."}</div>;
}
