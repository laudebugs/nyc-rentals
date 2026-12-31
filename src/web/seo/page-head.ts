import type { ComponentProps } from "react";
import { SITE_NAME, SITE_URL } from "../../shared/site";
import type { StructuredData } from "./structured-data";

type MetaTag = ComponentProps<"meta">;

/** The router turns this into a script tag, though its types leave that out. */
const dataTag = (data: StructuredData) =>
  ({ "script:ld+json": { "@context": "https://schema.org", ...data } }) as MetaTag;

interface PageFacts {
  /** Without the name of the site, which is added. */
  title: string;
  /** What a search result shows below the title. */
  description?: string;
  /** The page's one address, without filters, so that every filtered view counts as the same page. */
  path?: string;
  /** Keeps the page out of search results. */
  isHiddenFromSearch?: boolean;
  structuredData?: readonly StructuredData[];
}

/** What search engines, link previews and browser tabs read about a page. */
export function pageHead({ title, description, path, isHiddenFromSearch = false, structuredData = [] }: PageFacts) {
  const fullTitle = `${title} — ${SITE_NAME}`;
  const canonicalUrl = path === undefined ? undefined : `${SITE_URL}${path}`;
  const meta: MetaTag[] = [{ title: fullTitle }, { property: "og:title", content: fullTitle }];
  if (description) {
    meta.push({ name: "description", content: description }, { property: "og:description", content: description });
  }
  if (canonicalUrl) meta.push({ property: "og:url", content: canonicalUrl });
  if (isHiddenFromSearch) meta.push({ name: "robots", content: "noindex" });
  meta.push(...structuredData.map(dataTag));
  return { meta, links: canonicalUrl ? [{ rel: "canonical", href: canonicalUrl }] : [] };
}
