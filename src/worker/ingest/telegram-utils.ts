import { htmlFragmentToText } from "./html-text";
import { dateInNewYork, fetchHtml, type StandaloneFetch } from "./pipeline-helpers";

/** The newest preview page plus two pages back, about 60 posts. */
const TELEGRAM_MAX_PAGES = 3;

export interface TelegramPost {
  id: string;
  url: string;
  /** The post's day in New York, or null when the preview gives no time. */
  postedOn: string | null;
  /** The message text with line breaks, or null for a photo-only post. */
  text: string | null;
  /** Links in the post that lead away from Telegram, such as an application form. */
  externalLinks: string[];
}

export function telegramPreviewUrl(channel: string): string {
  return `https://t.me/s/${channel}`;
}

function isExternalHttpsLink(href: string): boolean {
  try {
    const url = new URL(href);
    const isTelegram = url.hostname === "t.me" || url.hostname.endsWith("telegram.org");
    return url.protocol === "https:" && !isTelegram;
  } catch {
    return false;
  }
}

/** Reads the posts of one page of a channel's public web preview (`https://t.me/s/<channel>`). */
export function parseTelegramPreview(html: string): TelegramPost[] {
  const posts: TelegramPost[] = [];
  for (const block of html.split('class="tgme_widget_message_wrap').slice(1)) {
    // Example: data-post="rerentalalert/516"
    const postMatch = block.match(/data-post="([^"/]+)\/(\d+)"/);
    if (!postMatch?.[1] || !postMatch[2]) continue;
    const datetime = block.match(/datetime="([^"]+)"/)?.[1] ?? null;
    const textHtml = block.match(/tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/)?.[1];
    const text = textHtml === undefined ? null : htmlFragmentToText(textHtml) || null;
    const hrefs = [...block.matchAll(/href="(https?:\/\/[^"]+)"/g)].map((match) => match[1] ?? "");
    posts.push({
      id: postMatch[2],
      url: `https://t.me/${postMatch[1]}/${postMatch[2]}`,
      postedOn: datetime && Number.isFinite(Date.parse(datetime)) ? dateInNewYork(datetime) : null,
      text,
      externalLinks: [...new Set(hrefs.filter(isExternalHttpsLink))],
    });
  }
  return posts;
}

/**
 * Reads the channel's preview from the newest page back, oldest post first. A failure on a later page keeps what the
 * earlier pages gave, but a failure on the first page fails the run.
 */
export async function fetchTelegramPosts(fetchImpl: StandaloneFetch, channel: string): Promise<TelegramPost[]> {
  const postsById = new Map<string, TelegramPost>();
  let before: number | null = null;
  for (let page = 0; page < TELEGRAM_MAX_PAGES; page += 1) {
    const url = telegramPreviewUrl(channel) + (before === null ? "" : `?before=${before}`);
    let pagePosts: TelegramPost[];
    try {
      pagePosts = parseTelegramPreview(await fetchHtml(fetchImpl, url));
    } catch (error) {
      if (postsById.size > 0) break;
      throw error;
    }
    const freshPosts = pagePosts.filter((post) => !postsById.has(post.id));
    if (freshPosts.length === 0) break;
    for (const post of freshPosts) postsById.set(post.id, post);
    before = Math.min(...pagePosts.map((post) => Number(post.id)));
  }
  if (postsById.size === 0) throw new Error(`@${channel}: no posts in the public preview`);
  return [...postsById.values()].sort((a, b) => Number(a.id) - Number(b.id));
}
