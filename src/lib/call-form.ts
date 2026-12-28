import { labelFor, QUESTIONS, type ChoiceKey } from "./apply.ts";

// The first call form (migration 20261229140000_first_call_form.sql): what a rep learns on the
// first real call, as fields, one per lead. No SSN and no date of birth. Pure helpers.

export type CallPosition = { funder: string; balance: string; payment: string };
export type CallForm = Record<ChoiceKey, string | null> & {
  position_count: number | null;
  positions: CallPosition[];
  ownership_pct: number | null;
  state: string | null;
  defaults: string | null;
  liens: string | null;
  decides: string | null;
  text_ok: boolean | null;
  best_time: string | null;
  objection: string | null;
};

export const CALL_FORM_COLUMNS =
  "id,amount,purpose,revenue,tib,credit,industry,timeline,position_count,positions,ownership_pct,state,defaults,liens,decides,text_ok,text_ok_at,text_ok_by_name,best_time,objection,updated_at,updated_by_name";

export const emptyCallForm = (): CallForm => ({
  amount: null,
  purpose: null,
  revenue: null,
  tib: null,
  credit: null,
  industry: null,
  timeline: null,
  position_count: null,
  positions: [],
  ownership_pct: null,
  state: null,
  defaults: null,
  liens: null,
  decides: null,
  text_ok: null,
  best_time: null,
  objection: null,
});

export const DECIDES = [
  ["owner", "They do"],
  ["partner", "A partner too"],
  ["manager", "A manager"],
  ["other", "Someone else"],
] as const;
export const YES_NO = [
  ["no", "No"],
  ["yes", "Yes"],
  ["unsure", "Not sure"],
] as const;

/** Rows with anything typed in them. */
export const listedPositions = (f: Pick<CallForm, "positions">) =>
  f.positions.filter((p) => p.funder.trim() || p.balance.trim() || p.payment.trim());

/** What gets saved: empty rows dropped, blanks as nothing. */
export function cleanCallForm(f: CallForm): CallForm {
  const text = (s: string | null) => s?.trim() || null;
  return {
    ...f,
    positions: listedPositions(f),
    best_time: text(f.best_time),
    objection: text(f.objection),
  };
}

/** How much of it is answered, for the closed panel: "9 of 16 answered". */
export function answered(f: CallForm): { done: number; of: number } {
  const keys = Object.keys(emptyCallForm()).filter((k) => k !== "positions") as (keyof CallForm)[];
  const done = keys.filter((k) => f[k] !== null && f[k] !== "").length;
  return { done, of: keys.length };
}

/** The seven quick answers in words, for a one-line summary. */
export const callFormLine = (f: CallForm) =>
  QUESTIONS.flatMap((q) => labelFor(q.key, f[q.key] ?? undefined) ?? []).join(" · ");

/**
 * What the call settles on the application. Ranges (amount, revenue, time in business) stay on the
 * call form: the application asks for exact figures. "" or null leaves the question to them.
 */
export function callAnswers(f: CallForm) {
  const balances = listedPositions(f).map((p) => ({
    funder: p.funder.trim(),
    current: p.balance.trim(),
    payment: p.payment.trim(),
  }));
  return {
    state: f.state,
    liens: f.liens === "yes" || f.liens === "no" ? f.liens : null,
    ownership: f.ownership_pct !== null ? String(f.ownership_pct) : null,
    balances,
    funded: balances.length || f.position_count ? "yes" : f.position_count === 0 ? "no" : "",
  } as const;
}
