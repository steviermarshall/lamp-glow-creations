import { useCallback, useEffect, useId, useState } from "react";
import { ChevronDown, Loader2, MessageCircle } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { btnPrimary, card } from "@/components/site/layout";
import { chip, input } from "@/components/staff/field-styles";
import { budgetView, usd } from "@/lib/ai-activity";
import { capFrom, reasonLine, type HelpChatRow, type HelpChatTurn } from "@/lib/help-chat-view";
import type { HelpChatAdmin } from "@/lib/help-chat.server";

/**
 * The website's help chat, on AI activity (admins only): its own monthly limit and switch, and what
 * visitors asked and were told. It reads and changes everything through /api/help-chats.
 */
async function call<T>(path = "", body?: Record<string, unknown>): Promise<T> {
  const sb = getSupabase();
  const session = sb ? (await sb.auth.getSession()).data.session : null;
  if (!session) throw new Error("Sign in again.");
  const r = await fetch(`/api/help-chats${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error || `The server answered ${r.status}.`);
  return j;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const NOTE = {
  ok: "When it runs out, visitors get the prepared answers until the 1st. At most a fifth of it is spent in one day.",
  near: "Nearly used up. Then visitors get the prepared answers until the 1st.",
  used: "Used up. Visitors get the prepared answers until the 1st, or until you raise the limit.",
} as const;

/** `hasKey` changes when a key is added above, so the card says On at once. */
export function HelpChats({ hasKey }: { hasKey: boolean }) {
  const capId = useId();
  const [data, setData] = useState<HelpChatAdmin | null>(null);
  const [cap, setCap] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const take = useCallback((d: HelpChatAdmin) => {
    setData(d);
    setCap(d.settings ? String(d.settings.monthly_cap_usd) : "");
    setError("");
  }, []);
  const run = useCallback(
    async (body?: Record<string, unknown>) => {
      setBusy(true);
      try {
        take(await call<HelpChatAdmin>("", body));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't load the website chats.");
      } finally {
        setBusy(false);
      }
    },
    [take],
  );
  useEffect(() => {
    void run();
  }, [run]);

  const s = data?.settings ?? null;
  const on = !!s?.is_on && hasKey;
  const v = budgetView(data?.spent ?? 0, s?.monthly_cap_usd ?? 0);

  return (
    <div className={cn(card, "mt-4 p-5")} data-help-chats>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display text-base font-semibold">
          <MessageCircle className="size-4" /> Website help chat
        </h3>
        {data && (
          <span
            className={cn(
              "rounded-full px-2.5 py-0.5 text-xs font-semibold",
              on ? "bg-leaf/20 text-forest" : "bg-sand text-ink",
            )}
            data-help-switch={on ? "on" : "off"}
          >
            {on ? "On" : "Off"}
          </span>
        )}
      </div>

      {error && (
        <p className="mt-3 rounded-xl bg-sand px-4 py-3 text-sm" role="alert">
          {error}
        </p>
      )}
      {!data && !error && (
        <p className="mt-3 flex items-center gap-2 text-sm text-smoke">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </p>
      )}
      {data && !s && (
        <p className="mt-3 text-sm text-smoke" data-help-setup>
          Not set up yet. The chat on getlamp.app uses its prepared answers until its part of the
          database has been added.
        </p>
      )}

      {data && s && (
        <>
          <p className="mt-3 text-2xl font-bold tabular-nums">
            {usd(data.spent)}
            <span className="text-sm font-normal text-smoke">
              {" "}
              of ${s.monthly_cap_usd.toFixed(0)} this month
            </span>
          </p>
          <div
            className="mt-3 h-2 overflow-hidden rounded-full bg-sand"
            role="progressbar"
            aria-label="Website help chat: share of this month's limit used"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(v.fill * 100)}
          >
            <div
              className={cn("h-full rounded-full", v.state === "ok" ? "bg-leaf" : "bg-ink")}
              style={{ width: `${Math.max(v.fill * 100, data.spent > 0 ? 2 : 0)}%` }}
            />
          </div>
          <p className="mt-3 text-sm text-smoke">
            {!hasKey
              ? "Off: Lamp has no Anthropic key yet. Visitors get the prepared answers."
              : !s.is_on
                ? "Off: visitors get the prepared answers."
                : NOTE[v.state]}
          </p>

          <form
            className="mt-4 flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (capFrom(cap) === null) setError("Enter a limit from $0 to $5,000 a month.");
              else void run({ action: "settings", monthly_cap_usd: capFrom(cap) });
            }}
          >
            <div>
              <label htmlFor={capId} className="text-sm font-medium">
                Monthly limit, in dollars
              </label>
              <input
                id={capId}
                inputMode="numeric"
                className={cn(input, "mt-1 min-h-11 w-40")}
                value={cap}
                onChange={(e) => setCap(e.target.value)}
              />
            </div>
            <button type="submit" className={cn(btnPrimary, "min-h-11")} disabled={busy}>
              Save the limit
            </button>
            <button
              type="button"
              className={cn(chip, "min-h-11 px-4")}
              disabled={busy}
              onClick={() => void run({ action: "settings", is_on: !s.is_on })}
            >
              {s.is_on ? "Switch the AI off" : "Switch the AI on"}
            </button>
          </form>
          {s.updated_by && (
            <p className="mt-2 text-xs text-smoke">Last changed by {s.updated_by}.</p>
          )}

          <h4 className="mt-6 text-sm font-semibold">What visitors asked</h4>
          {data.chats.length === 0 ? (
            <p className="mt-2 text-sm text-smoke">
              Nothing yet. Each conversation on the website shows here.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {data.chats.map((c) => (
                <Conversation
                  key={c.id}
                  c={c}
                  busy={busy}
                  onDelete={() => void run({ action: "delete", chat: c.id })}
                />
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-smoke">
            The latest 50, newest first. The words are deleted 180 days after the last message.
          </p>
        </>
      )}
    </div>
  );
}

function Conversation({
  c,
  busy,
  onDelete,
}: {
  c: HelpChatRow;
  busy: boolean;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<HelpChatTurn[] | null>(null);
  const [error, setError] = useState("");
  const [sure, setSure] = useState(false);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (!next) return;
    try {
      const r = await call<{ turns: HelpChatTurn[] }>(`?chat=${encodeURIComponent(c.id)}`);
      setTurns(r.turns);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that conversation.");
    }
  };

  return (
    <li className="py-3 text-sm" data-help-chat={c.id}>
      <button
        type="button"
        className="flex min-h-11 w-full items-start justify-between gap-3 text-left"
        aria-expanded={open}
        onClick={() => void toggle()}
      >
        <span className="min-w-0">
          <span className="block break-words font-medium">{c.first_question || "(empty)"}</span>
          <span className="block text-smoke">
            {when(c.last_at)} · {c.questions} {c.questions === 1 ? "question" : "questions"},{" "}
            {c.by_ai} answered by AI · {usd(c.cost)}
            {c.page && c.page !== "/" ? ` · from ${c.page}` : ""}
          </span>
        </span>
        <ChevronDown
          className={cn("mt-1 size-4 shrink-0 transition-transform", open && "rotate-180")}
        />
      </button>
      {open && (
        <div className="mt-2 rounded-xl bg-sand/60 p-4">
          {error && <p role="alert">{error}</p>}
          {!turns && !error && (
            <p className="flex items-center gap-2 text-smoke">
              <Loader2 className="size-4 animate-spin" /> Loading…
            </p>
          )}
          {turns && (
            <ol className="space-y-4">
              {turns.map((t) => {
                const reason = reasonLine(t);
                return (
                  <li key={t.id}>
                    <p className="break-words font-medium">Visitor: {t.question}</p>
                    {t.answer && <p className="mt-1 whitespace-pre-wrap break-words">{t.answer}</p>}
                    {t.shown.map((line) => (
                      <p key={line} className="mt-1 text-smoke">
                        {line}
                      </p>
                    ))}
                    {reason && <p className="mt-1 text-smoke">{reason}</p>}
                  </li>
                );
              })}
            </ol>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {sure ? (
              <>
                <span>Delete this conversation for good?</span>
                <button
                  type="button"
                  className={cn(chip, "min-h-11 px-4")}
                  disabled={busy}
                  onClick={onDelete}
                >
                  Yes, delete it
                </button>
                <button
                  type="button"
                  className={cn(chip, "min-h-11 px-4")}
                  onClick={() => setSure(false)}
                >
                  Keep it
                </button>
              </>
            ) : (
              <button
                type="button"
                className={cn(chip, "min-h-11 px-4")}
                onClick={() => setSure(true)}
              >
                Delete
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
