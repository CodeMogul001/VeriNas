import { addressSchema } from "@/lib/chain/validate";
import { errorResponse, HttpError } from "@/lib/auth";
import { user } from "@/lib/http";
import { getWalletData } from "@/lib/chain/data";

/** Raw chain data lookup (free, no AI). Authenticated + rate-limited to protect RPC/indexer quotas. */
export async function GET(_: Request, { params }: { params: Promise<{ address: string }> }) {
  try {
    await user("wallet", 20);
    const a = addressSchema.safeParse((await params).address);
    if (!a.success) throw new HttpError(400, "Invalid address");
    return Response.json(await getWalletData(a.data, { windowBlocks: 50_000n, historyPages: 1 }));
  } catch (e) { return errorResponse(e); }
}
