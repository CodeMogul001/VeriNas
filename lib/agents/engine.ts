import { randomUUID } from "crypto";
import { db, audit } from "@/lib/db";
import { getTransactionData, getWalletData } from "@/lib/chain/data";
import { fundFlowAgent, relationshipAgent, riskAgent, transactionAgent, walletAgent } from "./analysis";
import { buildReport } from "./report";
import type { AgentOutput } from "./types";

interface Row { id: string; type: string; subject_address: string | null; subject_tx_hash: string | null; objective: string | null; max_depth: number }

/** Runs agents for an investigation already claimed as 'processing'. Never marks completed unless a report was stored. */
export async function runClaimedInvestigation(id: string) {
  const { rows } = await db().query<Row>("SELECT id,type,subject_address,subject_tx_hash,objective,max_depth FROM investigations WHERE id=$1", [id]);
  const inv = rows[0];
  try {
    const outputs: AgentOutput[] = [];
    if (inv.type === "transaction_analysis") {
      outputs.push(transactionAgent(await getTransactionData(inv.subject_tx_hash as `0x${string}`)));
    } else {
      const w = await getWalletData(inv.subject_address!);
      outputs.push(walletAgent(w));
      if (inv.type === "fund_flow") outputs.push(await fundFlowAgent(w, inv.max_depth));
      if (inv.type === "wallet_relationship") outputs.push(relationshipAgent(w));
      if (inv.type === "suspicious_activity") outputs.push(riskAgent(w), relationshipAgent(w));
    }
    const body = await buildReport({
      investigationId: id, type: inv.type, objective: inv.objective ?? undefined,
      subject: { address: inv.subject_address ?? undefined, txHash: inv.subject_tx_hash ?? undefined }, outputs,
    });
    const client = await db().connect();
    try {
      await client.query("BEGIN");
      await client.query("INSERT INTO reports(id,investigation_id,body) VALUES($1,$2,$3)", [randomUUID(), id, JSON.stringify(body)]);
      await client.query("UPDATE investigations SET status='completed', completed_at=now(), error=NULL WHERE id=$1 AND status='processing'", [id]);
      await client.query("COMMIT");
    } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
    await audit("system", "investigation.completed", id);
  } catch (e) {
    const msg = (e as Error).message.slice(0, 500);
    await db().query("UPDATE investigations SET status='failed', error=$2, completed_at=now() WHERE id=$1 AND status='processing'", [id, msg]);
    await audit("system", "investigation.failed", id, { error: msg });
  }
}
