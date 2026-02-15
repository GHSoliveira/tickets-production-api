import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
import { env } from "../config/env";

async function migrate(): Promise<void> {
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  try {
    const schemaPath = join(process.cwd(), "src", "db", "schema.sql");
    const sql = await readFile(schemaPath, "utf8");
    await pool.query(sql);
    console.log("Migration aplicada com sucesso.");
  } finally {
    await pool.end();
  }
}

void migrate();

