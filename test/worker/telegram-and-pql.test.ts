import { describe, expect, it } from "vitest";
import { stableId } from "../../src/worker/ingest/pipeline-helpers";
import { runPipelineById } from "../../src/worker/ingest/runner";
import { useMigratedDb } from "./sqlite-d1";
import { matchTelegramAndHpdListFixture, TELEGRAM_FIXTURE_URLS } from "./telegram-fixtures";

const NOW_MS = Date.parse("2026-12-31T07:00:00Z");

function createStrictFetch(overrides: Record<string, () => Response> = {}): typeof fetch {
  return async function strictFetch(this: unknown, input) {
    if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    return overrides[url]?.() ?? matchTelegramAndHpdListFixture(url) ?? new Response("Not mocked", { status: 404 });
  };
}

describe("Telegram channel and HPD list pipelines", () => {
  const database = useMigratedDb();

  const listing = (key: string) =>
    database.db
      .prepare(
        `SELECT address_raw, borough, zip, rent, beds, baths, lister_name, lister_contact, lister_role, apply_url,
                date_listed, available_date, fees_as_stated, availability_tier
         FROM listings WHERE listing_key = ?`,
      )
      .get(key) as Record<string, unknown> | undefined;

  const pathway = (id: string) =>
    database.db
      .prepare(
        `SELECT pathway_kind, project_name, address_raw, borough, open_now, waiting_list, rent_min, rent_max,
                bed_sizes, lottery_url, nychdc_rerental, apply_email, apply_phone, is_mitchell_lama, is_housing_connect_pql
         FROM affordable_pathways WHERE pathway_id = ?`,
      )
      .get(id) as Record<string, unknown> | undefined;

  it("reads single-unit, multi-unit and on-hold re-rental alerts into listings and affordable pathways", async () => {
    const run = await runPipelineById(database.d1, "telegram-rerentalalert", {
      trigger: "manual",
      fetchImpl: createStrictFetch(),
      nowMs: NOW_MS,
    });
    expect(run?.status).toBe("succeeded");
    expect(run?.recordsUpserted).toBe(3);

    expect(listing("telegram-rerentalalert:516")).toMatchObject({
      address_raw: "95-08 147th Place, Queens",
      borough: "Queens",
      rent: 3282,
      beds: 2,
      apply_url: "https://airtable.com/appX/form",
      date_listed: "2026-12-21",
      lister_role: "lister",
      availability_tier: "claimed",
    });
    // A post at 02:30 UTC on 22 December was made on 21 December in New York.
    expect(listing("telegram-rerentalalert:517")).toMatchObject({ date_listed: "2026-12-21", rent: null, beds: null });
    expect(listing("telegram-rerentalalert:519")).toBeUndefined();
    expect(listing("telegram-rerentalalert:520")).toBeUndefined();
    expect(run?.recordsFetched).toBe(5);

    expect(pathway(stableId("tgr", "telegram-rerentalalert:517"))).toMatchObject({
      pathway_kind: "telegram-rerental",
      project_name: "The Hana",
      address_raw: "45-1 215th Place, Brooklyn",
      open_now: 1,
      waiting_list: 0,
      rent_min: 1100,
      rent_max: 1266,
      bed_sizes: "|0|2|",
      nychdc_rerental: 0,
    });
    expect(pathway(stableId("tgr", "telegram-rerentalalert:518"))).toMatchObject({
      project_name: "J&J Tower",
      borough: "Bronx",
      open_now: 0,
      waiting_list: 1,
      bed_sizes: "|1|",
      lottery_url: "https://t.me/rerentalalert/518",
    });
  });

  it("closes re-rental alerts that left the channel's recent pages only after a complete read", async () => {
    database.db.exec(`
      INSERT INTO affordable_pathways (pathway_id, pathway_kind, project_name, open_now, waiting_list, retrieved_on)
      VALUES ('tgr_old', 'telegram-rerental', 'Old alert', 1, 0, '2026-11-01');
    `);
    const partial = createStrictFetch({
      "https://t.me/s/rerentalalert?before=516": () => new Response("Bad gateway", { status: 502 }),
    });
    await runPipelineById(database.d1, "telegram-rerentalalert", {
      trigger: "cron",
      fetchImpl: partial,
      nowMs: NOW_MS,
    });
    expect(pathway("tgr_old")).toMatchObject({ open_now: 1 });

    await runPipelineById(database.d1, "telegram-rerentalalert", {
      trigger: "manual",
      fetchImpl: createStrictFetch(),
      nowMs: NOW_MS,
    });
    expect(pathway("tgr_old")).toMatchObject({ open_now: 0, waiting_list: 0 });
  });

  it("reads @BrokerIrina's cross-street posts as Brooklyn broker listings", async () => {
    const run = await runPipelineById(database.d1, "telegram-brokeririna", {
      trigger: "manual",
      fetchImpl: createStrictFetch(),
      nowMs: NOW_MS,
    });
    expect(run?.status).toBe("succeeded");
    expect(listing("telegram-brokeririna:15318")).toMatchObject({
      address_raw: "Emmons Ave, Brooklyn",
      borough: "Brooklyn",
      rent: 2500,
      beds: 3,
      baths: 1.5,
      lister_role: "broker",
    });
    expect(listing("telegram-brokeririna:15319")).toMatchObject({
      address_raw: "Ocean Pkwy and Neptune Ave, Brooklyn",
      beds: null,
      rent: 1000,
      fees_as_stated: "Bills are included",
    });
    expect(listing("telegram-brokeririna:15320")).toMatchObject({
      address_raw: "McDonald Ave and Ave Y, Brooklyn",
      fees_as_stated: "Lower level",
    });
  });

  it("reads @aptforrentNY's bilingual posts with the broker's phone and the borough from the ZIP", async () => {
    const run = await runPipelineById(database.d1, "telegram-aptforrentny", {
      trigger: "manual",
      fetchImpl: createStrictFetch(),
      nowMs: NOW_MS,
    });
    expect(run?.status).toBe("succeeded");
    expect(listing("telegram-aptforrentny:24602")).toMatchObject({
      address_raw: "McDonald Ave & Avenue P, Midwood, Brooklyn",
      borough: "Brooklyn",
      zip: "11204",
      rent: 1850,
      beds: 2,
      baths: 1,
      lister_name: "Tim",
      lister_contact: "+1 (646) 509-80-90",
      lister_role: "broker",
      available_date: "2026-12-25",
      fees_as_stated: "$1850 + bills (electricity, gas-heat)",
    });
  });

  it("refreshes HPD's firm lists with the importer's keys and keeps only role mailboxes", async () => {
    const run = await runPipelineById(database.d1, "hpd-official-lists", {
      trigger: "manual",
      fetchImpl: createStrictFetch(),
      nowMs: NOW_MS,
    });
    expect(run?.status).toBe("succeeded");
    expect(run?.recordsUpserted).toBe(3);
    expect(pathway(stableId("mlm", "andrews building corp."))).toMatchObject({
      pathway_kind: "mitchell-lama-manager",
      apply_email: "info@andrewsbuilding.com",
      apply_phone: "212-555-0100",
      is_mitchell_lama: 1,
      is_housing_connect_pql: 0,
    });
    // A person's own mailbox is never stored.
    expect(pathway(stableId("pql", "5 star affordable inc"))).toMatchObject({
      pathway_kind: "housing-connect-pql",
      address_raw: "481 Wythe Ave Unit 101, Brooklyn NY 11249",
      apply_email: null,
      apply_phone: "347-486-0293",
    });
    // Only the role mailbox of a mixed list is kept, and an inline "Website:" stays out of the address.
    expect(pathway(stableId("pql", "ibis housing & co"))).toMatchObject({
      apply_email: "leasing@ibis.example",
      address_raw: "9 Elm St, Bronx, NY 10451",
    });
  });

  it("tries the www1 mirror when nyc.gov fails, and writes nothing on a dry run", async () => {
    const mirror = TELEGRAM_FIXTURE_URLS.pql.replace("://www.", "://www1.");
    const fetchImpl = createStrictFetch({
      [TELEGRAM_FIXTURE_URLS.pql]: () => new Response("Bad gateway", { status: 502 }),
      [mirror]: () => matchTelegramAndHpdListFixture(TELEGRAM_FIXTURE_URLS.pql) ?? new Response(null, { status: 404 }),
    });
    const run = await runPipelineById(database.d1, "hpd-official-lists", {
      trigger: "manual",
      dryRun: true,
      fetchImpl,
      nowMs: NOW_MS,
    });
    expect(run?.status).toBe("dry_run");
    expect(run?.recordsUpserted).toBe(3);
    const count = database.db.prepare("SELECT COUNT(*) AS n FROM affordable_pathways").get() as { n: number };
    expect(count.n).toBe(0);
  });
});
