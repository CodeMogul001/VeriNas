import { errorResponse, HttpError } from "@/lib/auth";
import { audit, claimForExecution, db } from "@/lib/db";
import { isUuid, user } from "@/lib/http";
import { getConfig } from "@/lib/config";
import { getClient } from "@/lib/chain/client";
import { verifyPayment } from "@/lib/payments/verify";
import { runClaimedInvestigation } from "@/lib/agents/engine";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const owner = await user("inv-exec", 20);
    const { id } = await params;
    if (!isUuid(id)) throw new HttpError(400, "Invalid id");
    const { rows } = await db().query("SELECT id,status,payment_status,payment_tx_hash,price_units FROM investigations WHERE id=$1 AND owner=$2", [id, owner]);
    const inv = rows[0];
    if (!inv) throw new HttpError(404, "Not found");
    const cfg = getConfig();
    // Waiver is only valid while the operator keeps free mode on AND the row was created waived at price 0.
    const waived = inv.payment_status === "waived" && cfg.free && BigInt(inv.price_units) === 0n;
    if (!waived && (inv.payment_status !== "verified" || !inv.payment_tx_hash)) throw new HttpError(402, "Payment not verified");
    if (inv.status !== "queued") throw new HttpError(409, `Investigation is ${inv.status}; only queued investigations can start`);

    // Independent re-verification against the chain before any agent runs (skipped only for waived free runs).
    const re = waived ? { ok: true as const } : await verifyPayment({
      client: getClient(), txHash: inv.payment_tx_hash, chainId: cfg.chainId, paymentsContract: cfg.paymentsContract!, usdt0: cfg.usdt0,
      expectedPayer: owner as `0x${string}`, investigationId: id, expectedAmount: BigInt(inv.price_units), expectedTreasury: cfg.treasury,
      confirmations: cfg.confirmations, hashUsedElsewhere: async () => false,
    });
    if (!re.ok) throw new HttpError(402, `Payment re-verification failed: ${(re as { reason: string }).reason}`);

    if (!(await claimForExecution(id))) throw new HttpError(409, "Already started");
    await audit(owner, "investigation.started", id);
    // NOTE: runs in-process. On serverless hosts use a durable worker/queue (see docs/SECURITY.md).
    void runClaimedInvestigation(id);
    return Response.json({ status: "processing" }, { status: 202 });
  } catch (e) { return errorResponse(e); }
}
