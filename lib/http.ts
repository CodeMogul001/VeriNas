import { HttpError, requireUser } from "@/lib/auth";
import { rateLimit } from "@/lib/db";

export async function limited(key: string, limit: number, windowSec: number) {
  if (!(await rateLimit(key, limit, windowSec))) throw new HttpError(429, "Too many requests");
}
export async function user(rlName: string, limit = 60) {
  const u = await requireUser();
  await limited(`${rlName}:${u}`, limit, 60);
  return u;
}
export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
