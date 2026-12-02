"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { connectAndSignIn, signOut } from "@/lib/client/wallet";

export default function Nav() {
  const [me, setMe] = useState<{ address: string | null; isAdmin: boolean } | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { fetch("/api/me").then((r) => r.json()).then(setMe).catch(() => setMe({ address: null, isAdmin: false })); }, []);
  return (
    <nav className="nav"><div className="wrap">
      <Link href="/" className="brand">VeriNas</Link>
      <Link className="link" href="/dashboard">Dashboard</Link>
      <Link className="link" href="/investigate">Investigate</Link>
      <Link className="link" href="/history">History</Link>
      <Link className="link" href="/settings">Settings</Link>
      {me?.isAdmin && <Link className="link" href="/admin">Admin</Link>}
      <span className="spacer" />
      <span className="pill" title="Only X Layer mainnet is supported">X Layer Mainnet · 196</span>
      {me?.address ? (
        <>
          <span className="mono muted">{me.address.slice(0, 6)}…{me.address.slice(-4)}</span>
          <button className="btn ghost" onClick={async () => { await signOut(); location.href = "/"; }}>Sign out</button>
        </>
      ) : (
        <button className="btn" onClick={async () => { try { setErr(""); await connectAndSignIn(); location.reload(); } catch (e) { setErr((e as Error).message); } }}>Connect wallet</button>
      )}
      {err && <span className="muted" role="alert">{err}</span>}
    </div></nav>
  );
}
