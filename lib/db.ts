import { Pool } from "pg";

let pool: Pool | undefined;
export function db(): Pool {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
    pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  }
  return pool;
}

export async function audit(actor: string | null, action: string, investigationId?: string, detail?: unknown) {
  await db().query("INSERT INTO audit_log(actor, action, investigation_id, detail) VALUES($1,$2,$3,$4)",
    [actor, action, investigationId ?? null, detail ? JSON.stringify(detail) : null]);
}

/** Fixed-window rate limiter backed by Postgres (works across instances). */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<boolean> {
  const r = await db().query(
    `INSERT INTO rate_limits(key, window_start, count)
     VALUES($1, to_timestamp(floor(extract(epoch from now())/$2)*$2), 1)
     ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
     RETURNING count`, [key, windowSec]);
  return r.rows[0].count <= limit;
}

/**
 * Atomically moves a paid (or operator-waived) investigation queued -> processing.
 * Returns false if another request already claimed it (prevents double execution).
 */
export async function claimForExecution(id: string): Promise<boolean> {
  const r = await db().query(
    `UPDATE investigations SET status='processing', started_at=now()
     WHERE id=$1 AND status='queued' AND payment_status IN ('verified','waived')`, [id]);
  return r.rowCount === 1;
}
