import type { AffordableHome } from "../../shared/types";
import { parseNoticeHomes } from "./notice-homes";
import { fetchBytes, type StandaloneFetch } from "./pipeline-helpers";

export interface NoticeOpening {
  /** Homes are vacant now. */
  openNow: boolean;
  /** The notice adds people to a waiting list. Both can be true. */
  waitingList: boolean;
}

export interface Notice {
  opening: NoticeOpening;
  /** Null when the table could not be read. */
  homes: AffordableHome[] | null;
}

/**
 * Both patterns match the words that make an offer, as in "Immediate Vacancies & Replenish Waiting List". The small
 * print can also mention "applicants on the waiting list" or "as units become available", and those offer nothing.
 */
const WAITING_LIST_OFFER = /replenish(ing)? (the |its )?wait(ing )?list/i;
/** Also matches "to fill one (1) vacancy", and the heading "AVAILABLE UNITS AND INCOME REQUIREMENTS". */
const VACANT_HOME_OFFER = /immediate vacanc|to fill [^.]{0,30}vacanc|available units and income/i;

/** Null when the text matches neither pattern. NYCHDC may have changed its wording, so do not assume vacant homes. */
function parseNoticeOpening(noticeText: string): NoticeOpening | null {
  // A PDF breaks its lines anywhere.
  const text = noticeText.replace(/\s+/g, " ");
  const opening = { openNow: VACANT_HOME_OFFER.test(text), waitingList: WAITING_LIST_OFFER.test(text) };
  return opening.openNow || opening.waitingList ? opening : null;
}

/** Reads a re-rental's PDF notice, because NYCHDC's list leaves most out. Throws when it cannot tell what is open. */
export async function readNotice(fetchImpl: StandaloneFetch, pdfUrl: string | null): Promise<Notice> {
  if (!pdfUrl) throw new Error("NYCHDC links no notice");
  const pdf = await fetchBytes(fetchImpl, pdfUrl);
  // The PDF reader is large, and most runs find no new notice.
  const { extractText, getDocumentProxy } = await import("unpdf");
  // The PDF reader's warnings about fonts would fill the log.
  const document = await getDocumentProxy(pdf, { verbosity: 0 });
  try {
    const { text } = await extractText(document, { mergePages: true });
    const opening = parseNoticeOpening(text);
    if (!opening) throw new Error(`no vacancy or waiting list in ${pdfUrl}`);
    return { opening, homes: parseNoticeHomes(text) };
  } finally {
    // A first run reads every notice, and they would all stay in memory.
    await document.loadingTask.destroy();
  }
}
