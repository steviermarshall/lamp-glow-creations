import { useEffect, useRef, useState } from "react";
import { ClipboardList, Loader2, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { stamp } from "@/lib/staff";
import { btnPrimary, card } from "@/components/site/layout";
import { Field } from "@/components/staff/fields";
import { chip, chipDark, input, textarea } from "@/components/staff/field-styles";
import { GradeSelect } from "@/components/staff/log-call";
import { factsDb } from "@/lib/file-facts-db";
import { QUESTIONS } from "@/lib/apply";
import { US_STATES } from "@/lib/application-details";
import type { Grade } from "@/lib/lead-calls";
import {
  answered,
  CALL_FORM_COLUMNS,
  callFormLine,
  cleanCallForm,
  DECIDES,
  emptyCallForm,
  YES_NO,
  type CallForm,
  type CallPosition,
} from "@/lib/call-form";

export type CallLead = { engine: number } | { web: string };
type Saved = CallForm & {
  id: number;
  text_ok_at: string | null;
  text_ok_by_name: string | null;
  updated_at: string;
  updated_by_name: string | null;
};
const where = (lead: CallLead): [string, number | string] =>
  "engine" in lead ? ["engine_lead_id", lead.engine] : ["lead_id", lead.web];

/** The saved form for a lead, or null: for Start application. */
export async function savedCallForm(lead: CallLead): Promise<CallForm | null> {
  const db = factsDb();
  if (!db) return null;
  const { data } = await db
    .from("call_forms")
    .select(CALL_FORM_COLUMNS)
    .eq(...where(lead))
    .maybeSingle();
  return (data as Saved | null) ?? null;
}

/**
 * The first call on one screen. Saves as the rep types, half filled is fine. "Finish the call"
 * counts one call unless Talked was already pressed for this one. Nothing here sends a text or an
 * email, and there is no box for an SSN or a date of birth.
 */
export function CallFormPanel({
  lead,
  name,
  grade,
  saving,
  onGrade,
  onCall,
  talked,
}: {
  lead: CallLead;
  name: string | null;
  grade: string | null | undefined;
  saving: boolean;
  onGrade: (g: Grade | null) => void;
  /** Logs one call with Talked; false when it didn't save. */
  onCall: () => Promise<boolean>;
  /** Bumped when Talked is pressed: opens the form for a call that's already counted. */
  talked: number;
}) {
  const [form, setForm] = useState<CallForm | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [ready, setReady] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [counted, setCounted] = useState(false);
  const [state, setState] = useState<"" | "saving" | "saved">("");
  const [error, setError] = useState("");
  // the percent as typed, so "33." isn't cut short on its way to 33.3
  const [own, setOwn] = useState<string | null>(null);
  const rowId = useRef<number | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waiting = useRef<CallForm | null>(null);
  const [col, id] = where(lead);

  useEffect(() => {
    const db = factsDb();
    if (!db) return;
    let live = true;
    void db
      .from("call_forms")
      .select(CALL_FORM_COLUMNS)
      .eq(col, id)
      .maybeSingle()
      .then(({ data, error: e }) => {
        if (!live) return;
        setReady(!e);
        const row = data as Saved | null;
        rowId.current = row?.id ?? null;
        setSaved(row);
        setForm(row ? { ...emptyCallForm(), ...row } : emptyCallForm());
      });
    return () => {
      live = false;
    };
  }, [col, id]);

  useEffect(() => {
    if (!talked) return;
    setOpen(true);
    setCounted(true);
  }, [talked]);

  /** Writes what's waiting, one write after another, so a fast typist never makes two rows. */
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const next = waiting.current;
    waiting.current = null;
    if (!next) return chain.current;
    const db = factsDb();
    if (!db) return chain.current;
    const keys = Object.keys(emptyCallForm()) as (keyof CallForm)[];
    const clean = cleanCallForm(next);
    const patch = Object.fromEntries(keys.map((k) => [k, clean[k]]));
    setState("saving");
    const write = async () => {
      const res = rowId.current
        ? await db
            .from("call_forms")
            .update(patch)
            .eq("id", rowId.current)
            .select(CALL_FORM_COLUMNS)
            .single()
        : await db
            .from("call_forms")
            .insert({ ...patch, [col]: id } as never)
            .select(CALL_FORM_COLUMNS)
            .single();
      if (res.error) {
        // kept, so Finish tries again rather than losing it
        waiting.current ??= next;
        setState("");
        setError(
          res.error.code === "23505"
            ? "Someone else just started this form. Refresh to see theirs."
            : `Not saved: ${res.error.message}`,
        );
        return false;
      }
      const row = res.data as unknown as Saved;
      rowId.current = row.id;
      setSaved(row);
      setError("");
      setState("saved");
      return true;
    };
    chain.current = chain.current.then(write, write);
    return chain.current;
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  // closing the lead's page saves the last thing typed
  useEffect(() => () => void flushRef.current(), []);

  if (!ready || !form) return null;

  const set = <K extends keyof CallForm>(k: K, v: CallForm[K]) => {
    const next = { ...form, [k]: v };
    setForm(next);
    waiting.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushRef.current(), 700);
  };
  const setRow = (i: number, patch: Partial<CallPosition>) =>
    set(
      "positions",
      form.positions.map((p, j) => (j === i ? { ...p, ...patch } : p)),
    );
  const count = answered(form);
  const line = callFormLine(form);
  const pick = (
    k: "defaults" | "liens" | "decides",
    list: readonly (readonly [string, string])[],
  ) =>
    list.map(([v, label]) => (
      <Choice key={v} on={form[k] === v} onClick={() => set(k, form[k] === v ? null : v)}>
        {label}
      </Choice>
    ));

  return (
    <section className={cn(card, "mt-5 p-5")} data-call-form={open ? "open" : "closed"}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <ClipboardList className="size-4" aria-hidden /> First call form
          </h3>
          <p className="mt-1 text-xs text-smoke">
            {saved
              ? `${count.done} of ${count.of} answered${line ? `: ${line}` : ""}`
              : "Fill it in while you talk. It saves as you go, and their application opens with it."}
          </p>
        </div>
        <button
          type="button"
          className={cn(chip, "min-h-11 px-4")}
          aria-expanded={open}
          onClick={() => {
            if (open) void flush();
            setOpen(!open);
          }}
        >
          {open ? "Close" : saved ? "Open it" : "Start it"}
        </button>
      </div>
      {open && (
        <div className="mt-5 space-y-5">
          {QUESTIONS.map((q) => (
            <Group key={q.key} label={q.title}>
              {q.options.map((o) => (
                <Choice
                  key={o.id}
                  on={form[q.key] === o.id}
                  onClick={() => set(q.key, form[q.key] === o.id ? null : o.id)}
                >
                  {o.label}
                </Choice>
              ))}
            </Group>
          ))}
          <Group label="How many advances are open now?">
            {[0, 1, 2, 3, 4].map((n) => (
              <Choice
                key={n}
                on={
                  form.position_count === n ||
                  (n === 4 && form.position_count !== null && form.position_count > 4)
                }
                onClick={() => {
                  const v = form.position_count === n ? null : n;
                  set("position_count", v);
                }}
              >
                {n === 0 ? "None" : n === 4 ? "4 or more" : n}
              </Choice>
            ))}
          </Group>
          {((form.position_count ?? 0) > 0 || form.positions.length > 0) && (
            <div className="space-y-3">
              {form.positions.map((p, i) => (
                <div
                  key={i}
                  className="grid grid-cols-2 gap-2 rounded-xl bg-sand p-3 sm:grid-cols-[1fr_8rem_8rem_auto]"
                >
                  <div className="col-span-2 sm:col-span-1">
                    <Field label="Funder">
                      <input
                        className={input}
                        maxLength={80}
                        value={p.funder}
                        onChange={(e) => setRow(i, { funder: e.target.value })}
                      />
                    </Field>
                  </div>
                  <Field label="Balance">
                    <input
                      className={input}
                      inputMode="decimal"
                      maxLength={20}
                      value={p.balance}
                      onChange={(e) => setRow(i, { balance: e.target.value })}
                    />
                  </Field>
                  <Field label="Payment">
                    <input
                      className={input}
                      inputMode="decimal"
                      maxLength={20}
                      value={p.payment}
                      onChange={(e) => setRow(i, { payment: e.target.value })}
                    />
                  </Field>
                  <button
                    type="button"
                    className="grid size-11 place-items-center self-end rounded-full text-smoke hover:text-ink"
                    aria-label={`Remove advance ${i + 1}`}
                    onClick={() =>
                      set(
                        "positions",
                        form.positions.filter((_, j) => j !== i),
                      )
                    }
                  >
                    <X className="size-4" />
                  </button>
                </div>
              ))}
              {form.positions.length < 10 && (
                <button
                  type="button"
                  className={cn(chip, "min-h-11 px-4")}
                  onClick={() =>
                    set("positions", [...form.positions, { funder: "", balance: "", payment: "" }])
                  }
                >
                  <Plus className="size-3.5" /> Add an advance
                </button>
              )}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Share of the business they own (%)">
              <input
                className={input}
                inputMode="decimal"
                value={own ?? form.ownership_pct ?? ""}
                onChange={(e) => {
                  setOwn(e.target.value);
                  const n = Number(e.target.value.replace("%", ""));
                  if (!e.target.value.trim()) set("ownership_pct", null);
                  else if (Number.isFinite(n) && n >= 0 && n <= 100) set("ownership_pct", n);
                }}
              />
            </Field>
            <Field label="Business state">
              <select
                className={input}
                value={form.state ?? ""}
                onChange={(e) => set("state", e.target.value || null)}
              >
                <option value="">Not asked</option>
                {US_STATES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
          </div>
          <Group label="Ever defaulted on an advance?">{pick("defaults", YES_NO)}</Group>
          <Group label="Tax liens or judgments?">{pick("liens", YES_NO)}</Group>
          <Group label="Who decides?">{pick("decides", DECIDES)}</Group>
          <Group label="Okay to text them?">
            <Choice
              on={form.text_ok === true}
              onClick={() => set("text_ok", form.text_ok === true ? null : true)}
            >
              Yes, they said so
            </Choice>
            <Choice
              on={form.text_ok === false}
              onClick={() => set("text_ok", form.text_ok === false ? null : false)}
            >
              No
            </Choice>
            {saved?.text_ok_at && saved.text_ok === form.text_ok && (
              <span className="self-center text-xs text-smoke">
                Recorded {stamp(saved.text_ok_at)}
                {saved.text_ok_by_name && ` by ${saved.text_ok_by_name}`}
              </span>
            )}
          </Group>
          <Field label="Best time to call back">
            <input
              className={input}
              maxLength={120}
              placeholder="e.g. Weekdays after 3"
              value={form.best_time ?? ""}
              onChange={(e) => set("best_time", e.target.value)}
            />
          </Field>
          <Field label="What's holding them back">
            <textarea
              className={textarea}
              maxLength={500}
              value={form.objection ?? ""}
              onChange={(e) => set("objection", e.target.value)}
            />
          </Field>
          <p className="text-xs text-smoke">
            Leave Social Security numbers and dates of birth out. They type those when they sign.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <GradeSelect
              name={name}
              grade={grade}
              saving={saving}
              onGrade={onGrade}
              className="min-h-11 px-4 text-sm max-md:text-base"
            />
            <button
              type="button"
              className={cn(btnPrimary, "min-h-11 px-5 py-2")}
              disabled={saving || state === "saving"}
              onClick={async () => {
                const ok = await flush();
                if (ok === false) return;
                if (!counted && !(await onCall())) return;
                setCounted(false);
                setOpen(false);
              }}
              data-call-form-finish
            >
              {counted ? "Done" : "Finish the call"}
            </button>
            <span className="text-xs text-smoke" role="status">
              {state === "saving" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : state === "saved" ? (
                "Saved"
              ) : null}
            </span>
          </div>
        </div>
      )}
      {error && (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 text-xs font-semibold text-smoke">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Choice({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn(on ? chipDark : chip, "min-h-11 px-4")}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
