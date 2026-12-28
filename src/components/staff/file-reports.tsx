import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { usd } from "@/lib/money";
import { card } from "@/components/site/layout";
import { input } from "@/components/staff/field-styles";
import { factsDb } from "@/lib/file-facts-db";
import { declineLabel, sourceLabel, tally } from "@/lib/file-facts";

type Decline = { scope: "lender" | "file"; lender: string | null; code: string | null; n: number };
type Source = {
  source_tag: string;
  files: number;
  funded: number;
  funded_amount: number;
  declined: number;
};
const iso = (d: Date) => d.toLocaleDateString("en-CA");

/** Admins: why files were declined, by reason and by funder, and how each source turns out. */
export function FileReports() {
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 89 * 86_400_000)));
  const [to, setTo] = useState(() => iso(new Date()));
  const [declines, setDeclines] = useState<Decline[]>([]);
  const [sources, setSources] = useState<Source[] | null>(null);

  useEffect(() => {
    const db = factsDb();
    if (!db || !from || !to) return;
    let live = true;
    void Promise.all([
      db.rpc("decline_report", { _from: from, _to: to }),
      db.rpc("source_report", { _from: from, _to: to }),
    ]).then(([d, s]) => {
      if (!live) return;
      if (d.error || s.error) return setSources(null); // the SQL hasn't run yet
      setDeclines((d.data as Decline[]).map((r) => ({ ...r, n: Number(r.n) })));
      setSources(
        (s.data as Source[])
          .map((r) => ({
            ...r,
            files: Number(r.files),
            funded: Number(r.funded),
            funded_amount: Number(r.funded_amount),
            declined: Number(r.declined),
          }))
          .sort((a, b) => b.files - a.files),
      );
    });
    return () => {
      live = false;
    };
  }, [from, to]);

  if (!sources) return null;
  const byFunder = declines.filter((d) => d.scope === "lender");
  const funders = tally(
    byFunder,
    (d) => d.lender ?? "",
    (d) => d.n,
  );
  const th = "py-2 pr-4 font-semibold";
  const td = "py-2 pr-4 tabular-nums";

  return (
    <section className={cn(card, "mt-6 p-6")} data-file-reports>
      <div className="flex flex-wrap items-end gap-3">
        <h2 className="mr-auto font-display text-lg font-semibold">Declines and sources</h2>
        <label className="text-xs text-smoke">
          From
          <input
            type="date"
            className={cn(input, "mt-1")}
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="text-xs text-smoke">
          To
          <input
            type="date"
            className={cn(input, "mt-1")}
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      <div className="mt-5 grid gap-8 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold">Files declined, by reason</h3>
          <Counts
            rows={tally(
              declines.filter((d) => d.scope === "file"),
              (d) => declineLabel(d.code),
              (d) => d.n,
            )}
            empty="No files declined in these dates."
          />
        </div>
        <div>
          <h3 className="text-sm font-semibold">Funder declines</h3>
          {funders.length === 0 ? (
            <p className="mt-2 text-sm text-smoke">No funder declines in these dates.</p>
          ) : (
            <ul className="mt-2 space-y-3 text-sm">
              {funders.map(([name, n]) => (
                <li key={name}>
                  <p className="flex justify-between gap-3 font-medium">
                    {name} <span className="tabular-nums">{n}</span>
                  </p>
                  <p className="text-xs text-smoke">
                    {tally(
                      byFunder.filter((d) => d.lender === name),
                      (d) => declineLabel(d.code),
                      (d) => d.n,
                    )
                      .map(([why, k]) => `${why} ${k}`)
                      .join(" · ")}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <h3 className="mt-8 text-sm font-semibold">By source</h3>
      <p className="mt-1 text-xs text-smoke">Files that came in between these dates.</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[26rem] text-left text-sm">
          <thead className="text-xs text-smoke">
            <tr>
              <th className={th}>Source</th>
              <th className={th}>Files</th>
              <th className={th}>Funded</th>
              <th className={th}>Amount funded</th>
              <th className={th}>Declined</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {sources.map((s) => (
              <tr key={s.source_tag}>
                <td className="py-2 pr-4 font-medium">{sourceLabel(s.source_tag)}</td>
                <td className={td}>{s.files}</td>
                <td className={td}>{s.funded}</td>
                <td className={td}>{usd(s.funded_amount)}</td>
                <td className={td}>{s.declined}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {sources.length === 0 && <p className="mt-2 text-sm text-smoke">No files yet.</p>}
      </div>
    </section>
  );
}

function Counts({ rows, empty }: { rows: [string, number][]; empty: string }) {
  if (!rows.length) return <p className="mt-2 text-sm text-smoke">{empty}</p>;
  const most = rows[0]![1];
  return (
    <ul className="mt-2 space-y-2 text-sm">
      {rows.map(([label, n]) => (
        <li key={label}>
          <span className="flex justify-between gap-3">
            {label} <span className="tabular-nums">{n}</span>
          </span>
          <span className="mt-1 block h-1.5 rounded-full bg-sand">
            <span
              className="block h-full rounded-full bg-forest"
              style={{ width: `${(n / most) * 100}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
