const values: Record<string, string> = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
  LINE_CHANNEL_SECRET: "test-channel-secret",
  LINE_CHANNEL_ACCESS_TOKEN: "test-channel-token",
  LIFF_CHANNEL_ID: "1234567890",
  LIFF_ID: "2012833506-EQHl8NRL",
};

(globalThis as Record<string, unknown>).Deno = {
  env: { get: (key: string) => values[key] },
};
