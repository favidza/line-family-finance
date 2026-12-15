import type { Bootstrap } from "./types";

export const BOOTSTRAP_CACHE_KEY = "lff.bootstrap.v1";
export const BOOTSTRAP_TTL_MS = 30_000;
export const BOOTSTRAP_MAX_STALE_MS = 5 * 60_000;

export interface BootstrapCacheEntry {
  at: number;
  data: Bootstrap;
}

let memoryEntry: BootstrapCacheEntry | null = null;
let memoryFallbackActive = false;

function isValidEntry(value: unknown): value is BootstrapCacheEntry {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { at?: unknown; data?: unknown };
  if (typeof candidate.at !== "number" || !Number.isFinite(candidate.at)) return false;
  if (typeof candidate.data !== "object" || candidate.data === null) return false;
  const data = candidate.data as {
    member?: { id?: unknown } | null;
    summary?: unknown;
  };
  if (typeof data.member?.id !== "string" || data.member.id.length === 0) return false;
  if (typeof data.summary !== "object" || data.summary === null) return false;
  return true;
}

export function readBootstrapCache(now: number = Date.now()): BootstrapCacheEntry | null {
  let raw: string | null = null;
  let storageReadFailed = false;
  try {
    raw = window.sessionStorage.getItem(BOOTSTRAP_CACHE_KEY);
  } catch {
    storageReadFailed = true;
  }

  let parsed: unknown;
  if (storageReadFailed || memoryFallbackActive) {
    parsed = memoryEntry;
  } else if (raw === null) {
    return null;
  } else {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }

  if (!isValidEntry(parsed)) return null;
  if (now - parsed.at > BOOTSTRAP_MAX_STALE_MS) return null;
  return parsed;
}

export function isFresh(entry: BootstrapCacheEntry, now: number = Date.now()): boolean {
  return now - entry.at <= BOOTSTRAP_TTL_MS;
}

export function writeBootstrapCache(data: Bootstrap, now: number = Date.now()): void {
  const entry: BootstrapCacheEntry = { at: now, data };
  memoryEntry = entry;
  try {
    window.sessionStorage.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify(entry));
    memoryFallbackActive = false;
  } catch {
    memoryFallbackActive = true;
  }
}

export function clearBootstrapCache(): void {
  memoryEntry = null;
  memoryFallbackActive = false;
  try {
    window.sessionStorage.removeItem(BOOTSTRAP_CACHE_KEY);
  } catch {
    // Storage can be unavailable; clearing memory is enough.
  }
}
