import { z } from "zod";
import { addressSchema } from "@/lib/chain/validate";
import { consumeLogin, setSession, errorResponse, HttpError } from "@/lib/auth";
import { audit } from "@/lib/db";
import { limited } from "@/lib/http";

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
    await limited(`login:${ip}`, 20, 60);
    const p = z.object({ address: addressSchema, nonce: z.string().regex(/^[0-9a-f]{32}$/), signature: z.string().regex(/^0x[0-9a-fA-F]+$/) })
      .safeParse(await req.json().catch(() => null));
    if (!p.success) throw new HttpError(400, "Invalid request");
    const ok = await consumeLogin(p.data.address, p.data.nonce, p.data.signature as `0x${string}`, new URL(req.url).host);
    if (!ok) throw new HttpError(401, "Signature rejected");
    await setSession(p.data.address);
    await audit(p.data.address, "auth.login");
    return Response.json({ address: p.data.address });
  } catch (e) { return errorResponse(e); }
}
