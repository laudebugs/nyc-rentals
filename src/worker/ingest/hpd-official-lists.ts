import { htmlToSingleLineText } from "./html-text";
import {
  dateInNewYork,
  fetchHtml,
  type PipelineHandler,
  runStatementChunks,
  type StandaloneFetch,
  stableId,
} from "./pipeline-helpers";

/**
 * HPD's Mitchell-Lama manager list and its Marketing Agent Pre-Qualified List (PQL). The ID prefix and the kind follow
 * `transformAffordableManager` in the importer, so a run updates the rows it loaded instead of adding copies.
 */
const MITCHELL_LAMA_LIST = {
  url: "https://www.nyc.gov/site/hpd/services-and-information/qualified-mitchell-lama-property-managers.page",
  idPrefix: "mlm",
  pathwayKind: "mitchell-lama-manager",
  isMitchellLama: 1,
  isHousingConnectPql: 0,
} as const;
const MARKETING_AGENT_PQL = {
  url: "https://www.nyc.gov/site/hpd/services-and-information/marketing-agent-pql.page",
  idPrefix: "pql",
  pathwayKind: "housing-connect-pql",
  isMitchellLama: 0,
  isHousingConnectPql: 1,
} as const;
const HPD_FIRM_LISTS = [MITCHELL_LAMA_LIST, MARKETING_AGENT_PQL];
type HpdFirmList = (typeof HPD_FIRM_LISTS)[number];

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
  list: HpdFirmList;
  /** The role mailboxes the list gives, joined by "; ". A person's own mailbox is never kept. */
  roleEmails: string | null;
  phone: string | null;
  address: string | null;
}

function isRoleMailbox(email: string): boolean {
  const mailbox = email.split("@")[0]?.toLowerCase() ?? "";
  return ROLE_WORDS.some((word) => mailbox.includes(word));
}

interface FaqBlock {
  kind: "question" | "answer";
  key: string;
  innerHtml: string;
}

/**
 * Finds the `faq-questions` and `faq-answers` divs with a stack of open divs, so an answer that holds its own divs is
 * read whole. A question's `data-answer` names the `id` of its answer.
 */
function readFaqBlocks(html: string): FaqBlock[] {
  const blocks: FaqBlock[] = [];
  const open: Array<{ kind: FaqBlock["kind"] | null; key: string; contentStart: number }> = [];
  for (const tag of html.matchAll(/<div\b[^>]*>|<\/div>/gi)) {
    const tagEnd = (tag.index ?? 0) + tag[0].length;
    if (tag[0].startsWith("</")) {
      const closed = open.pop();
      if (closed?.kind)
        blocks.push({ kind: closed.kind, key: closed.key, innerHtml: html.slice(closed.contentStart, tag.index) });
      continue;
    }
    const className = tag[0].match(/class="([^"]*)"/)?.[1] ?? "";
    const questionKey = className.includes("faq-questions") ? tag[0].match(/data-answer="([^"]+)"/)?.[1] : undefined;
    const answerKey = className.includes("faq-answers") ? tag[0].match(/id="([^"]+)"/)?.[1] : undefined;
    const kind = questionKey ? "question" : answerKey ? "answer" : null;
    open.push({ kind, key: questionKey ?? answerKey ?? "", contentStart: tagEnd });
  }
  return blocks;
}

/**
 * Reads "<strong>Email:</strong> x" segments, one per line break, from the answer's labelled paragraph. Some answers
 * put "Website:" on the address's line, so it is moved to its own line first.
 */
function readLabelledFields(answerHtml: string): Map<string, string[]> {
  const paragraphs = [...answerHtml.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((match) => match[1] ?? "");
  const labelled = paragraphs.find((paragraph) =>
    /<strong>\s*(Email|Phone|Address)\s*:?\s*<\/strong>/i.test(paragraph),
  );
  const fields = new Map<string, string[]>();
  const lines = (labelled ?? answerHtml).replace(/\s+Website\s*:/g, "<br/>Website:").split(/<br\s*\/?>/i);
  for (const segment of lines) {
    const label = segment.match(/<strong>\s*([A-Za-z]+)\s*:?\s*<\/strong>/i);
    if (!label?.[1] || label.index === undefined) continue;
    const value = htmlToSingleLineText(segment.slice(label.index + label[0].length)).replace(/^[:\s]+/, "");
    const key = label[1].toLowerCase();
    if (value) fields.set(key, [...(fields.get(key) ?? []), value]);
  }
  return fields;
}

/** Reads one HPD firm list. A page without any firm fails, because it means the page has changed. */
function parseHpdListPage(html: string, list: HpdFirmList): HpdListFirm[] {
  const blocks = readFaqBlocks(html);
  const answers = new Map(
    blocks.filter((block) => block.kind === "answer").map((block) => [block.key, block.innerHtml]),
  );
  const firms = blocks
    .filter((block) => block.kind === "question")
    .map((question) => {
      const firmName = htmlToSingleLineText(question.innerHtml.match(/<p>([\s\S]*?)<\/p>/)?.[1] ?? question.innerHtml);
      const fields = readLabelledFields(answers.get(question.key) ?? "");
      const emails = (fields.get("email") ?? []).flatMap((value) => value.toLowerCase().split(/; | \/ /));
      return {
        firmName,
        list,
        roleEmails: emails.filter(isRoleMailbox).join("; ") || null,
        phone: fields.get("phone")?.join("; ") ?? null,
        address: fields.get("address")?.[0] ?? null,
      };
    })
    .filter((firm) => firm.firmName);
  if (firms.length === 0) throw new Error(`No firms found on ${list.url}`);
  return firms;
}

/** nyc.gov sometimes drops connections, so a failed read is tried once more on its www1 mirror. */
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

function buildFirmUpsert(db: D1Database, firm: HpdListFirm, retrievedOn: string): D1PreparedStatement {
  const { list } = firm;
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
      stableId(list.idPrefix, firm.firmName.toLowerCase()),
      list.pathwayKind,
      firm.firmName,
      firm.address,
      list.isMitchellLama,
      list.isHousingConnectPql,
      firm.roleEmails,
      firm.phone,
      list.url,
      retrievedOn,
    );
}

/** Refreshes the firms and contacts on the HPD firm lists. */
export const runHpdOfficialLists: PipelineHandler = async (ctx) => {
  const firms: HpdListFirm[] = [];
  for (const list of HPD_FIRM_LISTS) {
    firms.push(...parseHpdListPage(await fetchHpdPage(ctx.fetchImpl, list.url), list));
  }
  const retrievedOn = dateInNewYork(ctx.nowIso);
  if (!ctx.dryRun) {
    await runStatementChunks(
      ctx.db,
      firms.map((firm) => buildFirmUpsert(ctx.db, firm, retrievedOn)),
    );
  }
  const mitchellLamaCount = firms.filter((firm) => firm.list === MITCHELL_LAMA_LIST).length;
  return {
    recordsFetched: firms.length,
    recordsUpserted: firms.length,
    recordsSkipped: 0,
    nextCursor: { syncedOn: retrievedOn },
    summary: `HPD lists ${mitchellLamaCount} Mitchell-Lama managers and ${firms.length - mitchellLamaCount} PQL marketing agents.`,
    sourceTable: "affordable_pathways",
    sourceTitle: "HPD firm lists (Mitchell-Lama managers and Marketing Agent PQL)",
    // The pipeline's registered source; the Mitchell-Lama list is read from its own page too.
    sourceUrl: MARKETING_AGENT_PQL.url,
  };
};
