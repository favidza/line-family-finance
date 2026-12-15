export interface AppConfig {
  LIFF_ID?: string;
  API_URL?: string;
}

/** Reads the public runtime config written by `scripts/configure.mjs`. */
export function getAppConfig(): AppConfig {
  return window.APP_CONFIG ?? {};
}

export function configReady(): boolean {
  const { LIFF_ID, API_URL } = getAppConfig();
  return Boolean(
    LIFF_ID && !LIFF_ID.startsWith("REPLACE") && API_URL && !API_URL.includes("REPLACE_PROJECT")
  );
}
