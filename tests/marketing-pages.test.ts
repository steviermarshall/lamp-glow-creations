// deno test --node-modules-dir=none tests/marketing-pages.test.ts
//
// The marketing site is one HTML file the server answers with at ten addresses. These check that
// each address sends its own page, that nothing but those addresses is taken from the app, and that
// every link and file in it leads somewhere.
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  MARKETING_PAGES,
  marketingHtml,
  marketingPage,
  marketingResponse,
} from "../src/lib/marketing-pages.ts";
import { MARKETING_PATHS } from "../src/lib/metricool.ts";
import { createServer } from "../src/server.ts";
import site from "../src/marketing/site.html" with { type: "text" };
import routeTree from "../src/routeTree.gen.ts" with { type: "text" };
import sitemap from "../public/sitemap.xml" with { type: "text" };
import siteJs from "../public/site/site.js" with { type: "text" };

const load = () => Promise.resolve(site);
const app = createServer(() => Promise.resolve({ fetch: () => new Response("the app") }), load);
const get = (path: string, init?: RequestInit) =>
  app.fetch(new Request(`https://getlamp.app${path}`, init), {}, {});

/** The document without the <template> that carries the other pages. */
const visible = (html: string) => html.replace(/<template id="more">[\s\S]*?<\/template>/, "");

Deno.test("each address shows its own page, with its own title and address", async () => {
  for (const [path, page] of Object.entries(MARKETING_PAGES)) {
    const res = await get(path);
    assertEquals(res.status, 200, path);
    assert(res.headers.get("content-type")?.startsWith("text/html"), path);
    assertEquals(res.headers.get("x-frame-options"), "SAMEORIGIN", path);
    const html = await res.text();
    const mains = [...visible(html).matchAll(/<main\b[^>]*>/g)].map((m) => m[0]);
    assertEquals(mains.length, 1, path);
    assert(mains[0]!.includes(`data-page="${page.id}"`) && !mains[0]!.includes(" hidden"), path);
    assert(html.includes(`<title>${page.title}</title>`), path);
    assert(
      html.includes(`<link rel="canonical" href="https://getlamp.app${path === "/" ? "" : path}">`),
    );
    assert(html.includes(`data-at="${page.id}"`), path);
    assert(!/noindex/i.test(html), path);
    // the title the page sets as you move around is the one the server sent
    assert(site.includes(`data-page="${page.id}" data-title="${page.title}"`), path);
    assert(siteJs.includes(`"${page.id}": "${path}"`), path);
  }
});

Deno.test("a trailing slash and a query still reach the page", async () => {
  assert((await (await get("/faq/")).text()).includes("<title>Questions, Lamp</title>"));
  const offer = await get("/offer-check?amount=50000&factor=1.35&term=9&unit=months&freq=daily");
  assert((await offer.text()).includes("<title>Offer Check"));
});

Deno.test("everything else is still the app's", async () => {
  for (const p of [
    "/application",
    "/application/asad",
    "/apply",
    "/login",
    "/account",
    "/staff",
    "/upload/x",
    "/api/track",
    "/constructor",
    "/toString",
  ]) {
    assertEquals(marketingPage(p), undefined, p);
    assertEquals(await (await get(p)).text(), "the app", p);
  }
  assertEquals(await (await get("/", { method: "POST" })).text(), "the app");
});

Deno.test("HEAD answers with the headers and no body", async () => {
  const res = await get("/about", { method: "HEAD" });
  assertEquals(res.status, 200);
  assertEquals(await res.text(), "");
});

Deno.test("if the marketing page can't be read, the app answers", async () => {
  const broken = createServer(
    () => Promise.resolve({ fetch: () => new Response("the app") }),
    () => Promise.reject(new Error("no file")),
  );
  const log = console.error;
  console.error = () => {};
  try {
    const res = await broken.fetch(new Request("https://getlamp.app/"), {}, {});
    assertEquals(await res.text(), "the app");
  } finally {
    console.error = log;
  }
  assertEquals(await marketingResponse(new Request("https://getlamp.app/staff"), load), null);
  assertEquals(marketingHtml("<p>no pages</p>", "/"), null);
});

Deno.test("every link leads to a marketing page, a place on one, or a page of the app", () => {
  const places = new Map<string, string>();
  for (const m of site.matchAll(/<main\b[^>]*data-page="([^"]+)"[^>]*>([\s\S]*?)<\/main>/g))
    for (const id of m[2]!.matchAll(/\bid="([^"]+)"/g)) places.set(id[1]!, m[1]!);
  const appRoutes = new Set(
    [...routeTree.matchAll(/fullPath: '([^']+)'/g)].map((m) => m[1]!.replace(/(.)\/$/, "$1")),
  );
  const bad: string[] = [];
  for (const [, href] of site.matchAll(/<a\b[^>]*href="(\/[^"]*)"/g)) {
    const [path, hash] = href!.split("#") as [string, string?];
    const page = marketingPage(path);
    if (!page && !appRoutes.has(path)) bad.push(href!);
    if (hash && places.get(hash) !== page?.id) bad.push(href!);
  }
  assertEquals(bad, []);
  assertEquals(site.match(/href="#/g), null, "links name the page as well as the place");
});

Deno.test("nothing from the preview or the mockups is left", () => {
  assert(!/mock-?up|private preview|claude|data-page="(?:sign-in|application|file)"/i.test(site));
});

Deno.test("a sign-in that comes back to the home page is handed to the app", async () => {
  const html = await (await get("/")).text();
  const script = /<script>(if \(\/\(\^#[\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  const run = (hash: string) => {
    let to = "";
    new Function("location", script)({ hash, replace: (u: string) => (to = u) });
    return to;
  };
  assertEquals(run("#access_token=x&type=magiclink"), "/account#access_token=x&type=magiclink");
  assertEquals(
    run("#error=access_denied&error_description=expired"),
    "/account#error=access_denied&error_description=expired",
  );
  assertEquals(run("#costs"), "");
  assertEquals(run(""), "");
});

Deno.test(
  "the sitemap lists every marketing page, and the outside tracker's list did not grow",
  () => {
    for (const path of Object.keys(MARKETING_PAGES))
      assert(sitemap.includes(`<loc>https://getlamp.app${path}</loc>`), path);
    assertEquals(
      [...MARKETING_PATHS],
      ["/", "/about", "/faq", "/how-it-works", "/privacy", "/terms"],
    );
  },
);
