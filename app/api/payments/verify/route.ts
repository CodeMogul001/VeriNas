import { z } from "zod";
import { errorResponse, HttpError } from "@/lib/auth";
import { audit, db } from "@/lib/db";
import { isUuid, user } from "@/lib/http";
import { hashSchema } from "@/lib/chain/validate";
import { getConfig } from "@/lib/config";
import { getClient } from "@/lib/chain/client";
import { verifyPayment } from "@/lib/payments/verify";

export async function POST(req: Request) {
  try {
    const owner = await user("pay-verify", 30);
    const p = z.object({ investigationId: z.string().refine(isUuid), txHash: hashSchema }).safeParse(await req.json().catch(() => null));
    if (!p.success) throw new HttpError(400, "Invalid request");
    const { investigationId, txHash } = p.data;
    const cfg = getConfig();
    if (!cfg.paymentsContract) throw new HttpError(503, "Payments contract not configured");

    const cur = await db().query("SELECT id,owner,status,payment_status,payment_tx_hash,price_units FROM investigations WHERE id=$1 AND owner=$2", [investigationId, owner]);
    const inv = cur.rows[0];
    if (!inv) throw new HttpError(404, "Not found");
    if (inv.payment_status === "verified") return Response.json({ status: inv.status, paymentStatus: "verified" });
    if (inv.status !== "awaiting_payment") throw new HttpError(409, "Investigation is not awaiting payment");

    try {
      await db().query("UPDATE investigations SET payment_tx_hash=$2, payment_status='pending', payment_failure=NULL WHERE id=$1 AND payment_status<>'verified'", [investigationId, txHash]);
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw new HttpError(409, "This transaction is already bound to another investigation");
      throw e;
    }

    const result = await verifyPayment({
      client: getClient(), txHash, chainId: cfg.chainId, paymentsContract: cfg.paymentsContract, usdt0: cfg.usdt0,
      expectedPayer: owner as `0x${string}`, investigationId, expectedAmount: BigInt(inv.price_units), expectedTreasury: cfg.treasury,
      confirmations: cfg.confirmations,
      hashUsedElsewhere: async (h) => (await db().query("SELECT 1 FROM investigations WHERE payment_tx_hash=$1 AND id<>$2", [h, investigationId])).rowCount! > 0,
    });

    if (result.ok) {
      // atomic transition: only one request can move awaiting_payment -> queued
      await db().query(
        `UPDATE investigations SET payment_status='verified', status='queued', payment_verified_at=now()
         WHERE id=$1 AND status='awaiting_payment'`, [investigationId]);
      await audit(owner, "payment.verified", investigationId, { txHash, block: result.blockNumber.toString() });
      return Response.json({ status: "queued", paymentStatus: "verified" });
    }
    if (!result.retryable) {
      await db().query("UPDATE investigations SET payment_status='failed', payment_failure=$2, payment_tx_hash=NULL WHERE id=$1 AND payment_status<>'verified'", [investigationId, result.reason]);
      await audit(owner, "payment.rejected", investigationId, { txHash, reason: result.reason });
    }
    return Response.json({ status: "awaiting_payment", paymentStatus: result.retryable ? "pending" : "failed", reason: result.reason }, { status: result.retryable ? 202 : 422 });
  } catch (e) { return errorResponse(e); }
}
