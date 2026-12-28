/** Calls logged on a lead, and the grade a rep gives it: words, order and labels. */

export const CALL_RESULTS = ["no_answer", "voicemail", "talked", "wrong_number"] as const;
export type CallResult = (typeof CALL_RESULTS)[number];
export const CALL_RESULT_LABEL: Record<CallResult, string> = {
  no_answer: "No answer",
  voicemail: "Voicemail",
  talked: "Talked",
  wrong_number: "Wrong number",
};

export const GRADES = ["A", "B", "C", "D"] as const;
export type Grade = (typeof GRADES)[number];
/** What each letter means is Stevie's call. Empty until then; shown as a tooltip once filled in. */
export const GRADE_MEANING: Record<Grade, string> = { A: "", B: "", C: "", D: "" };

export type Called = {
  call_count?: number | null;
  last_called_at?: string | null;
  /** worked before calls were counted, so older tries aren't in the number */
  calls_at_least?: boolean | null;
};

const DAY = 86_400_000;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "today", "yesterday", "Tue" this past week, then "Dec 3". */
export function calledOn(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const days = Math.round((midnight(now) - midnight(d)) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return d.toLocaleDateString("en-US", { weekday: "short" });
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** "3 calls, last Tue"; "At least 1 call, last Dec 3"; "No calls yet". */
export function callLine(r: Called, now = new Date()): string {
  const n = r.call_count ?? 0;
  if (n < 1) return "No calls yet";
  const count = `${r.calls_at_least ? "At least " : ""}${n} call${n === 1 ? "" : "s"}`;
  return r.last_called_at ? `${count}, last ${calledOn(r.last_called_at, now)}` : count;
}

export const LEAD_ORDERS = ["best", "fewest", "longest", "grade"] as const;
export type LeadOrder = (typeof LEAD_ORDERS)[number];
export const LEAD_ORDER_LABEL: Record<LeadOrder, string> = {
  best: "Best first",
  fewest: "Fewest calls",
  longest: "Longest since last call",
  grade: "Grade, A first",
};

/** The database order for each choice. Leads never called come first where calls decide. */
export function orderColumns(
  o: LeadOrder,
): { column: string; ascending: boolean; nullsFirst: boolean }[] {
  if (o === "fewest")
    return [
      { column: "call_count", ascending: true, nullsFirst: true },
      { column: "last_called_at", ascending: true, nullsFirst: true },
    ];
  if (o === "longest") return [{ column: "last_called_at", ascending: true, nullsFirst: true }];
  if (o === "grade") return [{ column: "grade", ascending: true, nullsFirst: false }];
  return [];
}

/** The status a logged call leaves behind, the same rule as log_call in the database. */
export function statusAfter(status: string, result: CallResult): string {
  if (result === "wrong_number" || !["new", "called", "no_answer"].includes(status)) return status;
  return result === "talked" ? "called" : "no_answer";
}

/** Website leads load all at once, so their order and grade filter run on the page. */
export function arrange<T extends { id: string }>(
  rows: T[],
  calls: Record<string, Called & { grade?: string | null }> | null,
  order: LeadOrder,
  grade: Grade | "none" | "",
): T[] {
  if (!calls) return rows;
  const of = (r: T) => calls[r.id] ?? {};
  const last = (r: T) => (of(r).last_called_at ? Date.parse(of(r).last_called_at as string) : 0);
  const count = (r: T) => of(r).call_count ?? 0;
  const letter = (r: T) => of(r).grade ?? "Z";
  const kept = grade ? rows.filter((r) => (of(r).grade ?? "none") === grade) : [...rows];
  if (order === "fewest") kept.sort((a, b) => count(a) - count(b) || last(a) - last(b));
  if (order === "longest") kept.sort((a, b) => last(a) - last(b));
  if (order === "grade") kept.sort((a, b) => letter(a).localeCompare(letter(b)));
  return kept;
}
