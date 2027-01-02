import { formatCapitals } from "../../lib/address";
import type { BuildingDetailResponse, BuildingEntityItem, BuildingListingItem } from "../../shared/types";

const FEWEST_PHONE_DIGITS = 10;

/** Someone to write to about a home, and the ways to do it. */
export interface Recipient {
  name: string;
  /** The manager's page in this app, for a firm whose policies we know. */
  page: string | null;
  phone: string | null;
  email: string | null;
  site: string | null;
  sourceUrl: string | null;
  /** The contact comes from a business directory, not from the firm itself. */
  isFromDirectory: boolean;
}

/** A company's name as people type it, whatever the capitals and dots. */
const comparable = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

export const canBeReached = ({ phone, email, site }: Recipient): boolean => Boolean(phone || email || site);

/** The firm that city records name as the manager. A mortgage servicer looks after the loan, not the homes. */
export function findAgent({ entities }: BuildingDetailResponse): BuildingEntityItem | null {
  const agents = entities.filter(({ role, isMortgageServicer }) => role === "agent" && !isMortgageServicer);
  return agents.find(({ businessPhone, businessEmail }) => businessPhone || businessEmail) ?? agents[0] ?? null;
}

/** The manager's leasing contact. Without a known policy: the registered agent's, the building's leasing page, or both. */
export function findManager(detail: BuildingDetailResponse): Recipient | null {
  const { applicationPolicy, leasingPortals } = detail;
  const [portal] = leasingPortals;
  if (applicationPolicy) {
    return {
      name: applicationPolicy.entityName,
      page: `/managers/${applicationPolicy.slug}`,
      phone: applicationPolicy.leasingPhone,
      email: applicationPolicy.leasingEmail,
      // The building's own leasing page says more than the firm's.
      site: portal?.portalUrl ?? applicationPolicy.leasingUrl,
      sourceUrl: applicationPolicy.sourceUrl,
      isFromDirectory: false,
    };
  }
  const agent = findAgent(detail);
  if (!agent && !portal) return null;
  // A contact without a source may be wrong or private, so it is not shown.
  const sourced = agent?.contactSourceUrl ? agent : null;
  return {
    name: formatCapitals(agent?.displayName ?? portal?.firmName ?? "Leasing office"),
    page: null,
    phone: sourced?.businessPhone ?? null,
    email: sourced?.businessEmail ?? null,
    site: portal?.portalUrl ?? sourced?.applyUrl ?? sourced?.website ?? null,
    sourceUrl: sourced?.contactSourceUrl ?? null,
    isFromDirectory: sourced?.contactSourceType === "directory",
  };
}

/** Whether anybody can be asked about homes that are not listed. */
export function canAskManager(detail: BuildingDetailResponse): boolean {
  const manager = findManager(detail);
  return manager !== null && canBeReached(manager) && !detail.building.isMortgageServicer;
}

/** The manager may list under the name people know, which city records spell differently. */
export function isListedByManager(
  detail: BuildingDetailResponse,
  { listerName, listerMatchesAgent }: BuildingListingItem,
) {
  if (listerMatchesAgent) return true;
  const names = [findManager(detail)?.name, ...detail.leasingPortals.map(({ firmName }) => firmName)];
  return listerName !== null && names.some((name) => name && comparable(name) === comparable(listerName));
}

/** Listings give one contact, which may be a phone number, an email address or a stray word. */
function readListerContact(contact: string | null): Pick<Recipient, "phone" | "email"> {
  const words = contact?.trim() ?? "";
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(words)) return { phone: null, email: words };
  const isPhone = words.replace(/\D/g, "").length >= FEWEST_PHONE_DIGITS;
  return { phone: isPhone ? words : null, email: null };
}

/**
 * Who answers for a home. A home that another company lists is theirs to show, so the question goes to them and never
 * to the manager.
 */
export function findRecipient(detail: BuildingDetailResponse, home: BuildingListingItem | null): Recipient | null {
  const manager = findManager(detail);
  if (!home) return manager;
  const listingPage = home.applyUrl ?? home.listingUrl;
  if (manager && isListedByManager(detail, home)) return { ...manager, site: listingPage };
  return {
    name: home.listerName ?? "Whoever lists this home",
    page: null,
    ...readListerContact(home.listerContact),
    site: listingPage,
    sourceUrl: home.listingUrl,
    isFromDirectory: false,
  };
}
