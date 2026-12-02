import { db } from "@/lib/db";
import { getClient } from "@/lib/chain/client";
import { readiness } from "@/lib/readiness";

/** Public, no secrets. Reports whether each dependency is reachable. */
export async function GET() {
  const out: Record<string, string> = { network: "X Layer Mainnet (196)" };
  try { await db().query("select 1"); out.database = "ok"; } catch { out.database = "unavailable"; }
  try { out.rpc = (await getClient().getChainId()) === 196 ? "ok" : "wrong chain"; } catch { out.rpc = "unreachable"; }
  const r = readiness();
  return Response.json({ ...out, paymentsReady: r.ready, blockers: r.blockers }, { status: out.database === "ok" ? 200 : 503 });
}
