import type { Pool } from "pg";

export type TicketStatus = "open" | "in_progress" | "resolved" | "closed";
export type TicketPriority = "low" | "medium" | "high" | "urgent";

type CursorPayload = {
  createdAt: string;
  id: number;
};

export type TicketFilters = {
  limit: number;
  cursor?: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  customerId?: string;
  assignedAgentId?: string;
};

type TicketInput = {
  title: string;
  description: string;
  priority: TicketPriority;
  customerId: string;
};

function decodeCursor(cursor?: string): CursorPayload | null {
  if (!cursor) return null;
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf8");
    const parsed = JSON.parse(decoded) as CursorPayload;
    if (!parsed.createdAt || !Number.isInteger(parsed.id)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function encodeCursor(cursor: CursorPayload): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

function buildNextCursor(
  items: Array<{ createdAt: string; id: number }>,
  hasMore: boolean
): string | null {
  if (!hasMore || items.length === 0) {
    return null;
  }

  const lastItem = items[items.length - 1];
  return encodeCursor({
    createdAt: lastItem.createdAt,
    id: lastItem.id
  });
}

export async function listTickets(db: Pool, filters: TicketFilters) {
  const cursorData = decodeCursor(filters.cursor);
  const values: unknown[] = [];
  const where: string[] = [];

  const addWhere = (sql: string, value: unknown) => {
    values.push(value);
    where.push(sql.replace("$?", `$${values.length}`));
  };

  if (filters.status) addWhere("t.status = $?", filters.status);
  if (filters.priority) addWhere("t.priority = $?", filters.priority);
  if (filters.customerId) addWhere("t.customer_id = $?::uuid", filters.customerId);
  if (filters.assignedAgentId) addWhere("t.assigned_agent_id = $?::uuid", filters.assignedAgentId);

  if (cursorData) {
    values.push(cursorData.createdAt);
    const createdAtPos = values.length;
    values.push(cursorData.id);
    const idPos = values.length;
    where.push(`(t.created_at, t.id) < ($${createdAtPos}::timestamptz, $${idPos})`);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  values.push(filters.limit + 1);
  const limitPos = values.length;

  const query = `
    SELECT
      t.id,
      t.title,
      t.description,
      t.status,
      t.priority,
      t.customer_id::text AS "customerId",
      t.assigned_agent_id::text AS "assignedAgentId",
      t.created_at AS "createdAt",
      t.updated_at AS "updatedAt",
      u.email AS "customerEmail"
    FROM tickets t
    JOIN users u ON u.id = t.customer_id
    ${whereSql}
    ORDER BY t.created_at DESC, t.id DESC
    LIMIT $${limitPos}
  `;

  const result = await db.query(query, values);
  const hasMore = result.rows.length > filters.limit;
  const items = hasMore ? result.rows.slice(0, filters.limit) : result.rows;

  const nextCursor = buildNextCursor(items, hasMore);

  return {
    items,
    pageInfo: {
      limit: filters.limit,
      hasMore,
      nextCursor
    }
  };
}

export async function createTicket(db: Pool, payload: TicketInput) {
  const result = await db.query(
    `
      INSERT INTO tickets (title, description, priority, customer_id)
      VALUES ($1, $2, $3, $4::uuid)
      RETURNING
        id,
        title,
        description,
        status,
        priority,
        customer_id::text AS "customerId",
        assigned_agent_id::text AS "assignedAgentId",
        created_at AS "createdAt",
        updated_at AS "updatedAt"
    `,
    [payload.title, payload.description, payload.priority, payload.customerId]
  );

  return result.rows[0];
}

export async function getTicketById(db: Pool, ticketId: number) {
  const ticketResult = await db.query(
    `
      SELECT
        id,
        title,
        description,
        status,
        priority,
        customer_id::text AS "customerId",
        assigned_agent_id::text AS "assignedAgentId",
        created_at AS "createdAt",
        updated_at AS "updatedAt"
      FROM tickets
      WHERE id = $1
    `,
    [ticketId]
  );

  if (ticketResult.rows.length === 0) return null;

  const commentsResult = await db.query(
    `
      SELECT
        c.id,
        c.ticket_id AS "ticketId",
        c.author_id::text AS "authorId",
        u.email AS "authorEmail",
        c.body,
        c.created_at AS "createdAt"
      FROM ticket_comments c
      JOIN users u ON u.id = c.author_id
      WHERE c.ticket_id = $1
      ORDER BY c.id ASC
    `,
    [ticketId]
  );

  return {
    ...ticketResult.rows[0],
    comments: commentsResult.rows
  };
}

export async function updateTicketStatus(
  db: Pool,
  ticketId: number,
  payload: { status: TicketStatus; assignedAgentId?: string | null }
) {
  const result = await db.query(
    `
      UPDATE tickets
      SET
        status = $2,
        assigned_agent_id = COALESCE($3::uuid, assigned_agent_id),
        updated_at = now()
      WHERE id = $1
      RETURNING
        id,
        title,
        status,
        priority,
        customer_id::text AS "customerId",
        assigned_agent_id::text AS "assignedAgentId",
        updated_at AS "updatedAt"
    `,
    [ticketId, payload.status, payload.assignedAgentId ?? null]
  );
  return result.rows[0] ?? null;
}

export async function addTicketComment(
  db: Pool,
  payload: { ticketId: number; authorId: string; body: string }
) {
  const result = await db.query(
    `
      INSERT INTO ticket_comments (ticket_id, author_id, body)
      VALUES ($1, $2::uuid, $3)
      RETURNING
        id,
        ticket_id AS "ticketId",
        author_id::text AS "authorId",
        body,
        created_at AS "createdAt"
    `,
    [payload.ticketId, payload.authorId, payload.body]
  );
  return result.rows[0];
}
