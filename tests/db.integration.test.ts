import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "crypto";
import { db, claimForExecution, rateLimit } from "@/lib/db";

// Runs only when DATABASE_URL points to a migrated TEST database.
const run = process.env.DATABASE_URL ? describe : describe.skip;
const U = "0x" + "ab".repeat(20);

async function mk(status: string, pay: string) {
  const id = randomUUID();
  await db().query("INSERT INTO investigations(id,owner,type,subject_address,price_units,status,payment_status) VALUES($1,$2,'wallet_intelligence',$2,5000000,$3,$4)", [id, U, status, pay]);
  return id;
}

run("database guarantees", () => {
  beforeAll(async () => { await db().query("INSERT INTO users(address) VALUES($1) ON CONFLICT DO NOTHING", [U]); });

  it("only one concurrent request can claim a paid investigation", async () => {
    const id = await mk("queued", "verified");
    const results = await Promise.all(Array.from({ length: 8 }, () => claimForExecution(id)));
    expect(results.filter(Boolean)).toHaveLength(1);
  });
  it("unpaid or unverified investigations cannot be claimed", async () => {
    expect(await claimForExecution(await mk("awaiting_payment", "none"))).toBe(false);
    expect(await claimForExecution(await mk("queued", "pending"))).toBe(false);
    expect(await claimForExecution(await mk("completed", "verified"))).toBe(false);
  });
  it("a payment tx hash can be bound to only one investigation", async () => {
    const h = "0x" + randomUUID().replace(/-/g, "").repeat(2);
    const a = await mk("awaiting_payment", "none"), b = await mk("awaiting_payment", "none");
    await db().query("UPDATE investigations SET payment_tx_hash=$2 WHERE id=$1", [a, h]);
    await expect(db().query("UPDATE investigations SET payment_tx_hash=$2 WHERE id=$1", [b, h])).rejects.toMatchObject({ code: "23505" });
  });
  it("rate limiter blocks after the limit", async () => {
    const key = "t:" + randomUUID();
    const r = [];
    for (let i = 0; i < 5; i++) r.push(await rateLimit(key, 3, 60));
    expect(r).toEqual([true, true, true, false, false]);
  });
  it("a nonce can be used once", async () => {
    const nonce = randomUUID().replace(/-/g, "");
    await db().query("INSERT INTO auth_nonces(nonce,address,expires_at) VALUES($2,$1,now()+interval '1 min')", [U, nonce]);
    const q = `UPDATE auth_nonces SET used=true WHERE nonce='${nonce}' AND used=false AND expires_at>now() RETURNING nonce`;
    expect((await db().query(q)).rowCount).toBe(1);
    expect((await db().query(q)).rowCount).toBe(0);
  });
});

run("free mode (waived) guarantees", () => {
  afterAll(async () => { await db().end(); });
  it("a waived queued investigation can be claimed exactly once", async () => {
    const id = await mk("queued", "waived");
    const r = await Promise.all(Array.from({ length: 6 }, () => claimForExecution(id)));
    expect(r.filter(Boolean)).toHaveLength(1);
  });
  it("an unpaid ('none') investigation is still never claimable", async () => {
    expect(await claimForExecution(await mk("queued", "none"))).toBe(false);
    expect(await claimForExecution(await mk("awaiting_payment", "waived"))).toBe(false);
  });
});
