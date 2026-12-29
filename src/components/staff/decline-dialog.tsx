import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { btnPrimary } from "@/components/site/layout";
import { chip, chipDark, textarea } from "@/components/staff/field-styles";
import { DECLINE_CODES, DECLINE_LABEL, declineProblem, type DeclineCode } from "@/lib/file-facts";

/**
 * Asked before a file or a funder's answer is marked declined. Nothing is saved until a reason is
 * picked, and the database refuses a decline without one too.
 */
export function DeclineDialog({
  what,
  onSave,
  onCancel,
}: {
  /** "Sunrise Bakery" or "Velocity on Sunrise Bakery". */
  what: string;
  /** Resolves to "" when saved, else what went wrong. */
  onSave: (code: DeclineCode, note: string) => Promise<string>;
  onCancel: () => void;
}) {
  const [code, setCode] = useState<DeclineCode | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const problem = declineProblem(code, note);

  async function save() {
    if (!code || problem) return setError(problem);
    setBusy(true);
    setError("");
    const err = await onSave(code, note.trim());
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onCancel()}>
      <DialogContent
        // opens in a portal outside the staff page's themed wrapper, so it carries the theme itself
        className="ll-night ll-calm ll-member max-h-[90dvh] overflow-y-auto border-line bg-night text-paper"
        data-decline-dialog
      >
        <DialogHeader className="text-left">
          <DialogTitle className="font-display">Why was it declined?</DialogTitle>
          <DialogDescription className="text-smoke">
            {what}. Pick the main reason. Only the team sees it.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Reason">
          {DECLINE_CODES.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={code === c}
              className={cn(code === c ? chipDark : chip, "min-h-11 px-4")}
              onClick={() => setCode(c)}
              data-decline-code={c}
            >
              {DECLINE_LABEL[c]}
            </button>
          ))}
        </div>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold text-smoke">
            {code === "other" ? "What was it?" : "Note (optional)"}
          </span>
          <textarea
            className={textarea}
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={cn(btnPrimary, "min-h-11 px-5 py-2")}
            disabled={busy || !!problem}
            onClick={() => void save()}
          >
            {busy ? "Saving…" : "Mark declined"}
          </button>
          <button
            type="button"
            className="min-h-11 px-2 text-sm font-semibold text-smoke hover:text-ink"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
