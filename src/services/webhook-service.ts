import type { Pool } from "pg";
import type { TicketStatus } from "./ticket-service";

const statusSet = new Set<TicketStatus>(["open", "in_progress", "resolved", "closed"]);

export async function enqueueWebhookEvent(
  db: Pool,
  payload: {
    provider: string;
    eventType: string;
    payload: Record<string, unknown>;
  }
): Promise<number> {
  const result = await db.query(
    `
      INSERT INTO webhook_events (provider, event_type, payload, status)
      VALUES ($1, $2, $3::jsonb, 'queued')
      RETURNING id
    `,
    [payload.provider, payload.eventType, JSON.stringify(payload.payload)]
  );
  return result.rows[0].id as number;
}

export async function processWebhookEvent(db: Pool, eventId: number): Promise<void> {
  const eventResult = await db.query(
    `
      SELECT id, provider, event_type AS "eventType", payload
      FROM webhook_events
      WHERE id = $1
      LIMIT 1
    `,
    [eventId]
  );

  if (eventResult.rows.length === 0) {
    throw new Error(`webhook event ${eventId} not found`);
  }

  const event = eventResult.rows[0] as {
    id: number;
    provider: string;
    eventType: string;
    payload: { ticketId?: number; status?: string };
  };

  try {
    if (event.eventType === "ticket.status.changed") {
      const ticketId = Number(event.payload.ticketId);
      const status = event.payload.status;
      if (!Number.isInteger(ticketId) || !status || !statusSet.has(status as TicketStatus)) {
        throw new Error("invalid ticket.status.changed payload");
      }

      await db.query(
        `
          UPDATE tickets
          SET status = $2, updated_at = now()
          WHERE id = $1
        `,
        [ticketId, status]
      );
    }

    await db.query(
      `
        UPDATE webhook_events
        SET status = 'processed', processed_at = now(), error_message = NULL
        WHERE id = $1
      `,
      [eventId]
    );
  } catch (error) {
    await db.query(
      `
        UPDATE webhook_events
        SET status = 'failed', processed_at = now(), error_message = $2
        WHERE id = $1
      `,
      [eventId, error instanceof Error ? error.message : "unknown_error"]
    );
    throw error;
  }
}

