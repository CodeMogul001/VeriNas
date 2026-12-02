import { hashSchema } from "@/lib/chain/validate";
import { errorResponse, HttpError } from "@/lib/auth";
import { user } from "@/lib/http";
import { getTransactionData } from "@/lib/chain/data";

export async function GET(_: Request, { params }: { params: Promise<{ hash: string }> }) {
  try {
    await user("tx", 30);
    const h = hashSchema.safeParse((await params).hash);
    if (!h.success) throw new HttpError(400, "Invalid transaction hash");
    return Response.json(await getTransactionData(h.data), { headers: { "cache-control": "private, max-age=15" } });
  } catch (e) {
    if ((e as Error).name === "TransactionNotFoundError") return Response.json({ error: "Transaction not found on X Layer mainnet" }, { status: 404 });
    return errorResponse(e);
  }
}
