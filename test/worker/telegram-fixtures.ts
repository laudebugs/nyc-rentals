function htmlResponse(body: string): Response {
  return new Response(body, { status: 200, headers: { "content-type": "text/html" } });
}

function telegramPost(channel: string, id: number, datetime: string, textHtml: string, extraHtml = ""): string {
  return `<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message" data-post="${channel}/${id}">
    <div class="tgme_widget_message_text js-message_text" dir="auto">${textHtml}</div>${extraHtml}
    <time datetime="${datetime}" class="time"></time></div></div>`;
}

const RERENTAL_PAGE = [
  telegramPost(
    "rerentalalert",
    516,
    "2026-12-21T15:00:00+00:00",
    "🏠 2BR in Queens, $3,282/mo<br/>📍 95-08 147th Place<br/>Apply below",
    `<a href="https://airtable.com/appX/form">Apply</a><a href="https://t.me/rerentalalert">Channel</a>`,
  ),
  telegramPost(
    "rerentalalert",
    517,
    "2026-12-22T02:30:00+00:00",
    "🏠 Apartments in Brooklyn<br/>📍 The Hana AKA 45-1 215th Place, 60% AMI<br/>• Studio, $1,100/mo, 40% AMI<br/>• 2BR, $1,266/mo, 55% AMI<br/>• $89,029–$176,410 household income",
  ),
  telegramPost(
    "rerentalalert",
    518,
    "2026-12-23T15:00:00+00:00",
    "🏠 1BR in the Bronx, $1,450/mo<br/>📍 J&amp;J Tower<br/>On hold at the source until January",
  ),
  telegramPost("rerentalalert", 519, "2026-12-24T15:00:00+00:00", "Photo of the lobby"),
  // A photo-only post has no message text block at all.
  `<div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="rerentalalert/520">
    <a class="tgme_widget_message_photo_wrap" href="https://t.me/rerentalalert/520"></a>
    <time datetime="2026-12-24T16:00:00+00:00"></time></div></div>`,
].join("");

const IRINA_PAGE = [
  telegramPost("BrokerIrina", 15318, "2026-08-30T15:00:00+00:00", "3 bedroom, 1.5 bathroom on Emmons, $2500"),
  telegramPost(
    "BrokerIrina",
    15319,
    "2026-08-31T15:00:00+00:00",
    "Room on Ocean pkwy and Neptune, $1000, bills are included",
  ),
  telegramPost(
    "BrokerIrina",
    15320,
    "2026-09-01T15:00:00+00:00",
    "2 bedroom, lower level, McDonald ave and ave Y, $1600",
  ),
].join("");

const APT_PAGE = telegramPost(
  "aptforrentNY",
  24602,
  "2026-12-25T15:00:00+00:00",
  "🏠2 Бедрум<br/>🛀🏻1 bathroom<br/>ℹ️район Midwood ZIP 11204<br/>📍адрес McDonald avenue/Avenue P<br/>💸$1850+bills(electricity,gas-heat)<br/>✅ свободна к заселению<br/>+1(646)509-80-90 Licensed RE Tim",
);

function hpdFirm(id: string, name: string, fieldsHtml: string): string {
  return `<div class="faq-questions" data-answer="${id}"><p>${name}</p></div>
    <div class="faq-answers" id="${id}"><div class="intro"><p>Qualified firm.</p></div><p>${fieldsHtml}</p></div>`;
}

const MITCHELL_LAMA_PAGE = hpdFirm(
  "ml-1",
  "Andrews Building Corp.",
  "<strong>Contact:</strong> Pat Doe<br/><strong>Email:</strong> info@andrewsbuilding.com<br/><strong>Phone:</strong> 212-555-0100<br/><strong>Address:</strong> 1 Main St, New York, NY 10001",
);

const PQL_PAGE = [
  hpdFirm(
    "pql-1",
    "5 Star Affordable Inc",
    "<strong>Contact:</strong> Akiva Retek<br/><strong>Email:</strong> aretek@5staraffordable.org<br/><strong>Phone:</strong> 347-486-0293<br/><strong>Address:</strong> 481 Wythe Ave Unit 101, Brooklyn NY 11249",
  ),
  hpdFirm(
    "pql-2",
    "Ibis Housing &amp; Co",
    "<strong>Email:</strong> leasing@ibis.example; jane.doe@ibis.example<br/><strong>Phone:</strong> (718) 555-0199<br/><strong>Address:</strong> 9 Elm St, Bronx, NY 10451 Website: www.ibis.example",
  ),
].join("");

export const TELEGRAM_FIXTURE_URLS = {
  mitchellLama: "https://www.nyc.gov/site/hpd/services-and-information/qualified-mitchell-lama-property-managers.page",
  pql: "https://www.nyc.gov/site/hpd/services-and-information/marketing-agent-pql.page",
};

/** Fixture answers for the three Telegram channel previews and the two HPD list pages. Older pages are empty. */
export function matchTelegramAndHpdListFixture(url: string): Response | null {
  if (url.startsWith("https://t.me/s/") && url.includes("?before=")) return htmlResponse("<html></html>");
  if (url === "https://t.me/s/rerentalalert") return htmlResponse(RERENTAL_PAGE);
  if (url === "https://t.me/s/brokeririna") return htmlResponse(IRINA_PAGE);
  if (url === "https://t.me/s/aptforrentNY") return htmlResponse(APT_PAGE);
  if (url.endsWith("/qualified-mitchell-lama-property-managers.page")) return htmlResponse(MITCHELL_LAMA_PAGE);
  if (url.endsWith("/marketing-agent-pql.page")) return htmlResponse(PQL_PAGE);
  return null;
}
