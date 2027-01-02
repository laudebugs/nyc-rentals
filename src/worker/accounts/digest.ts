import { formatUsd } from "../../lib/money";
import type { EmailFrequency } from "../../shared/account-types";
import { SITE_NAME, SITE_URL } from "../../shared/site";

export interface NewsHome {
  key: string;
  title: string;
  detail: string;
  href: string;
  rent: number | null;
  previousRent: number | null;
  news: "new" | "drop";
}

export interface AlertNews {
  name: string;
  page: string;
  homes: NewsHome[];
}

/** One alert shows this many homes. The rest are on the page that the email links to. */
const MOST_SHOWN = 10;
const BODY_FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const INK = "#111111";
const SOFT = "#5f5e58";
const LINK = "#1d46c7";
const LINE = "#c9c6bb";

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`);
const fullAddress = (href: string) => (href.startsWith("/") ? `${SITE_URL}${href}` : href);
const count = (number: number, one: string, many: string) => `${number} ${number === 1 ? one : many}`;

/** A home that two alerts found shows under the first one only. */
function withoutRepeats(alerts: readonly AlertNews[]): AlertNews[] {
  const seen = new Set<string>();
  return alerts.flatMap((alert) => {
    const homes = alert.homes.filter(({ key }) => !seen.has(key));
    for (const { key } of homes) seen.add(key);
    return homes.length > 0 ? { ...alert, homes } : [];
  });
}

/** "2 new homes and 1 lower rent" */
function newsWords(alerts: readonly AlertNews[]): string {
  const homes = alerts.flatMap((alert) => alert.homes);
  const newCount = homes.filter(({ news }) => news === "new").length;
  const dropCount = homes.length - newCount;
  return [
    newCount > 0 && count(newCount, "new home", "new homes"),
    dropCount > 0 && count(dropCount, "lower rent", "lower rents"),
  ]
    .filter(Boolean)
    .join(" and ");
}

const detailOf = ({ detail, previousRent }: NewsHome) =>
  [detail, previousRent !== null && `Rent was ${formatUsd(previousRent)}`].filter(Boolean).join(". ");
const rentOf = ({ rent }: NewsHome) => (rent === null ? "Rent not stated" : formatUsd(rent));

function homeHtml(home: NewsHome): string {
  const cell = `padding:14px 0;border-bottom:1px solid ${LINE};vertical-align:top`;
  return `<tr><td style="${cell}"><a href="${escapeHtml(fullAddress(home.href))}" style="color:${INK};font-weight:600;font-size:17px">${escapeHtml(home.title)}</a><br><span style="font-size:14px;color:${SOFT}">${escapeHtml(detailOf(home))}</span></td><td style="${cell};padding-left:12px;text-align:right;white-space:nowrap"><strong style="font-size:17px;font-weight:600">${escapeHtml(rentOf(home))}</strong></td></tr>`;
}

function alertHtml({ name, page, homes }: AlertNews): string {
  const hiddenCount = homes.length - MOST_SHOWN;
  const more = hiddenCount > 0 ? `See these and ${hiddenCount} more` : "See all that match";
  return `<h2 style="margin:28px 0 8px;font-size:20px;line-height:1.25;font-weight:600">${escapeHtml(name)}</h2>
<table role="presentation" width="100%" style="width:100%;border-collapse:collapse;border-top:1px solid ${INK}">${homes.slice(0, MOST_SHOWN).map(homeHtml).join("")}</table>
<p style="margin:12px 0 0"><a href="${escapeHtml(fullAddress(page))}" style="color:${LINK}">${more}</a></p>`;
}

export interface DigestEmail {
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
}

/** Null when nothing is new, because then there is no email. */
export function writeDigest(
  allNews: readonly AlertNews[],
  { frequency, stopToken }: { frequency: EmailFrequency; stopToken: string },
): DigestEmail | null {
  const alerts = withoutRepeats(allNews);
  if (alerts.length === 0) return null;
  const subject = newsWords(alerts);
  const since = frequency === "daily" ? "since yesterday" : "since last week";
  const when = frequency === "daily" ? "every morning" : "every Monday";
  // The part after "#" never reaches a server log.
  const stopPage = `${SITE_URL}/stop-emails#${stopToken}`;
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${subject}</title></head>
<body style="margin:0;padding:16px 12px 32px;background:#efeee9;color:${INK};${BODY_FONT};font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto;background:#fbfaf6;padding:20px 18px 24px">
<strong style="font-weight:600">${SITE_NAME}</strong>
<h1 style="margin:20px 0 0;font-size:28px;line-height:1.15;font-weight:600">${subject} ${since}</h1>
${alerts.map(alertHtml).join("\n")}
<p style="margin:28px 0 0;font-size:14px;color:${SOFT}">You asked for this email ${when}. <a href="${SITE_URL}/account" style="color:${LINK}">Change your alerts</a> or <a href="${stopPage}" style="color:${LINK}">stop all emails</a>. Stopping needs no password. <a href="${SITE_URL}/privacy" style="color:${LINK}">Privacy</a></p>
</div></body></html>`;
  const text = [
    `${subject} ${since}`,
    ...alerts.map(({ name, page, homes }) =>
      [
        name,
        ...homes
          .slice(0, MOST_SHOWN)
          .map((home) => `- ${home.title}, ${rentOf(home)}. ${detailOf(home)}\n  ${fullAddress(home.href)}`),
        `All that match: ${fullAddress(page)}`,
      ].join("\n"),
    ),
    `You asked for this email ${when}.\nChange your alerts: ${SITE_URL}/account\nStop all emails: ${stopPage}`,
  ].join("\n\n");
  return {
    subject,
    html,
    text,
    headers: {
      "List-Unsubscribe": `<${SITE_URL}/api/email/stop?token=${stopToken}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}
