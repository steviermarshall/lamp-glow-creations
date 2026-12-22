// deno test --node-modules-dir=none tests/ssn-wording.test.ts
// Stevie's review of 2026-12-16, item 1: the site said things about the Social Security number
// that weren't true. The SSN and date of birth fields are not encrypted yet, the signed
// application asks for both and lets Lamp and funders check credit, and the signed application
// goes to funders. The site must not say otherwise.
import { assert } from "jsr:@std/assert@1";
import site from "../src/marketing/site.html" with { type: "text" };
import link from "../src/components/application/link-application.tsx" with { type: "text" };

Deno.test("no page claims the application is encrypted", () => {
  for (const [name, src] of [
    ["marketing pages", site],
    ["link-application", link],
  ])
    assert(!/encrypted/i.test(src), name);
});

/** The words of one marketing page, tags out and curly quotes straightened. */
const words = (id: string) =>
  (new RegExp(`<main\\b[^>]*data-page="${id}"[^>]*>([\\s\\S]*?)</main>`).exec(site)?.[1] ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/’/g, "'")
    .replace(/\s+/g, " ");

Deno.test("the FAQ says the full application asks for the SSN and allows a credit check", () => {
  const faq = words("faq");
  assert(!faq.includes("we never ask for your Social Security number up front"));
  assert(!faq.includes("they'll tell you what kind of review they run before they run it"));
  assert(faq.includes("it asks for each owner's Social Security number and date of birth"));
  assert(
    faq.includes("signing it lets Lamp and the funders who review your file check your credit"),
  );
});

Deno.test("How it works shows the signed application and who sees the file", () => {
  const how = words("how-it-works");
  assert(how.includes("Each owner's Social Security number and date of birth."));
  assert(how.includes("Your file goes only to the Lamp team and the funders we send it to"));
  assert(!how.includes("Your files are private to you and the Lamp team."));
  assert(!link.includes("Private to you and the Lamp team."));
});
