import { Pool } from "pg";
import { env } from "../config/env";
import { hashPassword } from "../services/auth-service";

const ticketStatusList = ["open", "in_progress", "resolved", "closed"];
const ticketPriorityList = ["low", "medium", "high", "urgent"];

async function seed(totalRows: number): Promise<void> {
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  try {
    const adminPasswordHash = await hashPassword("Admin#123456");
    const agentPasswordHash = await hashPassword("Agent#123456");
    const customerPasswordHash = await hashPassword("Customer#123456");

    await pool.query(
      `
      INSERT INTO users (email, password_hash, role)
      VALUES
        ('admin@local.dev', $1, 'admin'),
        ('agent@local.dev', $2, 'agent'),
        ('customer@local.dev', $3, 'customer')
      ON CONFLICT (email) DO NOTHING
      `,
      [adminPasswordHash, agentPasswordHash, customerPasswordHash]
    );

    const customerResult = await pool.query(
      `
      SELECT id::text AS id
      FROM users
      WHERE role = 'customer'
      ORDER BY created_at ASC
      LIMIT 1
      `
    );
    const customerId = customerResult.rows[0]?.id as string | undefined;

    if (!customerId) {
      throw new Error("customer user not found for seed");
    }

    await pool.query(
      `
      INSERT INTO tickets (title, description, status, priority, customer_id, created_at)
      SELECT
        'Ticket #' || gs::text,
        'Descricao de carga para benchmark e paginacao keyset',
        ($2::text[])[(floor(random() * 4) + 1)::int],
        ($3::text[])[(floor(random() * 4) + 1)::int],
        $4::uuid,
        now() - (random() * interval '120 days')
      FROM generate_series(1, $1) gs
      `,
      [totalRows, ticketStatusList, ticketPriorityList, customerId]
    );

    await pool.query(
      `
      INSERT INTO ticket_comments (ticket_id, author_id, body)
      SELECT
        t.id,
        $1::uuid,
        'Comentario inicial de seed para o ticket ' || t.id::text
      FROM tickets t
      WHERE t.id % 15 = 0
      `,
      [customerId]
    );

    await pool.query(
      `
      INSERT INTO audit_logs (actor_user_id, action, entity, entity_id, metadata)
      SELECT
        $1::uuid,
        'seed.ticket_created',
        'ticket',
        t.id::text,
        jsonb_build_object('source', 'seed')
      FROM tickets t
      WHERE t.id % 40 = 0
      `,
      [customerId]
    );

    console.log(`Seed concluido com ${totalRows} tickets + usuarios base.`);
  } finally {
    await pool.end();
  }
}

const totalRowsArg = Number(process.argv[2] ?? 200000);
if (!Number.isInteger(totalRowsArg) || totalRowsArg <= 0) {
  console.error("Quantidade invalida. Use um numero inteiro positivo.");
  process.exit(1);
}

void seed(totalRowsArg);
