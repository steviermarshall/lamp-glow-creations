// What a file is reported on (migrations 20261229130000_file_facts.sql and
// 20261229140000_first_call_form.sql): where it came from, open positions, stips, the box and why
// it was declined. Words, lists and small pure helpers; no imports, so the tests load it directly.

/** Where a lead or file came from. The database sets it; only an admin changes it. */
export const SOURCE_TAGS = [
  "lead_engine",
  "sent_link",
  "public_link",
  "website_application",
  "website_form",
  "sheet_import",
  "unknown",
] as const;
export type SourceTag = (typeof SOURCE_TAGS)[number];
export const SOURCE_LABEL: Record<SourceTag, string> = {
  lead_engine: "Lead engine",
  sent_link: "Link a rep sent",
  public_link: "Rep's public link",
  website_application: "Website application",
  website_form: "Website form",
  sheet_import: "Stevie's sheet",
  unknown: "Unknown",
};
export const sourceLabel = (v: string | null | undefined) =>
  SOURCE_LABEL[(v ?? "unknown") as SourceTag] ?? "Unknown";

/** Why a file or a funder said no. A starting list for Stevie to edit. */
export const DECLINE_CODES = [
  "positions",
  "revenue",
  "time_in_business",
  "credit",
  "negative_days",
  "industry",
  "state",
  "default_judgment",
  "missing_documents",
  "merchant_backed_out",
  "other",
] as const;
export type DeclineCode = (typeof DECLINE_CODES)[number];
export const DECLINE_LABEL: Record<DeclineCode, string> = {
  positions: "Too many positions",
  revenue: "Revenue too low",
  time_in_business: "Time in business",
  credit: "Credit",
  negative_days: "Negative days or NSFs",
  industry: "Industry not taken",
  state: "State not taken",
  default_judgment: "Default or judgment",
  missing_documents: "Missing documents",
  merchant_backed_out: "Merchant backed out",
  other: "Other",
};
/** Declines from before reasons were kept have none, and nobody guesses one. */
export const declineLabel = (code: string | null | undefined) =>
  code ? (DECLINE_LABEL[code as DeclineCode] ?? code) : "Not recorded";

/** What stops a decline from saving, in words; "" when it's ready. The database checks the same. */
export function declineProblem(code: DeclineCode | "", note: string): string {
  if (!code) return "Pick a reason.";
  return code === "other" && !note.trim() ? "Say what the reason was." : "";
}

/** The papers funders ask for before they fund. */
export const STIP_KINDS = [
  "voided_check",
  "photo_id",
  "bank_statements",
  "ownership_proof",
  "tax_return",
  "lease",
  "payoff_letter",
  "signed_contract",
  "other",
] as const;
export type StipKind = (typeof STIP_KINDS)[number];
export const STIP_LABEL: Record<StipKind, string> = {
  voided_check: "Voided check",
  photo_id: "Photo ID",
  bank_statements: "Bank statements",
  ownership_proof: "Proof of ownership",
  tax_return: "Tax return",
  lease: "Lease or landlord letter",
  payoff_letter: "Payoff or zero balance letter",
  signed_contract: "Signed contract",
  other: "Something else",
};

export type Stip = {
  id: string;
  kind: StipKind;
  detail: string | null;
  funder_id: string | null;
  asked_on: string;
  received_on: string | null;
  document_id: string | null;
  created_by_name: string | null;
};
/** "2 of 3 in"; "All 3 in"; "" with none. */
export function stipsLine(stips: Pick<Stip, "received_on">[]): string {
  const got = stips.filter((s) => s.received_on).length;
  if (!stips.length) return "";
  return got === stips.length ? `All ${got} in` : `${got} of ${stips.length} in`;
}

export type Positions = {
  from_application: number | null;
  from_call: number | null;
  corrected: number | null;
  used: number | null;
};
/** Where the count on the file comes from, under the number. */
export function positionsFrom(p: Positions): string {
  if (p.corrected !== null) {
    const was = p.from_application ?? p.from_call;
    return was !== null && was !== p.corrected
      ? `Corrected by hand. The ${p.from_application !== null ? "application" : "first call"} said ${was}.`
      : "Set by hand.";
  }
  if (p.used === null) return "Not on the application or the first call yet.";
  if (p.from_application !== null && p.used === p.from_application) return "From the application.";
  return "From the first call. The application lists none.";
}

export type Box = {
  submission_id: string;
  in_box: boolean | null;
  misses: string[];
  to_check: string[];
  fits: string[];
  lenders: number;
  made_at: string;
};
/** What the file's box looked like the day it went to this funder. */
export function boxLine(b: Box): string {
  const own =
    b.in_box === null
      ? "Their rules weren't on file"
      : b.in_box
        ? b.to_check.length
          ? `Not ruled out, still to check: ${b.to_check.slice(0, 3).join("; ")}${b.to_check.length > 3 ? `; and ${b.to_check.length - 3} more` : ""}`
          : "In their box"
        : `Outside their box: ${b.misses.join("; ")}`;
  return `${own}. ${b.fits.length} of ${b.lenders} funders didn't rule it out that day.`;
}

/** Rows of a report added up by one key, biggest first. */
export function tally<T>(rows: T[], key: (r: T) => string, n: (r: T) => number) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + n(r));
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
