import { formatAddress } from "../../lib/address";
import { SITE_NAME, SITE_URL } from "../../shared/site";
import type { BuildingDetailResponse, ManagerDetailResponse } from "../../shared/types";
import { TERM_GROUPS, termAnchor } from "../terms/terms";

/** One thing described in the words of schema.org, which search engines read. */
export type StructuredData = { "@type": string; [property: string]: unknown };

export const WEBSITE_SCHEMA: StructuredData = {
  "@type": "WebSite",
  name: SITE_NAME,
  url: `${SITE_URL}/`,
  inLanguage: "en-US",
  potentialAction: {
    "@type": "SearchAction",
    target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/?q={search_term_string}` },
    "query-input": "required name=search_term_string",
  },
};

export const TERMS_SCHEMA: StructuredData = {
  "@type": "DefinedTermSet",
  name: "New York renting terms",
  url: `${SITE_URL}/terms`,
  hasDefinedTerm: TERM_GROUPS.flatMap(({ terms }) =>
    Object.values(terms).map((term) => ({
      "@type": "DefinedTerm",
      name: term.label,
      description: term.definition,
      url: `${SITE_URL}/terms#${termAnchor(term)}`,
    })),
  ),
};

/** The way from the home page to a page, which a search result may show instead of the address. */
export function breadcrumbsSchema(steps: readonly { name: string; path: string }[]): StructuredData {
  return {
    "@type": "BreadcrumbList",
    itemListElement: steps.map(({ name, path }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item: `${SITE_URL}${path}`,
    })),
  };
}

export function buildingSchema({ building }: BuildingDetailResponse): StructuredData {
  const { bbl, address, borough, zipcode, latitude, longitude, unitsRes } = building;
  return {
    "@type": "ApartmentComplex",
    name: formatAddress(address),
    url: `${SITE_URL}/buildings/${bbl}`,
    address: {
      "@type": "PostalAddress",
      streetAddress: formatAddress(address),
      addressLocality: borough === "Manhattan" ? "New York" : borough,
      addressRegion: "NY",
      postalCode: zipcode ?? undefined,
      addressCountry: "US",
    },
    geo: latitude === null || longitude === null ? undefined : { "@type": "GeoCoordinates", latitude, longitude },
    numberOfAccommodationUnits: unitsRes,
  };
}

/** The page is about a company that has its own site, so `url` is the company's. */
export function managerSchema({ manager }: ManagerDetailResponse): StructuredData {
  const { entityName, leasingUrl, leasingPhone, leasingEmail, slug } = manager;
  return {
    "@type": "Organization",
    name: entityName,
    url: leasingUrl ?? undefined,
    telephone: leasingPhone ?? undefined,
    email: leasingEmail ?? undefined,
    mainEntityOfPage: `${SITE_URL}/managers/${slug}`,
  };
}
