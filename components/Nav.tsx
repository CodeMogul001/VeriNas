"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { connectAndSignIn, signOut } from "@/lib/client/wallet";

const links = [["/dashboard", "Dashboard"], ["/investigate", "Investigate"], ["/history", "History"], ["/settings", "Settings"]];

export default function Nav() {
  const path = usePathname();
  const [me, setMe] = useState<{ address: string | null; isAdmin: boolean } | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/me").then((r) => r.json()).then(setMe).catch(() => setMe({ address: null, isAdmin: false })); }, []);
  const all = me?.isAdmin ? [...links, ["/admin", "Admin"]] : links;
  return (
    <nav className="nav" aria-label="Main"><div className="wrap">
      <Link href="/" className="brand"><i aria-hidden />VeriNas</Link>
      <div className="links">{all.map(([href, label]) => <Link key={href} className="link" href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}</div>
      <span className="spacer" />
      <span className="net" title="Only X Layer mainnet is supported">X Layer Mainnet</span>
      {me?.address ? (<>
        <span className="acct" title={me.address}>{me.address.slice(0, 6)}…{me.address.slice(-4)}</span>
        <button className="btn ghost" onClick={async () => { await signOut(); location.href = "/"; }}>Sign out</button>
      </>) : (
        <button className="btn" disabled={busy} onClick={async () => { try { setErr(""); setBusy(true); await connectAndSignIn(); location.reload(); } catch (e) { setErr((e as Error).message); setBusy(false); } }}>{busy ? "Check your wallet…" : "Connect wallet"}</button>
      )}
    </div>
    {err && <div className="wrap"><div className="banner err" role="alert" style={{ margin: "0 0 10px" }}>{err}</div></div>}
    </nav>
  );
}
