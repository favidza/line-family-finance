function need(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

export const env = {
  get supabaseUrl(): string {
    return need("SUPABASE_URL");
  },
  get serviceRoleKey(): string {
    return need("SUPABASE_SERVICE_ROLE_KEY");
  },
  get lineChannelSecret(): string {
    return need("LINE_CHANNEL_SECRET");
  },
  get lineAccessToken(): string {
    return need("LINE_CHANNEL_ACCESS_TOKEN");
  },
  get liffChannelId(): string {
    return need("LIFF_CHANNEL_ID");
  },
  get liffId(): string {
    return Deno.env.get("LIFF_ID") ?? "";
  },
  get mirrorSecret(): string {
    return Deno.env.get("MIRROR_SECRET") ?? "";
  },
  get cronSecret(): string {
    return Deno.env.get("CRON_SECRET") ?? "";
  },
};

export function liffUrl(path = "index.html"): string {
  const id = env.liffId;
  if (!id) return "https://liff.line.me/";
  return `https://liff.line.me/${id}/${path.replace(/^\//, "")}`;
}
