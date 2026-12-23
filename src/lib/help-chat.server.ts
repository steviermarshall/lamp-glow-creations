// The website's help chat, server side (migration 20261223190000_help_chat.sql). Never import this
// from browser code: the route files load it inside their handlers.
//
//   GET  /api/help-chat         is Claude answering right now, and are conversations saved?
//   POST /api/help-chat         { text, token?, page? }: one question, answered by Claude or sent
//                               back with ai: false, and the page shows its prepared answer
//   GET  /api/help-chats   admins: the settings and the latest conversations
//   GET  /api/help-chats?chat=<id>   admins: one conversation
//   POST /api/help-chats   admins: change the limit, switch it on or off, delete one
//
// Anyone can call the first two, so the database decides before any money is spent
// (help_chat_begin: the monthly limit, the day's share of it, the per-visitor limits). Without its
// tables, without a key, or when anything at all goes wrong, the answer is ai: false and the page
// uses the prepared answers. LAMP_HELP_CHAT=off in the server's secrets switches Claude off here.

import Anthropic from "@anthropic-ai/sdk";
import { caller, env, json, service, SERVICE_KEY, SUPABASE_URL } from "@/lib/funder-send.server";
import { anthropicKey } from "@/lib/ai-key.server";
import { clientIp, readJson } from "@/lib/application-links.server";
import { hashToken, isToken, newToken } from "@/lib/application-links";
import { MODEL, staff, why } from "@/lib/brain.server";
import { monthStart } from "@/lib/ai-activity";
import {
  answer,
  type Ask,
  bill,
  cardLines,
  holdsPrivateNumber,
  MAX_QUESTION,
  PRIVATE_REPLY,
  RESERVE_USD,
  SYSTEM,
  TOOLS,
  type Turn,
} from "@/lib/help-chat";
import {
  capFrom,
  type HelpChatRow,
  type HelpChatSettings,
  type HelpChatTurn,
} from "@/lib/help-chat-view";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CALL_MS = 20_000; // one call to Claude
const TOTAL_MS = 25_000; // no new call starts after this; the page gives up at 50 seconds

export const switchedOff = () => env("LAMP_HELP_CHAT").toLowerCase() === "off";
const table = (name: string) => service().from(name as never);
const ready = () => !!SUPABASE_URL() && !!SERVICE_KEY();
const text = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** The limit and the switch, or null when the tables aren't there yet (or can't be read). */
export async function helpChatSettings(): Promise<HelpChatSettings | null> {
  const r = await table("help_chat_settings")
    .select("is_on,monthly_cap_usd,updated_by,updated_at")
    .maybeSingle();
  const row = r.data as Record<string, unknown> | null;
  if (r.error || !row) return null;
  return {
    is_on: row["is_on"] === true,
    monthly_cap_usd: num(row["monthly_cap_usd"]),
    updated_by: text(row["updated_by"]) || null,
    updated_at: text(row["updated_at"]) || null,
  };
}

/** What the help chat has cost this month, questions being answered now included. */
export async function helpChatSpent(now = new Date()): Promise<number> {
  const r = await service().rpc(
    "help_chat_spent" as never,
    { _since: monthStart(now).toISOString() } as never,
  );
  return r.error ? 0 : num(r.data);
}

// ---------- GET: which kind of answers the page should announce ----------
let status: { at: number; body: { ai: boolean; saved: boolean } } | null = null;
const STATUS_MS = 60_000;

export async function helpChatStatus(): Promise<Response> {
  if (!status || Date.now() - status.at > STATUS_MS) {
    let body = { ai: false, saved: false };
    try {
      const s = ready() ? await helpChatSettings() : null;
      if (s) {
        const on =
          s.is_on &&
          !switchedOff() &&
          !!(await anthropicKey()).key &&
          (await helpChatSpent()) + RESERVE_USD <= s.monthly_cap_usd;
        body = { ai: on, saved: true };
      }
    } catch {
      /* say prepared answers */
    }
    status = { at: Date.now(), body };
  }
  return new Response(JSON.stringify(status.body), {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60" },
  });
}

