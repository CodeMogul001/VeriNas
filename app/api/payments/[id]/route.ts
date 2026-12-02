import { errorResponse, HttpError } from "@/lib/auth";
import { db } from "@/lib/db";
import { isUuid, user } from "@/lib/http";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const owner = await user("pay-get");
    const { id } = await params;
    if (!isUuid(id)) throw new HttpError(400, "Invalid id");
    const { rows } = await db().query("SELECT id AS investigation_id,payment_status,payment_tx_hash,payment_failure,payment_verified_at,price_units FROM investigations WHERE id=$1 AND owner=$2", [id, owner]);
    if (!rows[0]) throw new HttpError(404, "Not found");
    return Response.json(rows[0]);
  } catch (e) { return errorResponse(e); }
}
