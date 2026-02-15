import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app";
import { env } from "../../src/config/env";
import { hashPassword } from "../../src/services/auth-service";

describe("tickets production api", () => {
  const setupPool = new Pool({ connectionString: env.DATABASE_URL });
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let api: request.SuperTest<request.Test>;
  let customerId = "";
  let customerToken = "";
  let agentToken = "";

  beforeAll(async () => {
    const schemaSql = await readFile(join(process.cwd(), "src", "db", "schema.sql"), "utf8");
    await setupPool.query(schemaSql);
    await setupPool.query(
      `
      TRUNCATE TABLE
        audit_logs,
        webhook_events,
        ticket_comments,
        tickets,
        refresh_tokens,
        users
      RESTART IDENTITY CASCADE
      `
    );

    const adminHash = await hashPassword("Admin#123456");
    const agentHash = await hashPassword("Agent#123456");
    const customerHash = await hashPassword("Customer#123456");

    const usersResult = await setupPool.query(
      `
      INSERT INTO users (email, password_hash, role)
      VALUES
        ('admin@test.local', $1, 'admin'),
        ('agent@test.local', $2, 'agent'),
        ('customer@test.local', $3, 'customer')
      RETURNING id::text AS id, email
      `,
      [adminHash, agentHash, customerHash]
    );

    customerId = usersResult.rows.find((row) => row.email === "customer@test.local")?.id as string;

    app = await buildApp();
    await app.listen({ host: "127.0.0.1", port: 0 });
    api = request(app.server);

    const customerLogin = await api.post("/api/v1/auth/login").send({
      email: "customer@test.local",
      password: "Customer#123456"
    });
    customerToken = customerLogin.body.accessToken;

    const agentLogin = await api.post("/api/v1/auth/login").send({
      email: "agent@test.local",
      password: "Agent#123456"
    });
    agentToken = agentLogin.body.accessToken;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    await setupPool.end();
  });

  it("authenticates and rotates refresh token", async () => {
    const login = await api.post("/api/v1/auth/login").send({
      email: "customer@test.local",
      password: "Customer#123456"
    });

    expect(login.status).toBe(200);
    expect(login.body.accessToken).toBeTypeOf("string");
    expect(login.body.refreshToken).toBeTypeOf("string");

    const refresh = await api.post("/api/v1/auth/refresh").send({
      refreshToken: login.body.refreshToken
    });

    expect(refresh.status).toBe(200);
    expect(refresh.body.accessToken).toBeTypeOf("string");
    expect(refresh.body.refreshToken).toBeTypeOf("string");
  });

  it("creates ticket and enforces RBAC for status change", async () => {
    const created = await api
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        title: "Falha no recebimento de mensagens",
        description: "Cliente informou que o bot nao recebeu resposta em horario comercial.",
        priority: "high"
      });

    expect(created.status).toBe(201);
    expect(created.body.customerId).toBe(customerId);

    const denied = await api
      .patch(`/api/v1/tickets/${created.body.id}/status`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ status: "resolved" });
    expect(denied.status).toBe(403);

    const allowed = await api
      .patch(`/api/v1/tickets/${created.body.id}/status`)
      .set("Authorization", `Bearer ${agentToken}`)
      .send({ status: "in_progress" });
    expect(allowed.status).toBe(200);
    expect(allowed.body.status).toBe("in_progress");
  });

  it("accepts webhook event and processes asynchronously", async () => {
    const created = await api
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        title: "Webhook test",
        description: "Evento externo alterando status do ticket.",
        priority: "medium"
      });
    expect(created.status).toBe(201);

    const accepted = await api
      .post("/api/v1/webhooks/whatsapp/events")
      .set("x-webhook-secret", env.WEBHOOK_SHARED_SECRET)
      .send({
        eventType: "ticket.status.changed",
        payload: {
          ticketId: created.body.id,
          status: "resolved"
        }
      });

    expect(accepted.status).toBe(202);

    let status = "";
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const found = await setupPool.query("SELECT status FROM tickets WHERE id = $1", [created.body.id]);
      status = found.rows[0]?.status ?? "";
      if (status === "resolved") break;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }

    expect(status).toBe("resolved");
  });
});
