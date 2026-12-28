import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { stamp } from "@/lib/staff";
import { btnOutline, btnPrimary, card } from "@/components/site/layout";
import { Field } from "@/components/staff/fields";
import { chip, input } from "@/components/staff/field-styles";
import { factsDb } from "@/lib/file-facts-db";
import {
  declineLabel,
  positionsFrom,
  SOURCE_LABEL,
  SOURCE_TAGS,
  sourceLabel,
  STIP_KINDS,
  STIP_LABEL,
  stipsLine,
  type Positions,
  type Stip,
  type StipKind,
} from "@/lib/file-facts";

type Facts = {
  source_tag: string;
  positions_count: number | null;
  positions_note: string | null;
  positions_by_name: string | null;
  positions_at: string | null;
  decline_code: string | null;
  decline_note: string | null;
  decline_by_name: string | null;
};
const day = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/**
 * Where the file came from, its open positions and, on a declined file, why. Shows nothing until
 * the database has the file facts SQL (20261229130000_file_facts.sql).
 */
export function FileFacts({
  fileId,
  isAdmin,
  canWork,
  declined,
  tick,
}: {
  fileId: string;
  isAdmin: boolean;
  canWork: boolean;
  declined: boolean;
  /** Bumped when the file reloads. */
  tick: unknown;
}) {
  const [facts, setFacts] = useState<Facts | null>(null);
  const [pos, setPos] = useState<Positions | null>(null);
  const [fix, setFix] = useState<{ count: string; note: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const db = factsDb();
    if (!db) return;
    const [f, p] = await Promise.all([
      db
        .from("file_facts")
        .select(
          "source_tag,positions_count,positions_note,positions_by_name,positions_at,decline_code,decline_note,decline_by_name",
        )
        .eq("application_id", fileId)
        .maybeSingle(),
      db.rpc("open_positions", { _application_id: fileId }).maybeSingle(),
    ]);
    setFacts((f.data as Facts | null) ?? null);
    setPos((p.data as Positions | null) ?? null);
  }, [fileId]);
  useEffect(() => {
    void load();
  }, [load, tick]);

  if (!facts) return null;

  const save = async (write: () => PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(true);
    setError("");
    const { error: e } = await write();
    setBusy(false);
    if (e) {
      setError(`That wasn't saved: ${e.message}`);
      return false;
    }
    await load();
    return true;
  };
  const setCount = async (count: number | null, note: string | null) => {
    const db = factsDb();
    if (!db) return;
    const ok = await save(() =>
      db
        .from("file_facts")
        .update({ positions_count: count, positions_note: note })
        .eq("application_id", fileId),
    );
    if (ok) setFix(null);
  };
  const typed = fix ? Number(fix.count) : NaN;
  const ready =
    !!fix &&
    fix.count.trim() !== "" &&
    Number.isInteger(typed) &&
    typed >= 0 &&
    typed <= 30 &&
    !!fix.note.trim();
  const head = "text-xs font-semibold uppercase tracking-wide text-smoke";

  return (
    <section className={cn(card, "p-6")} data-file-facts>
      <h3 className="font-display text-lg font-semibold">File facts</h3>
      <dl className="mt-4 grid gap-5 text-sm sm:grid-cols-2">
        <div>
          <dt className={head}>Source</dt>
          <dd className="mt-1.5" data-source-tag={facts.source_tag}>
            {isAdmin ? (
              <select
                className={input}
                aria-label="Source"
                value={facts.source_tag}
                disabled={busy}
                onChange={(e) => {
                  const db = factsDb();
                  if (db)
                    void save(() =>
                      db.rpc("set_source_tag", { _application_id: fileId, _tag: e.target.value }),
                    );
                }}
              >
                {SOURCE_TAGS.map((t) => (
                  <option key={t} value={t}>
                    {SOURCE_LABEL[t]}
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-semibold">{sourceLabel(facts.source_tag)}</span>
            )}
          </dd>
        </div>
        <div data-positions={pos?.used ?? "unknown"}>
          <dt className={head}>Open positions</dt>
          <dd className="mt-1.5">
            <span className="font-display text-xl font-semibold tabular-nums">
              {pos?.used ?? "Not known"}
            </span>
            {pos && <span className="mt-0.5 block text-xs text-smoke">{positionsFrom(pos)}</span>}
            {facts.positions_count !== null && (
              <span className="mt-0.5 block text-xs text-smoke">
                {facts.positions_note}
                {facts.positions_by_name && ` · ${facts.positions_by_name}`}
                {facts.positions_at && ` · ${stamp(facts.positions_at)}`}
              </span>
            )}
            {canWork && !fix && (
              <span className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={cn(chip, "max-md:min-h-11 max-md:px-4")}
                  onClick={() =>
                    setFix({
                      count: pos?.used === null || pos?.used === undefined ? "" : String(pos.used),
                      note: facts.positions_note ?? "",
                    })
                  }
                >
                  Correct it
                </button>
                {facts.positions_count !== null && (
                  <button
                    type="button"
                    className={cn(chip, "max-md:min-h-11 max-md:px-4")}
                    disabled={busy}
                    onClick={() => void setCount(null, null)}
                  >
                    Use the application&apos;s
                  </button>
                )}
              </span>
            )}
          </dd>
        </div>
      </dl>
      {fix && (
        <div className="mt-4 grid gap-3 rounded-xl bg-sand p-4 sm:grid-cols-[7rem_1fr]">
          <Field label="Positions">
            <input
              className={input}
              inputMode="numeric"
              value={fix.count}
              onChange={(e) => setFix({ ...fix, count: e.target.value })}
            />
          </Field>
          <Field label="How you know">
            <input
              className={input}
              maxLength={300}
              placeholder="e.g. Four debits on the November statement"
              value={fix.note}
              onChange={(e) => setFix({ ...fix, note: e.target.value })}
            />
          </Field>
          <div className="flex gap-2 sm:col-span-2">
            <button
              type="button"
              className={cn(btnPrimary, "px-5 py-2 max-md:min-h-11")}
              disabled={busy || !ready}
              onClick={() => void setCount(typed, fix.note.trim())}
            >
              Save the count
            </button>
            <button type="button" className={cn(chip, "px-4")} onClick={() => setFix(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {declined && (
        <p className="mt-4 rounded-xl bg-sand px-4 py-3 text-sm" data-decline-reason>
          <span className="font-semibold">Declined: {declineLabel(facts.decline_code)}</span>
          {facts.decline_note && `. ${facts.decline_note}`}
          {facts.decline_by_name && <span className="text-smoke"> · {facts.decline_by_name}</span>}
        </p>
      )}
      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
    </section>
  );
}

type Doc = { id: string; original_name: string | null; kind: string };

/**
 * Stips: each paper a funder still needs before it funds, who asked, when, and the document that
 * answers it. A document already on the file answers a stip, so nobody asks for it twice.
 */
export function FileStips({
  fileId,
  canWork,
  docs,
}: {
  fileId: string;
  canWork: boolean;
  docs: Doc[];
}) {
  const [stips, setStips] = useState<Stip[] | null>(null);
  const [funders, setFunders] = useState<{ id: string; name: string }[]>([]);
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<StipKind>("voided_check");
  const [detail, setDetail] = useState("");
  const [funder, setFunder] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const db = factsDb();
    if (!db) return;
    const [s, f] = await Promise.all([
      db
        .from("file_stips")
        .select("id,kind,detail,funder_id,asked_on,received_on,document_id,created_by_name")
        .eq("application_id", fileId)
        .order("asked_on")
        .order("created_at"),
      db.from("funders").select("id,name").order("name"),
    ]);
    setStips(s.error ? null : (s.data as Stip[]));
    setFunders((f.data as { id: string; name: string }[] | null) ?? []);
  }, [fileId]);
  useEffect(() => {
    void load();
  }, [load, docs.length]);

  if (stips === null) return null;

  const run = async (
    key: string,
    write: () => PromiseLike<{ error: { message: string } | null }>,
  ) => {
    setBusy(key);
    setError("");
    const { error: e } = await write();
    setBusy(null);
    if (e) {
      setError(`That wasn't saved: ${e.message}`);
      return false;
    }
    await load();
    return true;
  };
  const db = factsDb();
  if (!db) return null;
  const change = (s: Stip, patch: Partial<Stip>) =>
    void run(s.id, () => db.from("file_stips").update(patch).eq("id", s.id));
  const today = new Date().toLocaleDateString("en-CA");
  const line = stipsLine(stips);

  return (
    <section className={cn(card, "p-6")} data-file-stips>
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-display text-lg font-semibold">Stips</h3>
        {line && <span className="text-sm text-smoke">{line}</span>}
        {canWork && (
          <button
            type="button"
            className={cn(chip, "ml-auto max-md:min-h-11 max-md:px-4")}
            onClick={() => setAdding((a) => !a)}
            aria-expanded={adding}
          >
            Add a stip
          </button>
        )}
      </div>
      {adding && (
        <div className="mt-4 grid gap-3 rounded-xl bg-sand p-4 sm:grid-cols-2">
          <Field label="What they need">
            <select
              className={input}
              value={kind}
              onChange={(e) => setKind(e.target.value as StipKind)}
            >
              {STIP_KINDS.map((k) => (
                <option key={k} value={k}>
                  {STIP_LABEL[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Who asked">
            <select className={input} value={funder} onChange={(e) => setFunder(e.target.value)}>
              <option value="">Any funder</option>
              {funders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={kind === "other" ? "What exactly" : "Detail (optional)"} wide>
            <input
              className={input}
              maxLength={200}
              placeholder={
                kind === "bank_statements" ? "e.g. November and December, every page" : ""
              }
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
            />
          </Field>
          <div className="flex gap-2 sm:col-span-2">
            <button
              type="button"
              className={cn(btnPrimary, "px-5 py-2 max-md:min-h-11")}
              disabled={busy === "add" || (kind === "other" && !detail.trim())}
              onClick={async () => {
                const ok = await run("add", () =>
                  db.from("file_stips").insert({
                    application_id: fileId,
                    kind,
                    detail: detail.trim() || null,
                    funder_id: funder || null,
                    asked_on: today,
                  }),
                );
                if (ok) {
                  setAdding(false);
                  setDetail("");
                }
              }}
            >
              {busy === "add" && <Loader2 className="size-4 animate-spin" />} Add it
            </button>
            <button type="button" className={cn(chip, "px-4")} onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      {stips.length === 0 ? (
        <p className="mt-3 text-sm text-smoke">Nothing a funder is waiting for.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {stips.map((s) => (
            <li
              key={s.id}
              className="grid gap-2 rounded-xl bg-sand px-4 py-3 text-sm"
              data-stip={s.received_on ? "in" : "open"}
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {s.received_on && <Check className="mr-1 inline size-4 text-forest" />}
                    {s.kind === "other" ? s.detail : STIP_LABEL[s.kind]}
                  </p>
                  {s.kind !== "other" && s.detail && <p className="text-smoke">{s.detail}</p>}
                  <p className="text-xs text-smoke">
                    {funders.find((f) => f.id === s.funder_id)?.name ?? "Any funder"} · asked{" "}
                    {day(s.asked_on)}
                    {s.created_by_name && ` by ${s.created_by_name}`}
                    {s.received_on && ` · in ${day(s.received_on)}`}
                  </p>
                </div>
                {canWork && !s.received_on && (
                  <button
                    type="button"
                    className="grid size-9 shrink-0 place-items-center rounded-full text-smoke hover:text-ink max-md:size-11"
                    aria-label={`Remove ${STIP_LABEL[s.kind]}`}
                    disabled={busy === s.id}
                    onClick={() =>
                      void run(s.id, () => db.from("file_stips").delete().eq("id", s.id))
                    }
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
              {canWork && (
                <div className="flex flex-wrap gap-2">
                  <select
                    className={cn(input, "min-w-0 flex-1 sm:max-w-xs")}
                    aria-label={`Document for ${STIP_LABEL[s.kind]}`}
                    value={s.document_id ?? ""}
                    disabled={busy === s.id}
                    onChange={(e) =>
                      change(
                        s,
                        e.target.value
                          ? { document_id: e.target.value, received_on: s.received_on ?? today }
                          : { document_id: null },
                      )
                    }
                  >
                    <option value="">Pick the document that answers it</option>
                    {docs.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.original_name || d.kind.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className={cn(btnOutline, "px-4 py-1.5 text-xs max-md:min-h-11")}
                    disabled={busy === s.id}
                    onClick={() =>
                      change(
                        s,
                        s.received_on
                          ? { received_on: null, document_id: null }
                          : { received_on: today },
                      )
                    }
                  >
                    {s.received_on ? "Not in yet" : "Mark received"}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
