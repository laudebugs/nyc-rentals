const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "\u2019",
  lsquo: "\u2018",
  rdquo: "\u201d",
  ldquo: "\u201c",
  ndash: "\u2013",
  mdash: "\u2014",
  hellip: "\u2026",
  eacute: "\u00e9",
};

/** Decodes numeric references such as `&#39;` and `&#x2019;` and the named entities that the sources use. */
function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, entity: string) => {
    if (entity[0] !== "#") return NAMED_ENTITIES[entity] ?? whole;
    const isHex = entity[1] === "x" || entity[1] === "X";
    const codePoint = Number.parseInt(entity.slice(isHex ? 2 : 1), isHex ? 16 : 10);
    return Number.isFinite(codePoint) && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : whole;
  });
}

/** Plain text of an HTML fragment: line breaks kept as `\n`, other tags dropped, entities decoded. */
export function htmlFragmentToText(html: string): string {
  const withBreaks = html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "");
  return decodeHtmlEntities(withBreaks)
    .replace(/\u00a0/g, " ")
    .trim();
}

/** Plain text of an HTML fragment on one line: tags and `<sup>` markers dropped, whitespace collapsed. */
export function htmlToSingleLineText(html: string): string {
  const withoutTags = html.replace(/<\/?(sup|sub)\b[^>]*>/gi, "").replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(withoutTags)
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
