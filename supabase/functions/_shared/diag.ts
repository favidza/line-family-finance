import { safeEqual } from "./line.ts";

/** Authorize a diagnostics request against the cron or mirror secret (never echoed back). */
export function diagAuthorized(header: string | null, secrets: { cron: string; mirror: string }): boolean {
  if (!header) return false;
  return [secrets.cron, secrets.mirror].some((s) => s.length > 0 && safeEqual(s, header));
}
