import type { BuildingDetailResponse, BuildingEntityItem, BuildingListingItem } from "../../shared/types";
import { isListedByManager } from "../building/contact";

/** Words that only a company's name holds. "Estate" alone may follow a person's name. */
const COMPANY_WORDS =
  /\b(l\.?l\.?c|l\.?p|inc|corp\w*|co(?!-)|company|ltd|limited|assoc\w*|realty|real estate|estates|propert\w+|management|mgmt|housing|h\.?d\.?f\.?c|equities|holdings?|group|partners\w*|apartments?|development|fund|cluster|enterprises?|condominium|cooperative|communities)\b/i;
/**
 * Signs that a name also holds a person's, such as "JANE DOE AS CO-TRUSTEE" or "DOE REALTY CORP C/O JANE DOE". They are
 * looked for without spaces, because city records break long names in the middle of a word: "PROPERTY T RUST".
 */
const PERSON_SIGNS = /trust|ttee|u\/w|c\/o|estateof|executor|administrator|heirsof/i;

const isCompanyName = (name: string) => COMPANY_WORDS.test(name) && !PERSON_SIGNS.test(name.replace(/\s/g, ""));

/**
 * City records class most people as persons, and leave some names without a class. The API asks less of a name
 * (`isKnownFirm`), because it decides about contacts alone.
 */
function isFirm({ entityClass, contactSourceType, displayName }: BuildingEntityItem): boolean {
  if (entityClass !== null) return entityClass !== "person";
  return contactSourceType !== "none" || isCompanyName(displayName);
}

function withoutPrivateLister(detail: BuildingDetailResponse, listing: BuildingListingItem): BuildingListingItem {
  const { listerName } = listing;
  // The name decides whether the manager lists the home, so that is worked out before the name goes.
  const listerMatchesAgent = isListedByManager(detail, listing);
  if (listerName !== null && isCompanyName(listerName)) return { ...listing, listerMatchesAgent };
  return {
    ...listing,
    listerMatchesAgent,
    listerName: listerName === null ? null : "The listing agent",
    listerContact: null,
  };
}

/**
 * Leaves out names that may belong to a private person. Search engines keep a copy of a building's page, so a name
 * there would turn up in searches for that person.
 */
export function withoutPrivateNames(detail: BuildingDetailResponse): BuildingDetailResponse {
  return {
    ...detail,
    building: { ...detail.building, ownerNameRaw: null },
    entities: detail.entities.map((entity) =>
      // The id holds the name too.
      isFirm(entity) ? entity : { ...entity, entityId: "", displayName: "Name not shown", entityClass: "person" },
    ),
    listings: detail.listings.map((listing) => withoutPrivateLister(detail, listing)),
  };
}
