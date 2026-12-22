import { SITE, telHref } from "@/lib/site";

// The marketing pages are plain HTML the server sends (src/lib/marketing-pages.ts), not React. Their
// routes stay in the app for one reason: a <Link> here to "/", "/faq" and the rest would otherwise
// be a dead end. Following one asks the server for the real page.

/** beforeLoad for a marketing route: the address is already in the bar, so load it for real. */
export async function openMarketingPage({
  preload,
  location,
}: {
  preload: boolean;
  location: { href: string; pathname: string };
}) {
  if (typeof window === "undefined" || preload) return;
  if (window.location.pathname === location.pathname) window.location.reload();
  else window.location.assign(location.href);
  // The page on screen stays put until the new one arrives.
  await new Promise(() => {});
}

/** What the app shows at a marketing address if the server could not send the page itself. */
export function MarketingFallback() {
  return (
    <div className="lamp-light flex min-h-screen items-center justify-center px-5 font-body text-paper">
      <div className="max-w-md text-center">
        <h1 className="font-display text-2xl font-bold">This page didn't load</h1>
        <p className="mt-2 text-mist">
          Please try again in a moment, or reach Lamp at{" "}
          <a className="text-paper underline" href={`mailto:${SITE.email}`}>
            {SITE.email}
          </a>
          {SITE.phone && (
            <>
              {" "}
              or{" "}
              <a className="text-paper underline" href={telHref(SITE.phone)}>
                {SITE.phone}
              </a>
            </>
          )}
          .
        </p>
      </div>
    </div>
  );
}
