import crypto from "crypto";
import type { Request, Response, NextFunction } from "express";
import { verifyMessage, isAddress, getAddress } from "viem";
import { db, logAudit } from "./db.ts";
import { VERINAS_CONFIG } from "./config.ts";

// Ephemeral fallback secret in memory if VERINAS_SESSION_SECRET is not set
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString("hex");
function getSessionSecret(): string {
  return process.env.VERINAS_SESSION_SECRET || EPHEMERAL_SESSION_SECRET;
}

export interface AuthenticatedUser {
  userId: string;
  walletAddress: string;
  role: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

export function issueChallenge(rawWallet: string): {
  nonce: string;
  message: string;
  expiresAt: string;
} {
  if (!isAddress(rawWallet)) {
    throw new Error("Invalid EVM wallet address.");
  }
  const wallet = getAddress(rawWallet).toLowerCase();
  const nonce = crypto.randomBytes(16).toString("hex");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const message = [
    "VeriNas Intelligence Network Authentication",
    `Wallet: ${getAddress(rawWallet)}`,
    `Chain ID: ${VERINAS_CONFIG.xlayerChainId}`,
    `Nonce: ${nonce}`,
    `Expires: ${expiresAt}`,
    "Signing this message verifies wallet ownership without spending gas.",
  ].join("\n");

  db.prepare(
    "INSERT INTO auth_nonces (nonce, wallet_address, expires_at, used_at) VALUES (?, ?, ?, NULL)"
  ).run(nonce, wallet, expiresAt);

  return { nonce, message, expiresAt };
}

export async function verifyChallengeAndIssueToken(
  rawWallet: string,
  nonce: string,
  signature: `0x${string}`
): Promise<{ token: string; user: AuthenticatedUser }> {
  if (!isAddress(rawWallet)) {
    throw new Error("Invalid EVM wallet address.");
  }
  const checksumWallet = getAddress(rawWallet);
  const wallet = checksumWallet.toLowerCase();

  const nonceRow = db
    .prepare(
      "SELECT nonce, wallet_address, expires_at, used_at FROM auth_nonces WHERE nonce = ?"
    )
    .get(nonce) as
    | { nonce: string; wallet_address: string; expires_at: string; used_at: string | null }
    | undefined;

  if (!nonceRow || nonceRow.wallet_address !== wallet) {
    throw new Error("Authentication challenge not found for wallet.");
  }
  if (nonceRow.used_at) {
    throw new Error("Authentication challenge has already been consumed.");
  }
  if (new Date(nonceRow.expires_at).getTime() < Date.now()) {
    throw new Error("Authentication challenge expired. Please request a new nonce.");
  }

  const expectedMessage = [
    "VeriNas Intelligence Network Authentication",
    `Wallet: ${checksumWallet}`,
    `Chain ID: ${VERINAS_CONFIG.xlayerChainId}`,
    `Nonce: ${nonce}`,
    `Expires: ${nonceRow.expires_at}`,
    "Signing this message verifies wallet ownership without spending gas.",
  ].join("\n");

  const valid = await verifyMessage({
    address: checksumWallet,
    message: expectedMessage,
    signature,
  });

  if (!valid) {
    throw new Error("Wallet signature verification failed.");
  }

  const now = new Date().toISOString();
  db.prepare("UPDATE auth_nonces SET used_at = ? WHERE nonce = ?").run(now, nonce);

  let userRow = db
    .prepare("SELECT id, wallet_address, role FROM users WHERE wallet_address = ?")
    .get(wallet) as { id: string; wallet_address: string; role: string } | undefined;

  const isConfiguredAdmin =
    VERINAS_CONFIG.adminAddress && wallet === VERINAS_CONFIG.adminAddress;

  if (!userRow) {
    const newUserId = crypto.randomUUID();
    const role = isConfiguredAdmin ? "admin" : "user";
    db.prepare(
      "INSERT INTO users (id, wallet_address, role, display_name, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(newUserId, wallet, role, `${checksumWallet.slice(0, 6)}...${checksumWallet.slice(-4)}`, now, now);
    userRow = { id: newUserId, wallet_address: wallet, role };
  } else {
    db.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").run(now, userRow.id);
    if (isConfiguredAdmin && userRow.role !== "admin") {
      db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(userRow.id);
      userRow.role = "admin";
    }
  }

  const payload = Buffer.from(
    JSON.stringify({
      sub: userRow.id,
      wallet: userRow.wallet_address,
      role: userRow.role,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    })
  ).toString("base64url");

  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  const token = `${payload}.${sig}`;
  logAudit(wallet, "WALLET_AUTHENTICATED", userRow.id, { role: userRow.role });

  return {
    token,
    user: {
      userId: userRow.id,
      walletAddress: userRow.wallet_address,
      role: userRow.role,
    },
  };
}

export function verifySessionToken(token: string): AuthenticatedUser | null {
  try {
    const [payload, sig] = token.split(".");
    if (!payload || !sig) return null;

    const expectedSig = crypto
      .createHmac("sha256", getSessionSecret())
      .update(payload)
      .digest("base64url");

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub: string;
      wallet: string;
      role: string;
      exp: number;
    };
    if (!decoded.exp || decoded.exp < Date.now()) {
      return null;
    }
    return {
      userId: decoded.sub,
      walletAddress: decoded.wallet,
      role: decoded.role,
    };
  } catch {
    return null;
  }
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Wallet signature authentication required." });
    return;
  }
  const token = authHeader.slice(7).trim();
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: "Session token is invalid or expired. Please reconnect wallet." });
    return;
  }
  req.authUser = user;
  next();
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const user = verifySessionToken(authHeader.slice(7).trim());
    if (user) req.authUser = user;
  }
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || req.authUser.role !== "admin") {
    res.status(403).json({ error: "Admin role required for this operation." });
    return;
  }
  next();
}

// Simple sliding-window in-memory rate limiter for API routes
const rateBuckets = new Map<string, number[]>();
export function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || "unknown"}:${req.path}`;
    const now = Date.now();
    const history = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (history.length >= maxRequests) {
      res.status(429).json({ error: "Rate limit exceeded. Please wait before retrying." });
      return;
    }
    history.push(now);
    rateBuckets.set(key, history);
    next();
  };
}