// ---------- POST: one question ----------
/** The call to Claude: the same model, fallback and effort as Lamp's other short jobs. */
function claude(key: string): Ask {
  const client = new Anthropic({ apiKey: key, timeout: CALL_MS, maxRetries: 0 });
  return async (messages, toolsAllowed) => {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 3000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      tools: TOOLS,
      tool_choice: { type: toolsAllowed ? "auto" : "none" },
      messages: messages as Anthropic.Beta.Messages.BetaMessageParam[],
    });
    return res as unknown as Awaited<ReturnType<Ask>>;
  };
}

type Begun = {
  saved: boolean;
  ai: boolean;
  reason: string | null;
  turn?: number;
  history?: Turn[];
};

export async function helpChatAsk(request: Request): Promise<Response> {
  // the chat is Lamp's own page's; a script on another site doesn't get to spend Lamp's money
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return json(403, { error: "Ask on getlamp.app." });
  const body = await readJson<{ text?: unknown; token?: unknown; page?: unknown }>(request, 4096);
  if (body instanceof Response) return body;
  const question = text(body.text).trim();
  if (!question) return json(400, { error: "Write a question first." });
  if (question.length > MAX_QUESTION)
    return json(400, { error: `Keep a question under ${MAX_QUESTION} characters.` });
  // not saved and not sent to Claude
  if (holdsPrivateNumber(question))
    return json(200, { ai: false, reason: "private", text: PRIVATE_REPLY });
  if (!ready()) return json(200, { ai: false, reason: "off" });

  const started = Date.now();
  const token = isToken(body.token) ? body.token : newToken();
  const svc = service();
  try {
    const key = switchedOff() ? "" : (await anthropicKey()).key;
    const page = text(body.page);
    const b = await svc.rpc(
      "help_chat_begin" as never,
      {
        _token_hash: await hashToken(token),
        _ip: clientIp(request),
        _question: question,
        _page: /^\/[a-z-]{0,60}$/.test(page) ? page : null,
        _ai: !!key,
        _reserve: RESERVE_USD,
      } as never,
    );
    const begun = b.data as Begun | null;
    if (b.error || !begun) return json(200, { ai: false, reason: "off" });
    if (!begun.ai || !begun.turn)
      return json(200, { ai: false, reason: begun.reason, ...(begun.saved ? { token } : {}) });

    const got = await answer(
      claude(key),
      begun.history ?? [],
      question,
      why,
      () => Date.now() - started > TOTAL_MS,
    );
    const cost = bill(got.usage);
    const saved = await svc.rpc(
      "help_chat_finish" as never,
      {
        _turn: begun.turn,
        _ok: got.text !== null,
        _answer: got.text,
        _cards: got.text === null ? null : got.cards,
        _reason: got.error,
        _model: got.model,
        _input: cost.input,
        _output: cost.output,
        _cache_read: cost.cacheRead,
        _cache_write: cost.cacheWrite,
        _cost: Number(cost.cost.toFixed(4)),
      } as never,
    );
    // the words stay out of the logs; the question keeps its booked price, so the limit still holds
    if (saved.error) console.error("help chat: the answer wasn't saved", saved.error.message);
    if (got.text === null) {
      console.warn("help chat: prepared answer used:", got.error);
      return json(200, { ai: false, reason: "failed", token });
    }
    return json(200, { ai: true, text: got.text, cards: got.cards, token });
  } catch (e) {
    console.error("help chat:", e instanceof Error ? e.name : "failed");
    return json(200, { ai: false, reason: "failed", token });
  }
}

// ---------- Staff > AI activity ----------
async function admin(request: Request) {
  if (!ready()) return json(500, { error: "The server is missing its database settings." });
  const who = await caller(request);
  if (!who) return json(401, { error: "Sign in first." });
  const me = await staff(who.userId);
  if (!me?.isAdmin) return json(403, { error: "Website conversations are for Lamp's admins." });
  return me;
}

const LISTED = 50;
export type HelpChatAdmin = {
  /** null until the database part (20261223190000_help_chat.sql) has run */
  settings: HelpChatSettings | null;
  spent: number;
  chats: HelpChatRow[];
};

