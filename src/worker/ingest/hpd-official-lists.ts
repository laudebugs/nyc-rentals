import { decodeHtmlEntities } from "./html-text";
import {
  fetchHtml,
  type PipelineHandler,
  runStatementChunks,
  type StandaloneFetch,
  stableId,
} from "./pipeline-helpers";

const HPD_LISTS = [
  {
    list: "mitchell-lama-managers",
    url: "https://www.nyc.gov/site/hpd/services-and-information/qualified-mitchell-lama-property-managers.page",
  },
  {
    list: "marketing-agent-pql",
    url: "https://www.nyc.gov/site/hpd/services-and-information/marketing-agent-pql.page",
  },
] as const;

/** A mailbox whose name holds one of these words belongs to a role, not to a person, so it may be shown. */
const ROLE_WORDS = [
  "info",
  "contact",
  "admin",
  "leasing",
  "intake",
  "marketing",
  "affordable",
  "housing",
  "management",
  "compliance",
  "team",
  "consultant",
  "office",
  "hello",
  "inquiries",
  "enquiries",
  "property",
];

interface HpdListFirm {
  firmName: string;
  list: (typeof HPD_LISTS)[number]["list"];
  /** Null when the list gives none, or when every address it gives is a person's own mailbox. */
  roleEmail: string | null;
  phone: string | null;
  address: string | null;
  sourceUrl: string;
}

function cleanText(html: string): string {
  const withoutTags = html.replace(/<\/?(sup|sub)\b[^>]*>/gi, "").replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(withoutTags)
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isRoleEmail(email: string): boolean {
  return email.split(/; | \/ /).some((part) => {
    const mailbox = part.split("@")[0]?.toLowerCase() ?? "";
    return ROLE_WORDS.some((word) => mailbox.includes(word));
  });
}

/** Pairs each `faq-questions` block (the firm's name) with the `faq-answers` block that its `data-answer` names. */
function readFaqBlocks(html: string): Array<{ firmName: string; answerHtml: string }> {
  const answers = new Map<string, string>();
  // Example: <div class="faq-answers" id="answer-12"> ... </div>, which holds <p> tags but no nested div.
  for (const match of html.matchAll(
    /<div\b[^>]*class="[^"]*faq-answers[^"]*"[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/div>/gi,
  )) {
    if (match[1]) answers.set(match[1], match[2] ?? "");
  }
  const blocks: Array<{ firmName: string; answerHtml: string }> = [];
  const questionRe = /<div\b[^>]*class="[^"]*faq-questions[^"]*"[^>]*data-answer="([^"]+)"[^>]*>([\s\S]*?)<\/div>/gi;
  for (const match of html.matchAll(questionRe)) {
    const firmName = cleanText(match[2]?.match(/<p>([\s\S]*?)<\/p>/)?.[1] ?? match[2] ?? "");
    if (firmName && match[1]) blocks.push({ firmName, answerHtml: answers.get(match[1]) ?? "" });
  }
  return blocks;
}

