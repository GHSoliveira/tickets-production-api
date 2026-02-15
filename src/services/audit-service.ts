import type { Pool } from "pg";

type AuditInput = {
  actorUserId?: string | null;
  action: string;
  entity: string;
  entityId: string;
  metadata?: Record<string, unknown>;
};

export async function createAuditLog(db: Pool, input: AuditInput): Promise<void> {
  await db.query(
    `
      INSERT INTO audit_logs (actor_user_id, action, entity, entity_id, metadata)
      VALUES ($1, $2, $3, $4, $5::jsonb)
    `,
    [
      input.actorUserId ?? null,
      input.action,
      input.entity,
      input.entityId,
      JSON.stringify(input.metadata ?? {})
    ]
  );
}

