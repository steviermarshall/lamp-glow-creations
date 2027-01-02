// deno test --node-modules-dir=none tests/rest-of-the-lender-list.test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import sql from "../supabase/migrations/20270101120000_rest_of_the_lender_list.sql" with { type: "text" };

const inserts = sql.split(/\ninsert into public\.funders/).slice(1);
const block = (name: string) => {
  const b = inserts.find((s) => s.includes(`'${name}', 'direct'`));
  assert(b, name);
  return b;
};

Deno.test("adds thirteen lenders, data only", () => {
  assertEquals(inserts.length, 13);
  assert(!/\b(alter|drop|delete|update|truncate|create)\b/i.test(sql.replace(/--.*$/gm, "")));
});

Deno.test("every lender starts with auto-send off and is never added twice", () => {
  for (const b of inserts) {
    assert(/'direct', (true|false), false,/.test(b));
    assert(/where not exists \(select 1 from public\.funders where name ilike '%[^']+%'/.test(b));
  }
});

Deno.test("only a lender with a signed agreement, guidelines and an address is active", () => {
  const active = inserts.filter((b) => /'direct', true, false,/.test(b));
  assertEquals(active.length, 2);
  const wg = block("WG Financing");
  const mm = block("Merchant Marketplace");
  assert(active.includes(wg) && active.includes(mm));
  assert(mm.includes("'deals@merchantmarketplace.com'"));
  assert(wg.includes("5000, 500000,"));
  assert(wg.includes("25000, 6, null,"));
  assert(wg.includes("array['CA']"));
  assert(wg.includes("'subs@wgfinancinginc.com', array['subs@mcagrid.net']"));
});

Deno.test("an unconfirmed submission address is not set", () => {
  const biz = block("Biz Capital Miami");
  assert(biz.includes("'645-241-1251 (WhatsApp)', null,"));
  assert(!/'underwriting@loan23\.com',/.test(biz));
});

Deno.test("lenders already on the Funders page are not in this file", () => {
  for (const n of ["Velocity", "Mint Funding", "Cityview", "River Advance", "501 Advance"])
    assert(!inserts.some((b) => b.includes(`'${n}`)), n);
});