/** Reads "<strong>Email:</strong> x" segments, split by line breaks, from the answer's labelled paragraph. */
function readLabelledFields(answerHtml: string): Map<string, string[]> {
  const paragraphs = [...answerHtml.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((match) => match[1] ?? "");
  const labelled = paragraphs.find((paragraph) =>
    /<strong>\s*(Email|Phone|Address)\s*:?\s*<\/strong>/i.test(paragraph),
  );
  const fields = new Map<string, string[]>();
  for (const segment of (labelled ?? answerHtml).split(/<br\s*\/?>/i)) {
    const label = segment.match(/<strong>\s*([A-Za-z]+)\s*:?\s*<\/strong>/i);
    if (!label?.[1] || label.index === undefined) continue;
    const value = cleanText(segment.slice(label.index + label[0].length)).replace(/^[:\s]+/, "");
    const key = label[1].toLowerCase();
    if (value) fields.set(key, [...(fields.get(key) ?? []), value]);
  }
  return fields;
}

/** Reads one of the two official HPD lists. A page without any firm fails, because the page has changed. */
function parseHpdListPage(html: string, list: HpdListFirm["list"], sourceUrl: string): HpdListFirm[] {
  const blocks = readFaqBlocks(html);
  if (blocks.length === 0) throw new Error(`No firms found on ${sourceUrl}`);
  return blocks.map(({ firmName, answerHtml }) => {
    const fields = readLabelledFields(answerHtml);
    const email = fields.get("email")?.join("; ").toLowerCase() ?? null;
    return {
      firmName,
      list,
      roleEmail: email && isRoleEmail(email) ? email : null,
      phone: fields.get("phone")?.join("; ") ?? null,
      address: fields.get("address")?.[0] ?? null,
      sourceUrl,
    };
  });
}

/** nyc.gov drops connections now and then, so a failed read is tried once more on its www1 mirror. */
async function fetchHpdPage(fetchImpl: StandaloneFetch, url: string): Promise<string> {
  try {
    return await fetchHtml(fetchImpl, url);
  } catch (firstError) {
    const mirrorUrl = url.replace("://www.nyc.gov/", "://www1.nyc.gov/");
    try {
      return await fetchHtml(fetchImpl, mirrorUrl);
    } catch (mirrorError) {
      const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));
      throw new Error(`Could not read ${url} (${reason(firstError)}) or its mirror (${reason(mirrorError)})`, {
        cause: mirrorError,
      });
    }
  }
}

/** Keys and columns follow `transformAffordableManager` in the importer, so a run updates the rows it loaded. */
function buildFirmUpsert(db: D1Database, firm: HpdListFirm, retrievedOn: string): D1PreparedStatement {
  const isMitchellLama = firm.list === "mitchell-lama-managers";
  return db
    .prepare(
      `INSERT INTO affordable_pathways (
         pathway_id, bbl, pathway_kind, project_name, address_raw, is_mitchell_lama, is_housing_connect_pql,
         apply_email, apply_phone, source_url, retrieved_on
       ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(pathway_id) DO UPDATE SET
         project_name = excluded.project_name,
         address_raw = excluded.address_raw,
         apply_email = excluded.apply_email,
         apply_phone = excluded.apply_phone,
         source_url = excluded.source_url,
         retrieved_on = excluded.retrieved_on`,
    )
    .bind(
      stableId(isMitchellLama ? "mlm" : "pql", firm.firmName.toLowerCase()),
      isMitchellLama ? "mitchell-lama-manager" : "housing-connect-pql",
      firm.firmName,
      firm.address,
      isMitchellLama ? 1 : 0,
      isMitchellLama ? 0 : 1,
      firm.roleEmail,
      firm.phone,
      firm.sourceUrl,
      retrievedOn,
    );
}

/** Refreshes the firms on HPD's Mitchell-Lama manager list and Housing Connect marketing agent list. */
export const runHpdOfficialLists: PipelineHandler = async (ctx) => {
  const firms: HpdListFirm[] = [];
  for (const { list, url } of HPD_LISTS) {
    firms.push(...parseHpdListPage(await fetchHpdPage(ctx.fetchImpl, url), list, url));
  }
  const retrievedOn = ctx.nowIso.slice(0, 10);
  if (!ctx.dryRun) {
    await runStatementChunks(
      ctx.db,
      firms.map((firm) => buildFirmUpsert(ctx.db, firm, retrievedOn)),
    );
  }
  const mitchellLamaCount = firms.filter((firm) => firm.list === "mitchell-lama-managers").length;
  return {
    recordsFetched: firms.length,
    recordsUpserted: firms.length,
    recordsSkipped: 0,
    nextCursor: { syncedOn: retrievedOn },
    summary: `HPD lists ${mitchellLamaCount} Mitchell-Lama managers and ${firms.length - mitchellLamaCount} marketing agents.`,
    sourceTable: "affordable_pathways",
    sourceTitle: "HPD Mitchell-Lama Managers and Marketing Agent PQL",
    sourceUrl: HPD_LISTS[1].url,
  };
};
