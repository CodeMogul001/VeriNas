import Link from "next/link";
import { getConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

const caps: [string, string][] = [
  ["Wallet Intelligence", "Balances, activity patterns and frequent counterparties for any X Layer address."],
  ["Transaction Analysis", "Sender, recipient, token transfers, contract calls and execution details."],
  ["Fund Flow Tracing", "Follow token movements from wallet to wallet, to a depth you choose."],
  ["Relationship Analysis", "Repeated interactions and shared counterparties, using heuristics you can read."],
  ["Suspicious Activity", "Risk indicators that show their evidence and confidence. Never accusations."],
];
const steps: [string, string][] = [
  ["Describe what to investigate", "Enter a wallet or transaction, pick a type and add an optional objective."],
  ["Review the price and pay in USDT0", "You see the exact amount, network and recipient before your wallet opens."],
  ["We verify the payment on-chain", "The server checks the receipt itself. A wallet message is never proof."],
  ["Agents analyse real data", "Six agents work from data retrieved from X Layer mainnet."],
  ["Read, copy or export the report", "Facts and AI interpretations are kept apart, with limitations listed."],
];
const agents = ["Wallet Intelligence", "Transaction Investigation", "Fund Flow", "Wallet Relationship", "Risk Intelligence", "Intelligence Report"];
const faqs: [string, string][] = [
  ["Is every report based on real data?", "Yes. Findings come from X Layer mainnet data retrieved at investigation time. If data is unavailable, the report says so instead of filling the gap."],
  
  ["Can VeriNas tell me who owns a wallet?", "No. It reports observed activity. Shared activity never proves common ownership, and reports never label a wallet criminal."],
  ["What if an investigation fails after payment?", "It is shown as Failed, never as Completed. Contact the operator with your investigation ID; refunds are handled manually."],
];

function Trail() {
  const nodes = [{ x: 60, y: 150, l: "Subject" }, { x: 190, y: 70, l: "A" }, { x: 190, y: 230, l: "B" }, { x: 330, y: 70, l: "C" }, { x: 330, y: 150, l: "D" }, { x: 330, y: 230, l: "E" }];
  const edges: [number, number][] = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5]];
  return (
    <div className="trail" role="img" aria-label="Sample diagram of funds moving from a subject wallet through intermediate wallets">
      <svg viewBox="0 0 400 300">
        {edges.map(([a, b], i) => <line key={i} className="edge" x1={nodes[a].x} y1={nodes[a].y} x2={nodes[b].x} y2={nodes[b].y} stroke="#B9BAEA" strokeWidth="2.5" strokeLinecap="round" />)}
        {nodes.map((n, i) => (
          <g key={i}>
            <circle cx={n.x} cy={n.y} r={i === 0 ? 24 : 17} fill={i === 0 ? "#B3B4EA" : "#F0F0FD"} stroke={i === 0 ? "#9C9DDD" : "#CFD0F2"} strokeWidth="2" />
            <text x={n.x} y={n.y + 4} textAnchor="middle" fontSize={i === 0 ? 11 : 12} fontWeight="600" fill={i === 0 ? "#2F3080" : "#5E5FB0"} fontFamily="Inter, sans-serif">{n.l}</text>
          </g>
        ))}
        <text x="125" y="96" fontSize="10" fill="#6B6C82" fontFamily="JetBrains Mono, monospace">0xSAMPLE…</text>
      </svg>
      <div className="cap"><span>Sample data, not a real investigation</span><span>ERC-20 paths, depth 2</span></div>
    </div>
  );
}

