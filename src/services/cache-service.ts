import type Redis from "ioredis";

export function buildListCacheKey(
  prefix: string,
  query: Record<string, string | number | undefined>
): string {
  const normalized = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== "")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}:${value}`)
    .join("|");

  return `${prefix}:${normalized || "default"}`;
}

export async function invalidateByPrefix(redis: Redis, prefix: string): Promise<number> {
  const keys: string[] = [];
  let cursor = "0";

  do {
    const [nextCursor, batch] = await redis.scan(cursor, "MATCH", `${prefix}*`, "COUNT", 200);
    cursor = nextCursor;
    if (batch.length > 0) {
      keys.push(...batch);
    }
  } while (cursor !== "0");

  if (keys.length === 0) {
    return 0;
  }

  return redis.del(...keys);
}

