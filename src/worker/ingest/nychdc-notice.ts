import { fetchBytes, type StandaloneFetch } from "./pipeline-helpers";

export interface NoticeOpening {
  /** Homes are vacant now. */
  openNow: boolean;
  /** The notice adds people to a waiting list. Both can be true. */
  waitingList: boolean;
}

/**
 * Matches "Replenish Waiting List" and "to replenish the waiting list". The word "replenish" matters, because the
 * small print of a notice without a waiting list can also mention "applicants on the waiting list".
 */
const WAITING_LIST_OFFER = /replenish (the )?waiting list/i;
/** Matches "Immediate Vacancies", "to fill one (1) vacancy" and "AVAILABLE UNITS", but not "as units become available". */
const VACANT_HOME_OFFER = /vacanc(y|ies)|available units/i;

/** Null when the text offers neither, so that nobody takes a notice in new words for an open home. */
export function parseNoticeOpening(noticeText: string): NoticeOpening | null {
  // A PDF breaks its lines anywhere.
  const text = noticeText.replace(/\s+/g, " ");
  const opening = { openNow: VACANT_HOME_OFFER.test(text), waitingList: WAITING_LIST_OFFER.test(text) };
  return opening.openNow || opening.waitingList ? opening : null;
}

/** Reads what a re-rental offers in its PDF notice, because NYCHDC's list does not say. Throws when it cannot tell. */
export async function readNoticeOpening(fetchImpl: StandaloneFetch, pdfUrl: string | null): Promise<NoticeOpening> {
  if (!pdfUrl) throw new Error("it has no notice");
  const pdf = await fetchBytes(fetchImpl, pdfUrl);
  // The PDF reader is large, and most runs find no new notice.
  const { extractText, getDocumentProxy } = await import("unpdf");
  // Its warnings about fonts would fill the log.
  const document = await getDocumentProxy(pdf, { verbosity: 0 });
  const { text } = await extractText(document, { mergePages: true });
  const opening = parseNoticeOpening(text);
  if (!opening) throw new Error(`no vacancy or waiting list in ${pdfUrl}`);
  return opening;
}