export default function Home() {
  const cfg = getConfig();
  const cost: [string, string] = cfg.free
    ? ["What does an investigation cost?", `Nothing. Investigations are free right now, limited to ${cfg.freeDailyLimit} per wallet per day. Data is still read from X Layer mainnet.`]
    : ["What does an investigation cost?", "A fixed price in USDT0 on X Layer mainnet, shown before you confirm."];
  const faqList = [cost, ...faqs];
  return (
    <main>
      <div className="wrap hero">
        <div>
          <h1>Investigate On-Chain Activity With Intelligence.</h1>
          <p className="lead">Turn complex blockchain activity into clear, evidence-backed intelligence. Investigate wallets, trace transactions, uncover connections, and understand what is happening on-chain.</p>
          <p className="tag">Understand the activity. Follow the money. Discover the connections.</p>
          <div className="actions"><Link className="btn lg" href="/investigate">Start an Investigation</Link><a className="btn ghost lg" href="#how">How it works</a></div>
        </div>
        <Trail />
      </div>

      <section className="s wrap"><h2>What you can investigate</h2>
        <div className="rows">{caps.map(([t, d]) => <div key={t}><h3>{t}</h3><p>{d}</p></div>)}</div></section>

      <section className="s wrap" id="how"><div className="split">
        <div><h2>How it works</h2><p className="muted">Nothing runs until your payment is confirmed on-chain.</p></div>
        <ol className="timeline">{steps.map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}</ol>
      </div></section>

      <section className="s wrap"><div className="split">
        <div><h2>Six specialised agents</h2><p className="muted">Agents pass structured findings to each other. Facts are computed by code from retrieved data. AI interpretations are checked against that evidence and discarded if they cite anything that was not retrieved.</p></div>
        <div className="rows">{agents.map((a) => <div key={a} style={{ gridTemplateColumns: "1fr", padding: "12px 0" }}><h3>{a} Agent</h3></div>)}</div>
      </div></section>

      <section className="s wrap"><h2>Example report</h2>
        <div className="doc">
          <span className="pill warn">Sample data</span>
          <h3 style={{ marginTop: 12 }}>Executive summary</h3>
          <p className="muted">The subject wallet shows repeated incoming and outgoing transfers of the same token with one counterparty. This is consistent with routine payments or forwarding; the data does not show who controls either address.</p>
          <div className="fact"><strong>Confirmed fact</strong><br />Subject sent 6 transfers to counterparty A in the scanned window. <span className="mono muted">tx 0xSAMPLE…</span></div>
          <div className="interp"><strong>Interpretation, low confidence</strong><br />The pattern may indicate a recurring payment relationship. Other explanations: exchange deposits, payroll, automation.</div>
          <p className="muted" style={{ margin: 0 }}><strong>Limitations:</strong> token transfers only; recent-block window; no external label data.</p>
        </div></section>

      {!cfg.free && <section className="s wrap"><div className="split">
        <div><h2>Mainnet payments</h2></div>
        <p>Payments use real USDT0 on X Layer mainnet through the VeriNasPayments contract. Before any wallet prompt you see the token, exact amount, network, recipient and purpose. VeriNas asks you to approve exactly the price, never more, and starts an investigation only after its server verifies the payment on-chain.</p>
      </div></section>}

      <section className="s wrap"><h2>Security and transparency</h2>
        <div className="grid g2">
          <div className="card"><ul style={{ margin: 0, paddingLeft: 18 }}><li>Sign-in is a wallet signature. VeriNas never asks for keys or seed phrases.</li><li>Payments are verified server-side against the on-chain receipt and event.</li><li>Each paid investigation runs once.</li></ul></div>
          <div className="card"><ul style={{ margin: 0, paddingLeft: 18 }}><li>Facts and AI interpretations are labelled separately.</li><li>Every report lists its data limitations.</li><li>The payment contract has not been independently audited.</li></ul></div>
        </div></section>

      <section className="s wrap"><h2>Questions</h2>{faqList.map(([q, a]) => <details className="faq" key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>

      <footer><div className="wrap">VeriNas runs on X Layer mainnet only. Reports describe observed activity and are not legal or financial advice. Documentation and social links are set by the operator.</div></footer>
    </main>
  );
}