async function overview(): Promise<Response> {
  const settings = await helpChatSettings();
  if (!settings) return json(200, { settings: null, spent: 0, chats: [] } satisfies HelpChatAdmin);
  const chats = await table("help_chats")
    .select("id,page,created_at,last_at")
    .order("last_at", { ascending: false })
    .limit(LISTED);
  if (chats.error)
    return json(503, { error: "Couldn't read the conversations. Try again in a minute." });
  const list = (chats.data ?? []) as Record<string, unknown>[];
  const turns = list.length
    ? await table("help_chat_turns")
        .select("chat_id,question,state,cost_usd")
        .in("chat_id", list.map((c) => String(c["id"])) as never)
        .order("id", { ascending: true })
        .limit(5000)
    : { data: [], error: null };
  if (turns.error)
    return json(503, { error: "Couldn't read the conversations. Try again in a minute." });
  const by = new Map<string, Record<string, unknown>[]>();
  for (const t of (turns.data ?? []) as Record<string, unknown>[]) {
    const id = String(t["chat_id"]);
    by.set(id, [...(by.get(id) ?? []), t]);
  }
  return json(200, {
    settings,
    spent: await helpChatSpent(),
    chats: list.map((c): HelpChatRow => {
      const mine = by.get(String(c["id"])) ?? [];
      return {
        id: String(c["id"]),
        page: text(c["page"]) || null,
        created_at: String(c["created_at"]),
        last_at: String(c["last_at"]),
        first_question: text(mine[0]?.["question"]),
        questions: mine.length,
        by_ai: mine.filter((t) => t["state"] === "ai").length,
        cost: mine.reduce((n, t) => n + num(t["cost_usd"]), 0),
      };
    }),
  } satisfies HelpChatAdmin);
}

export async function helpChatAdminGet(request: Request): Promise<Response> {
  const me = await admin(request);
  if (me instanceof Response) return me;
  const id = new URL(request.url).searchParams.get("chat");
  if (id === null) return overview();
  if (!UUID.test(id)) return json(400, { error: "Which conversation?" });
  const r = await table("help_chat_turns")
    .select("id,created_at,question,answer,cards,state,reason")
    .eq("chat_id", id)
    .order("id", { ascending: true })
    .limit(500);
  if (r.error) return json(503, { error: "Couldn't read that conversation. Try again." });
  return json(200, {
    turns: ((r.data ?? []) as Record<string, unknown>[]).map((t): HelpChatTurn => ({
      id: num(t["id"]),
      at: String(t["created_at"]),
      question: text(t["question"]),
      answer: text(t["answer"]) || null,
      shown: cardLines(t["cards"]),
      state: t["state"] as HelpChatTurn["state"],
      reason: text(t["reason"]) || null,
    })),
  });
}

export async function helpChatAdminPost(request: Request): Promise<Response> {
  const me = await admin(request);
  if (me instanceof Response) return me;
  const body = await readJson<Record<string, unknown>>(request, 1024);
  if (body instanceof Response) return body;

  if (body["action"] === "delete") {
    if (!UUID.test(text(body["chat"]))) return json(400, { error: "Which conversation?" });
    const r = await service().rpc("help_chat_delete" as never, { _chat: body["chat"] } as never);
    if (r.error) return json(503, { error: "Couldn't delete it. Try again in a minute." });
    return overview();
  }
  if (body["action"] === "settings") {
    const change: Record<string, unknown> = {
      updated_by: (me.name ?? "an admin").slice(0, 120),
      updated_at: new Date().toISOString(),
    };
    if (typeof body["is_on"] === "boolean") change["is_on"] = body["is_on"];
    if (body["monthly_cap_usd"] !== undefined) {
      const cap = capFrom(body["monthly_cap_usd"]);
      if (cap === null) return json(400, { error: "Enter a limit from $0 to $5,000 a month." });
      change["monthly_cap_usd"] = cap;
    }
    const r = await table("help_chat_settings")
      .update(change as never)
      .eq("id", true as never);
    if (r.error) return json(503, { error: "Couldn't save that. Try again in a minute." });
    status = null;
    return overview();
  }
  return json(400, { error: "Unknown action." });
}
