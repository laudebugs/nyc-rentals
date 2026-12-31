import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";
import { letterExtensions } from "../../src/components/editor/extensions";
import { missingFactIds } from "../../src/components/editor/fact-node";
import { plainText } from "../../src/components/editor/letter-text";

const schema = getSchema(letterExtensions(""));
const text = (words: string, ...marks: object[]) => ({ type: "text", text: words, marks });
const paragraph = (...content: object[]) => ({ type: "paragraph", content });
const letter = (...content: object[]) => Node.fromJSON(schema, { type: "doc", content });
const link = (href: string) => ({ type: "link", attrs: { href } });
const fact = (value: string | null) => ({ type: "fact", attrs: { id: "rent", label: "Rent", value } });

describe("plainText", () => {
  it("puts an address after words that hide it, once for a link in two styles", () => {
    const site = link("https://example.com");
    const written = letter(paragraph(text("See "), text("my ", site), text("page", site, { type: "bold" }), text(".")));
    expect(plainText(written)).toBe("See my page (example.com).");
  });

  it("leaves an address alone when it is its own words", () => {
    expect(plainText(letter(paragraph(text("example.com", link("https://example.com")))))).toBe("example.com");
  });

  it("numbers lists from their start and indents their later lines", () => {
    const item = (words: string) => ({ type: "listItem", content: [paragraph(text(words))] });
    const twoLines = {
      type: "listItem",
      content: [paragraph(text("two"), { type: "hardBreak" }, text("lines"))],
    };
    const list = { type: "orderedList", attrs: { start: 3 }, content: [item("one"), twoLines] };
    expect(plainText(letter(list))).toBe("3. one\n4. two\n   lines");
  });

  it("writes a fact, or its name in brackets, and finds the missing one once", () => {
    const written = letter(paragraph(fact("$4,574")), paragraph(fact(null), fact(null)));
    expect(plainText(written)).toBe("$4,574\n\n[rent][rent]");
    expect(missingFactIds(written)).toEqual(["rent"]);
  });
});
