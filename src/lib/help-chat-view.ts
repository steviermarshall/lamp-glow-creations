// The website help chat on Staff > AI activity: the shapes its server route returns and the wording
// around them. Apart from help-chat.ts so the staff pages don't carry Claude's instructions. No
// imports, so the Deno tests load it as is.

export type HelpChatRow = {
  id: string;
  page: string | null;
  created_at: string;
  last_at: string;
  first_question: string;
  questions: number;
  /** how many of them Claude answered; the rest got a prepared answer */
  by_ai: number;
  cost: number;
};
export type HelpChatTurn = {
  id: number;
  at: string;
  question: string;
  answer: string | null;
  shown: string[];
  state: "pending" | "ai" | "prepared" | "failed";
  reason: string | null;
};
export type HelpChatSettings = {
  is_on: boolean;
  monthly_cap_usd: number;
  updated_by: string | null;
  updated_at: string | null;
};

const REASON: Record<string, string> = {
  off: "Claude was off",
  month_limit: "This month's limit was used up",
  day_limit: "That day's share of the limit was used up",
  chat_limit: "The conversation reached its limit",
  visitor_limit: "That visitor reached the hourly or daily limit",
};
/** Why a question got a prepared answer, for the admin's view. */
export const reasonLine = (t: Pick<HelpChatTurn, "state" | "reason">): string | null =>
  t.state === "ai"
    ? null
    : t.state === "pending"
      ? "No answer was saved."
      : `Prepared answer shown. ${REASON[t.reason ?? ""] ?? t.reason ?? "Claude couldn't answer"}`.replace(
          /\.?$/,
          ".",
        );

/** The monthly limit an admin typed, in whole dollars, or null when it isn't one. */
export function capFrom(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 5000 ? Math.round(n) : null;
}
