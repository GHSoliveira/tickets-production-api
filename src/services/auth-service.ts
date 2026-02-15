import { createHash, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import type { FastifyInstance } from "fastify";
import jwt from "jsonwebtoken";
import { env } from "../config/env";

export type Role = "admin" | "agent" | "customer";

export type AuthUser = {
  id: string;
  email: string;
  role: Role;
  passwordHash: string;
};

type JwtAccessPayload = {
  sub: string;
  email: string;
  role: Role;
  type: "access";
};

type JwtRefreshPayload = {
  sub: string;
  email: string;
  role: Role;
  type: "refresh";
  jti: string;
};

export function signRefreshToken(payload: JwtRefreshPayload): string {
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN
  });
}

export function verifyRefreshToken(token: string): JwtRefreshPayload {
  return jwt.verify(token, env.JWT_REFRESH_SECRET) as JwtRefreshPayload;
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function findUserByEmail(app: FastifyInstance, email: string): Promise<AuthUser | null> {
  const result = await app.db.query(
    `
      SELECT
        id::text AS id,
        email,
        role,
        password_hash AS "passwordHash"
      FROM users
      WHERE email = $1
      LIMIT 1
    `,
    [email.toLowerCase()]
  );

  return result.rows[0] ?? null;
}

export async function issueAuthTokens(
  app: FastifyInstance,
  user: Pick<AuthUser, "id" | "email" | "role">
): Promise<{ accessToken: string; refreshToken: string }> {
  const refreshJti = randomUUID();
  const accessPayload: JwtAccessPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    type: "access"
  };
  const refreshPayload: JwtRefreshPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    type: "refresh",
    jti: refreshJti
  };

  const accessToken = await app.jwt.sign(accessPayload);
  const refreshToken = signRefreshToken(refreshPayload);
  const refreshTokenHash = hashRefreshToken(refreshToken);

  await app.db.query(
    `
      INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
      VALUES ($1, $2, $3, now() + $4::interval)
    `,
    [refreshJti, user.id, refreshTokenHash, normalizeInterval(env.JWT_REFRESH_EXPIRES_IN)]
  );

  return { accessToken, refreshToken };
}

function normalizeInterval(value: string): string {
  if (value.endsWith("d")) {
    return `${value.replace("d", "")} days`;
  }
  if (value.endsWith("h")) {
    return `${value.replace("h", "")} hours`;
  }
  if (value.endsWith("m")) {
    return `${value.replace("m", "")} minutes`;
  }
  return "7 days";
}

export async function revokeRefreshToken(app: FastifyInstance, jti: string): Promise<void> {
  await app.db.query(
    `
      UPDATE refresh_tokens
      SET revoked_at = now()
      WHERE id = $1 AND revoked_at IS NULL
    `,
    [jti]
  );
}

export async function revokeAllUserRefreshTokens(app: FastifyInstance, userId: string): Promise<void> {
  await app.db.query(
    `
      UPDATE refresh_tokens
      SET revoked_at = now()
      WHERE user_id = $1 AND revoked_at IS NULL
    `,
    [userId]
  );
}
