import { Pool } from "pg";
import fs from "fs";
import path from "path";

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await pool.query("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, at TIMESTAMPTZ DEFAULT now())");
  const dir = path.join(process.cwd(), "migrations");
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const done = await pool.query("SELECT 1 FROM schema_migrations WHERE name=$1", [f]);
    if (done.rowCount) continue;
    await pool.query("BEGIN");
    try {
      await pool.query(fs.readFileSync(path.join(dir, f), "utf8"));
      await pool.query("INSERT INTO schema_migrations(name) VALUES($1)", [f]);
      await pool.query("COMMIT");
      console.log("applied", f);
    } catch (e) { await pool.query("ROLLBACK"); throw e; }
  }
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
