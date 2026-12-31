import type { Node } from "@tiptap/pm/model";
import { factText, isFact } from "./fact-node";

const bareAddress = (href: string) => href.replace(/^(https?:\/\/|mailto:|tel:)/i, "");

function linkOf(node: Node | null): string | undefined {
  const href: unknown = node?.marks.find((mark) => mark.type.name === "link")?.attrs.href;
  return typeof href === "string" ? href : undefined;
}

function wordsOf(child: Node): string {
  if (isFact(child)) return factText(child);
  return child.type.name === "hardBreak" ? "\n" : (child.text ?? "");
}

/** The words of one paragraph. A link whose words hide its address gets the address after it, in brackets. */
function inlineText(block: Node): string {
  let text = "";
  let linkWords = "";
  block.forEach((child, _offset, index) => {
    const words = wordsOf(child);
    const href = linkOf(child);
    text += words;
    if (!href) return;
    linkWords += words;
    // A link in two styles is two pieces of text; its address follows the last one.
    const isLinkEnd = linkOf(block.maybeChild(index + 1)) !== href;
    if (!isLinkEnd) return;
    if (linkWords !== href && linkWords !== bareAddress(href)) text += ` (${bareAddress(href)})`;
    linkWords = "";
  });
  return text;
}

/** Puts `mark` before the first line and `rest` before the others. */
const hang = (text: string, mark: string, rest = " ".repeat(mark.length)) => mark + text.replaceAll("\n", `\n${rest}`);

function listText(list: Node): string {
  const start = typeof list.attrs.start === "number" ? list.attrs.start : 1;
  return list.children
    .map((item, index) => hang(plainText(item), list.type.name === "bulletList" ? "- " : `${start + index}. `))
    .join("\n");
}

/** The letter as plain text, for a contact form or an email program without formatting. */
export function plainText(node: Node): string {
  const parts = node.children.map((child) => {
    if (child.type.name === "bulletList" || child.type.name === "orderedList") return listText(child);
    if (child.type.name === "blockquote") return hang(plainText(child), "> ", "> ");
    return child.isTextblock ? inlineText(child) : plainText(child);
  });
  return parts.join(node.type.name === "listItem" ? "\n" : "\n\n").trimEnd();
}
