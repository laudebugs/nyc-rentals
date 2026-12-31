import type { BuildingDetailResponse, BuildingEntityItem } from "../../shared/types";

/** Words that only a company's name holds. "Estate" and "trust" alone may follow a person's name. */
const COMPANY_WORDS =
  /\b(l\.?l\.?c|l\.?p|inc|corp\w*|co|company|ltd|limited|assoc\w*|realty|real estate|estates|propert\w+|management|mgmt|housing|h\.?d\.?f\.?c|equities|holdings?|group|partners\w*|apartments?|development|fund|bank|cluster|enterprises?|condominium|cooperative)\b/i;

/** City records class most people as persons, and leave some names without a class. */
function isFirm({ entityClass, contactSourceType, displayName }: BuildingEntityItem): boolean {
  if (entityClass !== null) return entityClass !== "person";
  return contactSourceType !== "none" || COMPANY_WORDS.test(displayName);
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
      isFirm(entity) ? entity : { ...entity, entityId: "", displayName: "Name not shown", entityClass: "person" },
    ),
    listings: detail.listings.map((listing) => ({ ...listing, listerName: null, listerContact: null })),
  };
}
