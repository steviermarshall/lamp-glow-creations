import { createFileRoute } from "@tanstack/react-router";
import { MarketingFallback, openMarketingPage } from "@/components/site/marketing-route";

// The page itself is in src/marketing/site.html, sent by the server (src/lib/marketing-pages.ts).
export const Route = createFileRoute("/how-it-works")({
  beforeLoad: openMarketingPage,
  component: MarketingFallback,
});
