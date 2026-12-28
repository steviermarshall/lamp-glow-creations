import { cn } from "@/lib/utils";
import {
  CALL_RESULTS,
  CALL_RESULT_LABEL,
  GRADES,
  GRADE_MEANING,
  callLine,
  type Called,
  type CallResult,
  type Grade,
} from "@/lib/lead-calls";

/** How many times this lead was called and when last, in words. */
export function CallLine({ row, className }: { row: Called; className?: string }) {
  return (
    <span className={cn("text-xs tabular-nums text-smoke", className)} data-call-line>
      {callLine(row)}
    </span>
  );
}

/** Log a call: one press per try, every press counts one. Nothing here dials. */
export function LogCall({
  name,
  saving,
  onLog,
  compact,
}: {
  name: string | null;
  saving: boolean;
  onLog: (result: CallResult) => void;
  /** one small menu for the table; four buttons everywhere else */
  compact?: boolean;
}) {
  if (compact)
    return (
      <select
        className="rounded-full bg-white px-3 py-1.5 text-xs ring-1 ring-line"
        value=""
        disabled={saving}
        onChange={(e) => e.target.value && onLog(e.target.value as CallResult)}
        aria-label={`Log a call to ${name ?? "lead"}`}
        data-log-call
      >
        <option value="">Log a call</option>
        {CALL_RESULTS.map((r) => (
          <option key={r} value={r}>
            {CALL_RESULT_LABEL[r]}
          </option>
        ))}
      </select>
    );
  return (
    <div role="group" aria-label={`Log a call to ${name ?? "lead"}`} data-log-call>
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-smoke">Log a call</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {CALL_RESULTS.map((r) => (
          <button
            key={r}
            type="button"
            className="min-h-11 rounded-full px-3 text-sm font-semibold text-ink ring-1 ring-line hover:bg-sand disabled:opacity-50"
            disabled={saving}
            onClick={() => onLog(r)}
          >
            {CALL_RESULT_LABEL[r]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The rep's own grade, apart from the engine's tier. */
export function GradeSelect({
  name,
  grade,
  saving,
  onGrade,
  className,
}: {
  name: string | null;
  grade: string | null | undefined;
  saving: boolean;
  onGrade: (g: Grade | null) => void;
  className?: string;
}) {
  return (
    <select
      className={cn("rounded-full bg-white px-3 py-1.5 text-xs ring-1 ring-line", className)}
      value={grade ?? ""}
      disabled={saving}
      onChange={(e) => onGrade((e.target.value || null) as Grade | null)}
      aria-label={`Grade for ${name ?? "lead"}`}
      data-grade
    >
      <option value="">Not graded</option>
      {GRADES.map((g) => (
        <option key={g} value={g}>
          Grade {g}
          {GRADE_MEANING[g] && `: ${GRADE_MEANING[g]}`}
        </option>
      ))}
    </select>
  );
}
