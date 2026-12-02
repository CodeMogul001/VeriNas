import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { getAddress, verifyMessage } from "viem";
import { sessionSecret, getConfig } from "@/lib/config";
import { db } from "@/lib/db";

const COOKIE = "verinas_session";
const TTL_SEC = 60 * 60 * 8;

export function loginMessage(address: string, nonce: string, domain: string) {
  return `VeriNas sign-in\nDomain: ${domain}\nAddress: ${address}\nNetwork: X Layer Mainnet (196)\nNonce: ${nonce}\n\nThis signature only proves wallet ownership. It does not move funds or grant any allowance.`;
}

export async function issueNonce(address: string): Promise<string> {
  const nonce = randomBytes(16).toString("hex");
  await db().query("INSERT INTO auth_nonces(nonce,address,expires_at) VALUES($1,$2,now()+interval '10 minutes')", [nonce, getAddress(address)]);
  return nonce;
}

export async function consumeLogin(address: string, nonce: string, signature: `0x${string}`, domain: string): Promise<boolean> {
  const addr = getAddress(address);
  // single-use nonce, atomic
  const r = await db().query(
    "UPDATE auth_nonces SET used=true WHERE nonce=$1 AND address=$2 AND used=false AND expires_at>now() RETURNING nonce", [nonce, addr]);
  if (!r.rowCount) return false;
  const ok = await verifyMessage({ address: addr, message: loginMessage(addr, nonce, domain), signature }).catch(() => false);
  if (!ok) return false;
  await db().query("INSERT INTO users(address,last_login_at) VALUES($1,now()) ON CONFLICT(address) DO UPDATE SET last_login_at=now()", [addr]);
  return true;
}

function sign(payload: string) {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

export function makeToken(address: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ a: getAddress(address), e: Math.floor(now / 1000) + TTL_SEC })).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readToken(token: string | undefined, now = Date.now()): string | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = sign(body);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const { a: addr, e } = JSON.parse(Buffer.from(body, "base64url").toString());
    if (typeof e !== "number" || e < now / 1000) return null;
    return getAddress(addr);
  } catch { return null; }
}

export async function setSession(address: string) {
  (await cookies()).set(COOKIE, makeToken(address), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: TTL_SEC });
}
export async function clearSession() { (await cookies()).delete(COOKIE); }

export async function currentUser(): Promise<string | null> {
  return readToken((await cookies()).get(COOKIE)?.value);
}
export async function requireUser(): Promise<string> {
  const u = await currentUser();
  if (!u) throw new HttpError(401, "Not signed in");
  return u;
}
export async function requireAdmin(): Promise<string> {
  const u = await requireUser();
  if (!getConfig().admins.includes(u as `0x${string}`)) throw new HttpError(403, "Admin only");
  return u;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function errorResponse(e: unknown) {
  if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
  const msg = e instanceof Error ? e.message : "";
  if (msg.startsWith("DATABASE_URL") || (e as { code?: string })?.code === "ECONNREFUSED")
    return Response.json({ error: "Database unavailable. Set DATABASE_URL, start Postgres and run `npm run migrate` (see README)." }, { status: 503 });
  if (msg.startsWith("VERINAS_SESSION_SECRET"))
    return Response.json({ error: "Server misconfigured: VERINAS_SESSION_SECRET is missing or too short." }, { status: 503 });
  console.error(e);
  return Response.json({ error: "Internal error" }, { status: 500 });
}
