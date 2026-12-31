import { normalizeEntityName } from "./sql-helpers.mjs";

const FORUM_HOST_PATTERNS = [
  /(?:^|\.)reddit\.com$/i,
  /(?:^|\.)brooklynian\.com$/i,
  /(?:^|\.)city-data\.com$/i,
  /(?:^|\.)quora\.com$/i,
];

const FORUM_PATH_PATTERNS = [/streeteasy\.com\/talk\b/i, /brownstoner\.com\/forum\b/i, /\/forums?\//i];

const DIRECTORY_HOST_PATTERNS = [
  /(?:^|\.)google\.com$/i,
  /(?:^|\.)maps\.google\.com$/i,
  /(?:^|\.)yelp\.com$/i,
  /(?:^|\.)yellowpages\.com$/i,
  /(?:^|\.)bbb\.org$/i,
  /(?:^|\.)manta\.com$/i,
  /(?:^|\.)nybits\.com$/i,
  /(?:^|\.)opencorporates\.com$/i,
  /(?:^|\.)bizapedia\.com$/i,
  /(?:^|\.)dnb\.com$/i,
];

const DIRECTORY_FOUND_VIA = new Set(["google-places", "places", "directory", "yellowpages", "bbb"]);

const FIRM_KEYWORDS_RE =
  /\b(LLC|INC|CORP|LTD|LP|LLP|MGMT|MANAGEMENT|REALTY|REAL\s+ESTATE|PROPERTIES|PROPERTY|ASSOCIATES|GROUP|PARTNERS|HOUSING|TRUST|SERVICES|HOLDINGS|DEVELOPMENT|DEVELOPERS|ESTATES|ENTERPRISES|ORGANIZATION|AGENCY|FOUNDATION|AUTHORITY|BOARD|CONDO|CONDOMINIUM|COOP|COOPERATIVE|APARTMENTS|APTS|TOWER|TOWERS|PLAZA|GARDENS|MANOR|HOUSE|HOMES|VILLAGE|HEIGHTS|TERRACE|COURT|BUILDING|BUILDINGS|EQUITIES|CAPITAL|VENTURES|INVESTMENTS|RESIDENTIAL|ADVISORS|SOLUTIONS|ASSET|SERVICING|MORTGAGE|FINANCE|NETWORK|BANK|FANNIE\s+MAE|SAFEGUARD|PEMCO|ASSERO)\b/i;

/** Words that stand for "no name known". Counted as a name, one of them looks like the city's largest landlord. */
const PLACEHOLDER_NAMES = new Set([
  "",
  "NONE",
  "N A",
  "NA",
  "UNKNOWN",
  "SELF",
  "OWNER",
  "UNAVAILABLE OWNER",
  "NAME NOT ON FILE",
]);

export function classifyOwnerTier(buildingCount) {
  if (!buildingCount || buildingCount <= 0) return "unknown";
  if (buildingCount === 1) return "single-building";
  if (buildingCount <= 5) return "small";
  if (buildingCount <= 20) return "mid-size";
  return "large";
}

export function classifyAgentTier(buildingCount) {
  if (!buildingCount || buildingCount <= 0) return "self-managed";
  if (buildingCount <= 5) return "small";
  if (buildingCount <= 25) return "mid-size";
  if (buildingCount <= 100) return "large";
  return "institutional";
}

export function isPersonEntity(record) {
  if (record?.entityClass === "person") return true;
  if (record?.entityClass === "property-manager" || record?.entityClass === "mortgage-default-servicing") {
    return false;
  }
  const name = String(record?.displayName || record?.entityName || "").trim();
  if (!name || FIRM_KEYWORDS_RE.test(name)) return false;
  const tokens = name
    .replace(/[^A-Za-z\s'-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return tokens.length >= 2 && tokens.length <= 4;
}

export function classifyContactSource(sourceUrl, foundVia = "") {
  if (!sourceUrl || typeof sourceUrl !== "string") return "invalid";
  let parsed;
  try {
    parsed = new URL(sourceUrl.trim());
  } catch {
    return "invalid";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "invalid";

  const host = parsed.hostname.toLowerCase();
  if (FORUM_HOST_PATTERNS.some((re) => re.test(host)) || FORUM_PATH_PATTERNS.some((re) => re.test(sourceUrl))) {
    return "forum";
  }
  const via = String(foundVia || "").toLowerCase();
  if (DIRECTORY_FOUND_VIA.has(via) || DIRECTORY_HOST_PATTERNS.some((re) => re.test(host))) {
    return "directory";
  }
  if (via === "platforms-match" || via === "platform-match") return "platforms-match";
  return "own-website";
}

/**
 * Resolves safe business contacts for a managing-agent record:
 * - Person-named entities (including those with missing entityClass) never store contacts.
 * - Contacts without a valid sourceUrl or sourced from a forum are dropped.
 * - Directory-sourced contacts are kept with contact_source_type = "directory".
 * - Mortgage-default servicers omit any person's name and set is_mortgage_servicer = 1.
 */
export function sanitizeAgentRecord(record) {
  const isServicer = record?.entityClass === "mortgage-default-servicing";
  const isPerson = !isServicer && isPersonEntity(record);
  const sourceType = classifyContactSource(record?.sourceUrl, record?.foundVia);
  const allowContacts =
    !isPerson && (sourceType === "own-website" || sourceType === "platforms-match" || sourceType === "directory");

  const rawName = String(record?.displayName || record?.entityName || "").trim();
  const displayName = isServicer && isPersonEntity({ entityName: rawName }) ? "Mortgage Default Servicer" : rawName;

  return {
    normalizedKey: normalizeEntityName(record?.entityName || displayName),
    displayName,
    entityClass: record?.entityClass ?? (isPerson ? "person" : null),
    isMortgageServicer: isServicer ? 1 : 0,
    businessPhone: allowContacts ? (record?.businessPhone ?? null) : null,
    businessEmail: allowContacts ? (record?.businessEmail ?? null) : null,
    website: allowContacts ? (record?.website ?? null) : null,
    contactPageUrl: allowContacts ? (record?.contactPageUrl ?? null) : null,
    applyUrl: allowContacts ? (record?.applyOrLeasingUrl ?? record?.applyUrl ?? null) : null,
    contactSourceUrl: allowContacts ? record.sourceUrl : null,
    contactSourceType: allowContacts ? sourceType : "none",
    retrievedOn: record?.retrievedOn ?? "2026-12-31",
  };
}

function buildAgentLookup(agentRecords, platformRecords) {
  const agentLookup = new Map();
  for (const raw of agentRecords) {
    const clean = sanitizeAgentRecord(raw);
    if (clean.normalizedKey && !PLACEHOLDER_NAMES.has(clean.normalizedKey)) {
      agentLookup.set(clean.normalizedKey, clean);
    }
  }

  for (const plat of platformRecords) {
    const isManager = plat?.type === "developer-direct-leasing" || plat?.whoCanPost === "property-manager";
    if (!isManager) continue;
    const key = normalizeEntityName(plat.name);
    if (!key || agentLookup.has(key)) continue;
    const sourceUrl = plat.contactSourceUrl || plat.sourceUrl || plat.website;
    const sourceType = classifyContactSource(sourceUrl, "platforms-match");
    if (sourceType !== "platforms-match" && sourceType !== "own-website") continue;
    agentLookup.set(key, {
      normalizedKey: key,
      displayName: plat.name,
      entityClass: "property-manager",
      isMortgageServicer: 0,
      businessPhone: plat.contactPhone ?? null,
      businessEmail: plat.contactEmail ?? null,
      website: plat.website ?? null,
      contactPageUrl: plat.contactPageUrl ?? null,
      applyUrl: plat.applyUrl ?? null,
      contactSourceUrl: sourceUrl,
      contactSourceType: "platforms-match",
      retrievedOn: plat.retrievedOn ?? "2026-12-31",
    });
  }
  return agentLookup;
}

function upsertEntity(entities, agentLookup, params) {
  const { kind, rawName, unitsRes, businessAddr, businessZip, omitAddress } = params;
  const norm = normalizeEntityName(rawName);
  if (!norm || PLACEHOLDER_NAMES.has(norm)) return null;
  const entityId = `${kind}:${norm}`;

  let ent = entities.get(entityId);
  if (!ent) {
    const enriched = kind === "agent" ? agentLookup.get(norm) : null;
    const display = enriched?.displayName || String(rawName).trim();
    const isPerson = omitAddress || enriched?.entityClass === "person" || isPersonEntity({ entityName: display });
    ent = {
      entity_id: entityId,
      entity_kind: kind,
      display_name: display,
      entity_class: enriched?.entityClass ?? (isPerson ? "person" : null),
      is_mortgage_servicer: enriched?.isMortgageServicer ?? 0,
      buildings_count: 0,
      units_count: 0,
      portfolio_tier: "unknown",
      business_phone: enriched?.businessPhone ?? null,
      business_email: enriched?.businessEmail ?? null,
      website: enriched?.website ?? null,
      contact_page_url: enriched?.contactPageUrl ?? null,
      apply_url: enriched?.applyUrl ?? null,
      // Omit home mailing addresses for individual owners and person-named agents.
      business_address: isPerson ? null : (businessAddr ?? null),
      business_zip: isPerson ? null : (businessZip ?? null),
      contact_source_url: enriched?.contactSourceUrl ?? null,
      contact_source_type: enriched?.contactSourceType ?? "none",
      retrieved_on: enriched?.retrievedOn ?? "2026-12-31",
    };
    entities.set(entityId, ent);
  }
  ent.buildings_count += 1;
  ent.units_count += unitsRes;
  return ent;
}

function assignPortfolioTiers(buildingRows, entities, bblOwnerIds, bblAgentIds) {
  for (const ent of entities.values()) {
    ent.portfolio_tier =
      ent.entity_kind === "agent" ? classifyAgentTier(ent.buildings_count) : classifyOwnerTier(ent.buildings_count);
  }
  for (const bldg of buildingRows) {
    const ownerEnt = entities.get(bblOwnerIds.get(bldg.bbl));
    const agentEnt = entities.get(bblAgentIds.get(bldg.bbl));
    if (ownerEnt) bldg.owner_tier = ownerEnt.portfolio_tier;
    if (agentEnt) {
      bldg.agent_tier = agentEnt.portfolio_tier;
      if ((agentEnt.business_phone || agentEnt.business_email) && !agentEnt.is_mortgage_servicer) {
        bldg.has_direct_contact = 1;
      }
    }
  }
}

/**
 * Builds entity rows and building_entities links, and mutates `buildingRows` in place
 * to assign `owner_tier`, `agent_tier`, and `has_direct_contact`.
 */
export function buildEntitiesAndAssignTiers(
  buildingRows,
  universeContactsByBbl,
  agentRecords = [],
  platformRecords = [],
) {
  const agentLookup = buildAgentLookup(agentRecords, platformRecords);
  const entities = new Map();
  const links = [];
  const bblOwnerIds = new Map();
  const bblAgentIds = new Map();

  for (const bldg of buildingRows) {
    const contacts = universeContactsByBbl.get(bldg.bbl) ?? [];
    const seenRoles = new Set();
    const individualOwners = contacts.filter((c) => c.type === "IndividualOwner" || c.type === "JointOwner");
    const individualNames = new Set(individualOwners.map((c) => normalizeEntityName(c.name)).filter(Boolean));
    const individualAddrs = new Set(
      individualOwners
        .map((c) =>
          String(c.address || "")
            .trim()
            .toUpperCase(),
        )
        .filter(Boolean),
    );

    if (bldg.owner_name_raw) {
      const ownerNorm = normalizeEntityName(bldg.owner_name_raw);
      if (ownerNorm && !PLACEHOLDER_NAMES.has(ownerNorm)) {
        const roleKey = `owner:owner:${ownerNorm}`;
        seenRoles.add(roleKey);
        const ownerEnt = upsertEntity(entities, agentLookup, {
          kind: "owner",
          rawName: bldg.owner_name_raw,
          unitsRes: bldg.units_res,
          businessAddr: null,
          businessZip: null,
          omitAddress: individualOwners.length > 0,
        });
        if (ownerEnt) {
          links.push({ bbl: bldg.bbl, entity_id: ownerEnt.entity_id, role: "owner" });
          bblOwnerIds.set(bldg.bbl, ownerEnt.entity_id);
        }
      }
    }

    for (const c of contacts) {
      if (c.type !== "Agent" && c.type !== "HeadOfficer") continue;
      const role = c.type === "Agent" ? "agent" : "head_officer";
      const rawName = c.businessName || c.name;
      const norm = normalizeEntityName(rawName);
      if (!norm || PLACEHOLDER_NAMES.has(norm)) continue;
      const roleKey = `${role}:${role}:${norm}`;
      if (seenRoles.has(roleKey)) continue;
      seenRoles.add(roleKey);

      const addrUpper = String(c.address || "")
        .trim()
        .toUpperCase();
      const matchesIndividualOwner = individualNames.has(norm) || (addrUpper !== "" && individualAddrs.has(addrUpper));
      const ent = upsertEntity(entities, agentLookup, {
        kind: role,
        rawName,
        unitsRes: bldg.units_res,
        businessAddr: role === "agent" ? (c.address ?? null) : null,
        businessZip: role === "agent" ? (c.zip ?? null) : null,
        omitAddress: role !== "agent" || matchesIndividualOwner || isPersonEntity({ entityName: rawName }),
      });
      if (ent) {
        links.push({ bbl: bldg.bbl, entity_id: ent.entity_id, role });
        if (role === "agent" && !bblAgentIds.has(bldg.bbl)) bblAgentIds.set(bldg.bbl, ent.entity_id);
      }
    }
  }

  assignPortfolioTiers(buildingRows, entities, bblOwnerIds, bblAgentIds);
  return { entities: [...entities.values()], links };
}
