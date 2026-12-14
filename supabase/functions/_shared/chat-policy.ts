import type { Parsed } from "./parse.ts";

export type ChatSurface = "reply" | "direct" | "ignore";

/**
 * Where a chat message's answer may be shown.
 * - `reply`: safe to answer in the chat itself (transactions, help, anything in 1:1).
 * - `direct`: financial detail — push to the member's 1:1 chat and only a notice here.
 * - `ignore`: unparsed chatter in a group/room — stay silent rather than spam the family.
 */
export function chatSurface(sourceType: "user" | "group" | "room", parsed: Parsed | null): ChatSurface {
  if (sourceType === "user") return "reply";
  if (!parsed) return "ignore";
  if (parsed.kind === "tx") return "reply";
  if (parsed.kind === "command" && parsed.command === "help") return "reply";
  return "direct";
}
