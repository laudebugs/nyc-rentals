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
  /\b(LLC|INC|CORP|LTD|LP|LLP|MGMT|MANAGEMENT|REALTY|REAL\s+ESTATE|PROPERTIES|PROPERTY|ASSOCIATES|GROUP|PARTNERS|HOUSING|TRUST|SERVICES|HOLDINGS|DEVELOPMENT|DEVELOPERS|ESTATES|ENTERPRISES|ORGANIZATION|AGENCY|FOUNDATION|AUTHORITY|BOARD|CONDO|CONDOMINIUM|COOP|COOPERATIVE|APARTMENTS|APTS|TOWER|TOWERS|PLAZA|GARDENS|MANOR|HOUSE|HOMES|VILLAGE|HEIGHTS|TERRACE|COURT|BUILDING|BUILDINGS|EQUITIES|CAPITAL|VENTURES|INVESTMENTS|RESIDENTIAL|ADVISORS|SOLUTIONS|ASSET|SERVICING|MORTGAGE|BANK|FANNIE\s+MAE|SAFEGUARD|PEMCO|ASSERO)\b/i;

const PLACEHOLDER_NAMES = new Set(["", "NONE", "N A", "NA", "UNKNOWN", "SELF", "OWNER"]);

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
  if (via === "platforms-match") return "platforms-match";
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

/**
 * Builds entity rows, building_entities links, and assigns owner_tier / agent_tier
 * on every building row while omitting individual owners' home mailing addresses.
 */
export function buildEntitiesAndLinks(buildingRows, universeContactsByBbl, agentRecords = [], platformRecords = []) {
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
    const sourceType = classifyContactSource(plat.sourceUrl || plat.website, "platforms-match");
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
      contactSourceUrl: plat.sourceUrl || plat.website,
      contactSourceType: "platforms-match",
      retrievedOn: plat.retrievedOn ?? "2026-12-31",
    });
  }

  const entities = new Map();
  const links = [];

  const upsertEntity = (kind, rawName, unitsRes, businessAddr, businessZip, contactType) => {
    const norm = normalizeEntityName(rawName);
    if (!norm || PLACEHOLDER_NAMES.has(norm)) return null;
    const entityId = `${kind}:${norm}`;
    const isIndividualOwner = contactType === "IndividualOwner" || contactType === "JointOwner";

    let ent = entities.get(entityId);
    if (!ent) {
      const enriched = kind === "agent" ? agentLookup.get(norm) : null;
      const isServicer = enriched?.isMortgageServicer ?? 0;
      const display = isServicer ? enriched?.displayName || rawName : enriched?.displayName || String(rawName).trim();
      ent = {
        entity_id: entityId,
        entity_kind: kind,
        display_name: display,
        entity_class: enriched?.entityClass ?? (isIndividualOwner ? "person" : null),
        is_mortgage_servicer: isServicer,
        buildings_count: 0,
        units_count: 0,
        portfolio_tier: "unknown",
        business_phone: enriched?.businessPhone ?? null,
        business_email: enriched?.businessEmail ?? null,
        website: enriched?.website ?? null,
        contact_page_url: enriched?.contactPageUrl ?? null,
        apply_url: enriched?.applyUrl ?? null,
        // Never store individual owners' home mailing addresses in D1.
        business_address: isIndividualOwner ? null : (businessAddr ?? null),
        business_zip: isIndividualOwner ? null : (businessZip ?? null),
        contact_source_url: enriched?.contactSourceUrl ?? null,
        contact_source_type: enriched?.contactSourceType ?? "none",
        retrieved_on: enriched?.retrievedOn ?? "2026-12-31",
      };
      entities.set(entityId, ent);
    }
    ent.buildings_count += 1;
    ent.units_count += unitsRes;
    return ent;
  };

  const bblOwnerIds = new Map();
  const bblAgentIds = new Map();

  for (const bldg of buildingRows) {
    const contacts = universeContactsByBbl.get(bldg.bbl) ?? [];
    const seenRoles = new Set();

    if (bldg.owner_name_raw) {
      const hasIndividual = contacts.some((c) => c.type === "IndividualOwner" || c.type === "JointOwner");
      const ownerEnt = upsertEntity(
        "owner",
        bldg.owner_name_raw,
        bldg.units_res,
        null,
        null,
        hasIndividual ? "IndividualOwner" : "CorporateOwner",
      );
      if (ownerEnt) {
        links.push({ bbl: bldg.bbl, entity_id: ownerEnt.entity_id, role: "owner" });
        bblOwnerIds.set(bldg.bbl, ownerEnt.entity_id);
        seenRoles.add(`owner:${ownerEnt.entity_id}`);
      }
    }

    for (const c of contacts) {
      if (c.type === "Agent") {
        const name = c.businessName || c.name;
        const agEnt = upsertEntity("agent", name, bldg.units_res, c.address ?? null, c.zip ?? null, "Agent");
        if (agEnt && !seenRoles.has(`agent:${agEnt.entity_id}`)) {
          links.push({ bbl: bldg.bbl, entity_id: agEnt.entity_id, role: "agent" });
          bblAgentIds.set(bldg.bbl, agEnt.entity_id);
          seenRoles.add(`agent:${agEnt.entity_id}`);
        }
      } else if (c.type === "HeadOfficer") {
        const name = c.businessName || c.name;
        const hoEnt = upsertEntity("head_officer", name, bldg.units_res, null, null, "HeadOfficer");
        if (hoEnt && !seenRoles.has(`head_officer:${hoEnt.entity_id}`)) {
          links.push({ bbl: bldg.bbl, entity_id: hoEnt.entity_id, role: "head_officer" });
          seenRoles.add(`head_officer:${hoEnt.entity_id}`);
        }
      }
    }
  }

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

  return { entities: [...entities.values()], links };
}
