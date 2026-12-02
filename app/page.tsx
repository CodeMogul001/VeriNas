import Link from "next/link";

const caps = [
  ["Wallet Intelligence", "Balances, activity patterns and frequent counterparties for any X Layer address."],
  ["Transaction Analysis", "Sender, recipient, token transfers, contract calls and execution details."],
  ["Fund Flow Tracing", "Follow token movements wallet to wallet with a depth you control."],
  ["Relationship Analysis", "Repeated interactions and shared counterparties, using transparent heuristics."],
  ["Suspicious Activity", "Explainable risk indicators with evidence and confidence. Never accusations."],
];
const agents = ["Wallet Intelligence", "Transaction Investigation", "Fund Flow", "Wallet Relationship", "Risk Intelligence", "Intelligence Report"];
const faqs = [
  ["Is every report based on real data?", "Yes. Findings come from X Layer mainnet data retrieved at investigation time. If data is unavailable, the report says so instead of filling the gap."],
  ["What does an investigation cost?", "A fixed price in USDT0 on X Layer mainnet, shown to you before you confirm. There are no free runs."],
  ["Can VeriNas tell me who owns a wallet?", "No. It reports observed activity. Shared activity never proves common ownership, and reports never label a wallet criminal."],
  ["What if an investigation fails after payment?", "It is shown as Failed, never as Completed. Contact the operator with your investigation ID; refunds are handled manually by the operator."],
];

export default function Home() {
  return (
    <main>
      <div className="wrap hero">
        <h1>Investigate On-Chain Activity With Intelligence.</h1>
        <p>Turn complex blockchain activity into clear, evidence-backed intelligence. Investigate wallets, trace transactions, uncover connections, and understand what is happening on-chain.</p>
        <p className="muted" style={{ fontSize: "1rem" }}>Understand the activity. Follow the money. Discover the connections.</p>
        <Link className="btn" href="/investigate">Start an Investigation</Link>
      </div>

      <section className="s wrap"><h2>Capabilities</h2>
        <div className="grid g3">{caps.map(([t, d]) => <div className="card" key={t}><h3>{t}</h3><p className="muted">{d}</p></div>)}</div></section>

      <section className="s wrap"><h2>How it works</h2>
        <div className="grid g3">
          {["Describe what to investigate", "Review the price and pay in USDT0", "We verify payment on-chain", "Agents analyse real data", "Read, copy or export the report"].map((t, i) =>
            <div className="card" key={t}><span className="pill">Step {i + 1}</span><h3 style={{ marginTop: 8 }}>{t}</h3></div>)}
        </div></section>

      <section className="s wrap"><h2>Specialised AI agents</h2>
        <p className="muted">Agents exchange structured findings. Facts are computed by code from retrieved data; AI interpretations are checked against that evidence and discarded if they cite anything not retrieved.</p>
        <div className="grid g3">{agents.map((a) => <div className="card" key={a}><h3>{a} Agent</h3></div>)}</div></section>

      <section className="s wrap"><h2>Example report</h2>
        <div className="card">
          <span className="pill warn">SAMPLE DATA — not a real investigation</span>
          <h3 style={{ marginTop: 10 }}>Executive summary</h3>
          <p className="muted">The subject wallet shows repeated incoming and outgoing transfers of the same token with one counterparty. This is consistent with routine payments or forwarding; the data does not show who controls either address.</p>
          <div className="fact"><strong>Confirmed fact</strong><br />Subject sent 6 transfers to counterparty A in the scanned window. <span className="mono muted">tx: 0xSAMPLE…</span></div>
          <div className="interp"><strong>Interpretation · low confidence</strong><br />Pattern may indicate a recurring payment relationship. Alternative explanations: exchange deposits, payroll, automation.</div>
          <p className="muted"><strong>Limitations:</strong> token transfers only; recent-block window; no external label data.</p>
        </div></section>

      <section className="s wrap"><h2>Mainnet payments</h2>
        <div className="card"><p>Payments use real USDT0 on X Layer mainnet through the VeriNasPayments contract. Before any wallet prompt you see the token, exact amount, network, recipient and purpose. We approve only the exact price, and an investigation starts only after our server verifies the payment on-chain. A wallet's success message is never treated as proof.</p></div></section>

      <section className="s wrap"><h2>Security and transparency</h2>
        <div className="grid g2">
          <div className="card"><ul><li>Sign-in is a wallet signature; we never ask for keys or seed phrases.</li><li>Payments are verified server-side against the on-chain receipt and event.</li><li>Each paid investigation runs once.</li></ul></div>
          <div className="card"><ul><li>Facts and AI interpretations are labelled separately.</li><li>Every report lists its data limitations.</li><li>The payment contract has not been independently audited.</li></ul></div>
        </div></section>

      <section className="s wrap"><h2>FAQ</h2>
        {faqs.map(([q, a]) => <details className="card" key={q} style={{ marginBottom: 10 }}><summary><strong>{q}</strong></summary><p className="muted">{a}</p></details>)}</section>

      <footer><div className="wrap">VeriNas · X Layer mainnet only · Reports describe observed activity and are not legal or financial advice. Documentation and social links: set by the operator.</div></footer>
    </main>
  );
}
