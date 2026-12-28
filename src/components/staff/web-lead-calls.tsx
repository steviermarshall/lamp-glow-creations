import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { CallLine, GradeSelect, LogCall } from "@/components/staff/log-call";
import type { Called, CallResult, Grade } from "@/lib/lead-calls";

/**
 * Calls and grade for people who came in through the website or a rep's link (public.leads).
 * Read apart from the lead itself, so those screens still open on a database that can't count
 * calls yet: `calls` stays null and nothing is drawn.
 */
export type WebCalls = Called & { grade?: string | null };

export function useWebLeadCalls(ids: string[]) {
  const [calls, setCalls] = useState<Record<string, WebCalls> | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const key = ids.join(",");

  useEffect(() => {
    const sb = getSupabase();
    if (!sb || !key) return;
    let live = true;
    void sb
      .from("leads")
      .select("id,call_count,last_called_at,calls_at_least,grade")
      .in("id", key.split(","))
      .then(({ data, error: err }) => {
        if (!live) return;
        setCalls(err ? null : Object.fromEntries((data ?? []).map((r) => [r.id, r])));
      });
    return () => {
      live = false;
    };
  }, [key]);

  const put = (id: string, patch: WebCalls) =>
    setCalls((c) => (c ? { ...c, [id]: { ...c[id], ...patch } } : c));

  /** One press, one call. The database counts it. */
  const log = useCallback(async (id: string, result: CallResult): Promise<boolean> => {
    const sb = getSupabase();
    if (!sb) return false;
    setError("");
    setSaving(id);
    const { data, error: err } = await sb.rpc("log_call", { _result: result, _lead: id });
    setSaving(null);
    if (err) {
      setError(`Couldn't log that call: ${err.message}`);
      return false;
    }
    put(id, { call_count: data, last_called_at: new Date().toISOString() });
    return true;
  }, []);

  const setGrade = useCallback(async (id: string, grade: Grade | null) => {
    const sb = getSupabase();
    if (!sb) return;
    setError("");
    setSaving(id);
    // asks for the row back: a lead this rep can't change saves nothing and says nothing
    const { data, error: err } = await sb.from("leads").update({ grade }).eq("id", id).select("id");
    setSaving(null);
    if (err || !data?.length)
      return setError(`Couldn't save that grade${err ? `: ${err.message}` : "."}`);
    put(id, { grade });
  }, []);

  return { calls, saving, error, log, setGrade };
}

/** The controls for one website lead: log a call, how many so far, the grade. */
export function WebLeadCalls({
  id,
  name,
  from,
  compact,
  className,
  onTalked,
}: {
  id: string;
  name: string | null;
  from: ReturnType<typeof useWebLeadCalls>;
  compact?: boolean;
  className?: string;
  /** Talked was pressed: the lead's page opens the first call form. */
  onTalked?: () => void;
}) {
  const row = from.calls?.[id];
  if (!row) return null;
  const saving = from.saving === id;
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)} data-web-lead-calls>
      <LogCall
        name={name}
        saving={saving}
        onLog={async (r) => {
          if ((await from.log(id, r)) && r === "talked") onTalked?.();
        }}
        {...(compact ? { compact } : {})}
      />
      <GradeSelect
        name={name}
        grade={row.grade}
        saving={saving}
        onGrade={(g) => void from.setGrade(id, g)}
      />
      <CallLine row={row} />
    </div>
  );
}
