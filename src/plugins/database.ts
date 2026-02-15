import type { FastifyInstance } from "fastify";
import { Pool } from "pg";
import { env } from "../config/env";

export async function registerDatabase(app: FastifyInstance): Promise<void> {
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    max: 25,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000
  });

  pool.on("error", (error) => {
    app.log.error({ err: error }, "postgres pool error");
  });

  app.decorate("db", pool);

  app.addHook("onClose", async () => {
    await pool.end();
  });
}

