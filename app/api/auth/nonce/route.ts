import { z } from "zod";
import { addressSchema } from "@/lib/chain/validate";
import { issueNonce, loginMessage, errorResponse, HttpError } from "@/lib/auth";
import { limited } from "@/lib/http";

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
    await limited(`nonce:${ip}`, 20, 60);
    const p = z.object({ address: addressSchema }).safeParse(await req.json().catch(() => null));
    if (!p.success) throw new HttpError(400, "Invalid address");
    const nonce = await issueNonce(p.data.address);
    const domain = new URL(req.url).host;
    return Response.json({ nonce, message: loginMessage(p.data.address, nonce, domain) });
  } catch (e) { return errorResponse(e); }
}
