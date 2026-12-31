import type { Extensions } from "@tiptap/core";
import Link from "@tiptap/extension-link";
import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";
import { readLink } from "../../lib/links";
import { FactNode } from "./fact-node";

/** A link that keeps only a checked address, and does not grow when the person types on after it. */
const SafeLink = Link.extend({
  inclusive: false,
  addAttributes: () => ({
    href: { default: null, parseHTML: (element) => readLink(element.getAttribute("href") ?? "") },
  }),
});

/** Only what the toolbar offers, so pasted text keeps no other style. */
export function letterExtensions(placeholder: string): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      codeBlock: false,
      code: false,
      horizontalRule: false,
      link: false,
    }),
    SafeLink.configure({
      openOnClick: false,
      defaultProtocol: "https",
      isAllowedUri: (address) => readLink(address) !== null,
      HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
    }),
    Placeholder.configure({ placeholder }),
    FactNode,
  ];
}
