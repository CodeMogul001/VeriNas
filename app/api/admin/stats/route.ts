import { errorResponse, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { getConfig } from "@/lib/config";
import { readiness } from "@/lib/readiness";
import { getClient } from "@/lib/chain/client";

export async function GET() {
  try {
    await requireAdmin();
    const cfg = getConfig();
    const [counts, payments, queue, audit] = await Promise.all([
      db().query("SELECT status, count(*)::int n FROM investigations GROUP BY status"),
      db().query("SELECT count(*)::int n, COALESCE(sum(price_units),0)::text units FROM investigations WHERE payment_status='verified'"),
      db().query("SELECT id,type,status,created_at FROM investigations WHERE status IN ('queued','processing') ORDER BY created_at LIMIT 50"),
      db().query("SELECT at,actor,action,investigation_id FROM audit_log WHERE action LIKE 'payment.%' ORDER BY id DESC LIMIT 20"),
    ]);
    const health: Record<string, string> = {};
    try { health.rpc = `ok (chain ${await getClient().getChainId()})`; } catch (e) { health.rpc = `error: ${(e as Error).message.slice(0, 80)}`; }
    health.database = "ok";
    return Response.json({
      byStatus: counts.rows, verifiedPayments: payments.rows[0], queue: queue.rows, recentPaymentEvents: audit.rows,
      config: { treasury: cfg.treasury ?? null, paymentsContract: cfg.paymentsContract ?? null, token: cfg.usdt0, price: cfg.priceHuman ?? null, confirmations: cfg.confirmations },
      readiness: readiness(), health,
      agents: { geminiConfigured: !!(cfg.geminiKey && cfg.geminiModel), explorerApiConfigured: !!cfg.oklinkKey },
    });
  } catch (e) { return errorResponse(e); }
}
