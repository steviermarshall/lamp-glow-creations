// The public marketing site: ten pages in one hand-built HTML file (src/marketing/site.html), with
// its scripts, styles and pictures in public/site/. The server answers these addresses itself, with
// the asked-for page showing and its own title, description and share tags (src/server.ts). The
// application, sign-in, the account and the staff portal are the React app's, as before.
//
// Moving between these pages happens in place (public/site/site.js); a link to any other address
// is an ordinary page load. No path alias and no framework import, so the tests can load it.
import { METRICOOL_SCRIPT } from "./metricool.ts";
import { orgJsonLd } from "./org-json-ld.ts";
import { SITE } from "./site.ts";

type Page = { id: string; title: string; description: string };

/** Every address the marketing site answers. `id` is the page's data-page in site.html. */
export const MARKETING_PAGES: Record<string, Page> = {
  "/": {
    id: "home",
    title: "Lamp: commercial financing for mid-market businesses",
    description:
      "Lamp arranges commercial financing for mid-market businesses: SBA up to $10 million, term loans, lines of credit, equipment financing, revenue-based financing and business credit cards.",
  },
  "/check": {
    id: "check",
    title: "See what your business could get, Lamp",
    description:
      "Answer eight questions and see which kinds of commercial financing may fit your business. No credit pull and no Social Security number.",
  },
  "/funding-options": {
    id: "funding-options",
    title: "Financing options, Lamp",
    description:
      "SBA financing, term loans, lines of credit, equipment financing, invoice factoring, revenue-based financing and business credit cards: what each is for, what it costs and who it fits.",
  },
  "/how-it-works": {
    id: "how-it-works",
    title: "How it works, Lamp",
    description:
      "One application goes to the funders who fit, the offers come back side by side, and you choose. What Lamp asks for, who sees your file and what happens at each step.",
  },
  "/faq": {
    id: "faq",
    title: "Questions, Lamp",
    description:
      "Plain answers about commercial financing with Lamp: credit checks, paperwork, timing, costs and what happens after you apply.",
  },
  "/about": {
    id: "about",
    title: "About, Lamp",
    description:
      "Lamp is a commercial financing brokerage for mid-market businesses. One application, offers from third-party funders side by side, in plain English.",
  },
  "/partners": {
    id: "partners",
    title: "Partners, Lamp",
    description:
      "For lenders, funders, investors and people who want to work with Lamp: how we work together and how to reach us.",
  },
  "/offer-check": {
    id: "offer",
    title: "Offer Check: what your funding offer really costs, Lamp",
    description:
      "Already have a funding offer? Enter the amount, payback and term to see the real cost in dollars, an estimated yearly rate and what each payment takes, and compare offers side by side.",
  },
  "/privacy": {
    id: "privacy",
    title: "Privacy Policy, Lamp",
    description:
      "What Lamp collects, why, who we share it with, and how to reach us about your data.",
  },
  "/terms": {
    id: "terms",
    title: "Terms of Use, Lamp",
    description: "The terms for using getlamp.app and Lamp's brokerage service.",
  },
};

const clean = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path) || "/";

export const marketingPage = (path: string): Page | undefined =>
  Object.hasOwn(MARKETING_PAGES, clean(path)) ? MARKETING_PAGES[clean(path)] : undefined;

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// A sign-in link that comes back to one of these pages instead of /account (an old link, or an
// invitation) carries its session after the #. Only the app can finish that sign-in.
const SIGN_IN_RETURN = `if (/(^#|&)(access_token|error_description)=/.test(location.hash)) location.replace("/account" + location.hash);`;

function head(path: string, page: Page): string {
  const url = `${SITE.url}${path === "/" ? "" : path}`;
  const og: [string, string][] = [
    ["og:site_name", SITE.name],
    ["og:type", "website"],
    ["og:title", page.title],
    ["og:description", page.description],
    ["og:url", url],
    ["og:image", `${SITE.url}/og.png`],
    ["og:image:width", "1200"],
    ["og:image:height", "630"],
    ["og:image:alt", "Lamp: commercial financing for mid-market businesses"],
  ];
  return [
    `<script>${SIGN_IN_RETURN}</script>`,
    `<title>${esc(page.title)}</title>`,
    `<meta name="description" content="${esc(page.description)}">`,
    `<link rel="canonical" href="${url}">`,
    ...og.map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`),
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:image" content="${SITE.url}/og.png">`,
    `<link rel="icon" href="/favicon.svg" type="image/svg+xml">`,
    `<link rel="icon" href="/favicon.ico" sizes="any">`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`,
    `<script type="application/ld+json">${JSON.stringify(orgJsonLd(SITE)).replace(/</g, "\\u003c")}</script>`,
    `<script>${METRICOOL_SCRIPT}</script>`,
  ].join("\n");
}

const MAIN = /<main\b[^>]*data-page="([^"]+)"[^>]*>[\s\S]*?<\/main>\n?/g;

/**
 * site.html with one page showing. The other pages come along in a <template>, which readers and
 * search engines skip; the line after it puts them where the scripts can set them up.
 */
export function marketingHtml(template: string, path: string): string | null {
  const page = marketingPage(path);
  if (!page) return null;
  const mains = new Map([...template.matchAll(MAIN)].map((m) => [m[1]!, m[0]]));
  const shown = mains.get(page.id);
  if (!shown) return null;
  const hide = (html: string) => html.replace(/^<main\b([^>]*?)( hidden)?>/, "<main$1 hidden>");
  const rest = [...mains].filter(([id]) => id !== page.id).map(([, html]) => hide(html));
  const body =
    shown.replace(/^<main\b([^>]*?) hidden>/, "<main$1>") +
    `<template id="more">${rest.join("")}</template>\n` +
    `<script>{ const t = document.getElementById("more"); t.replaceWith(t.content); }</script>\n`;
  let placed = false;
  // Replacements are functions so a $ in the copy ("$10 million") is never read as a pattern.
  return template
    .replace(MAIN, () => (placed ? "" : ((placed = true), body)))
    .replace("<!--HEAD-->", () => head(clean(path), page))
    .replace('data-at="home"', () => `data-at="${page.id}"`);
}

/** The answer to a request for a marketing page, or null when the address is the app's. */
export async function marketingResponse(
  request: Request,
  loadTemplate: () => Promise<string>,
): Promise<Response | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const { pathname } = new URL(request.url);
  if (!marketingPage(pathname)) return null;
  const html = marketingHtml(await loadTemplate(), pathname);
  if (!html) return null;
  return new Response(request.method === "HEAD" ? null : html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=0, must-revalidate",
    },
  });
}
