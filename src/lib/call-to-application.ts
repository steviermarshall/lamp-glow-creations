import {
  emptyBalance,
  MAX_BALANCES,
  prefill,
  withQuickAnswers,
  type Details,
} from "@/lib/application-details";
import { callAnswers, type CallForm } from "@/lib/call-form";

/** The application, started with what the first call already covered. */
export function detailsFromCall(
  f: CallForm,
  who: {
    business_name: string | null;
    first_name: string | null;
    last_name: string | null;
    phone: string | null;
    email: string | null;
  },
): Details {
  const d = withQuickAnswers(prefill({ ...who, purpose: f.purpose }), {
    ...(f.industry ? { industry: f.industry } : {}),
    ...(f.credit ? { credit: f.credit } : {}),
  });
  const said = callAnswers(f);
  const owner = d.owners[0]!;
  return {
    ...d,
    business: {
      ...d.business,
      state: said.state ?? d.business.state,
      liens: said.liens ?? d.business.liens,
    },
    owners: [
      {
        ...owner,
        last: who.last_name ?? owner.last,
        ownership: said.ownership ?? owner.ownership,
      },
      ...d.owners.slice(1),
    ],
    balances: said.balances.slice(0, MAX_BALANCES).map((b) => ({ ...emptyBalance(), ...b })),
    request: { ...d.request, funded: said.funded },
  };
}
