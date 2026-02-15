import type { Role } from "../services/auth-service";

export type JwtUser = {
  sub: string;
  email: string;
  role: Role;
  type: "access" | "refresh";
  jti?: string;
  iat?: number;
  exp?: number;
};

