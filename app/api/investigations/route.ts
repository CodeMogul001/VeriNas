import { randomUUID } from "crypto";
import { createInvestigationSchema } from "@/lib/chain/validate";
import { errorResponse, HttpError } from "@/lib/auth";
import { audit, db } from "@/lib/db";
import { user } from "@/lib/http";
import { getConfig } from "@/lib/config";
import { readiness } from "@/lib/readiness";
import { investigationIdToBytes32 } from "@/lib/payments/verify";

export async function POST(req: Request) {
  try {
    const owner = await user("inv-create", 20);
    const p = createInvestigationSchema.safeParse(await req.json().catch(() => null));
    if (!p.success) throw new HttpError(400, p.error.issues.map((i) => i.message).join("; "));
    const cfg0 = getConfig();
    const r = readiness();
    if (!r.ready) return Response.json({ error: cfg0.free ? "Investigations are not enabled yet" : "Payments are not enabled yet", blockers: r.blockers }, { status: 503 });
    const cfg = getConfig();
    const id = randomUUID();
    if (cfg.free) {
      // Free mode abuse limits: daily cap per wallet and one run at a time.
      const { rows: [u] } = await db().query(
        `SELECT count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS today,
                count(*) FILTER (WHERE status IN ('queued','processing'))::int AS active
         FROM investigations WHERE owner=$1 AND payment_status='waived'`, [owner]);
      if (u.today >= cfg.freeDailyLimit) throw new HttpError(429, `Daily limit reached (${cfg.freeDailyLimit} free investigations per wallet per 24 hours).`);
      if (u.active >= 1) throw new HttpError(429, "Finish your current investigation before starting another.");
      await db().query(
        `INSERT INTO investigations(id,owner,type,subject_address,subject_tx_hash,objective,max_depth,price_units,status,payment_status)
         VALUES($1,$2,$3,$4,$5,$6,$7,0,'queued','waived')`,
        [id, owner, p.data.type, p.data.address ?? null, p.data.txHash ?? null, p.data.objective ?? null, p.data.maxDepth ?? 2]);
      await audit(owner, "investigation.created_free", id);
      return Response.json({ id, status: "queued", free: true }, { status: 201 });
    }
    await db().query(
      `INSERT INTO investigations(id,owner,type,subject_address,subject_tx_hash,objective,max_depth,price_units)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, owner, p.data.type, p.data.address ?? null, p.data.txHash ?? null, p.data.objective ?? null, p.data.maxDepth ?? 2, cfg.priceUnits!.toString()]);
    await audit(owner, "investigation.created", id);
    return Response.json({
      id, status: "awaiting_payment",
      payment: { chainId: 196, network: "X Layer Mainnet", token: cfg.usdt0, symbol: "USDT0", priceUnits: cfg.priceUnits!.toString(), price: cfg.priceHuman,
        contract: cfg.paymentsContract, treasury: cfg.treasury, investigationIdBytes32: investigationIdToBytes32(id) },
    }, { status: 201 });
  } catch (e) { return errorResponse(e); }
}

export async function GET(req: Request) {
  try {
    const owner = await user("inv-list");
    const u = new URL(req.url);
    const q = (u.searchParams.get("q") ?? "").slice(0, 100);
    const status = u.searchParams.get("status");
    const { rows } = await db().query(
      `SELECT id,type,subject_address,subject_tx_hash,status,payment_status,created_at,completed_at,
              EXISTS(SELECT 1 FROM reports r WHERE r.investigation_id=investigations.id) AS has_report
       FROM investigations WHERE owner=$1
         AND ($2='' OR subject_address ILIKE '%'||$2||'%' OR subject_tx_hash ILIKE '%'||$2||'%' OR id::text ILIKE $2||'%')
         AND ($3::text IS NULL OR status::text=$3)
       ORDER BY created_at DESC LIMIT 200`, [owner, q.replace(/[%_]/g, ""), status]);
    return Response.json({ items: rows });
  } catch (e) { return errorResponse(e); }
}
