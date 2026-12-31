import { describe, expect, it } from "vitest";
import { readAddressWords } from "../../src/worker/api/address-search";

const wordsOf = (text: string) => readAddressWords(text).map((word) => word.text);

describe("readAddressWords", () => {
  it.each([
    ["343 Gold Street, Brooklyn", ["343", "gold", "street"]],
    ["123 West 44th Street, New York, NY 10036, United States", ["123", "west", "44", "street"]],
    ["45 W 44", ["45", "w", "44"]],
    ["New York Avenue", ["new", "york", "avenue"]],
    ["Brooklyn", ["brooklyn"]],
  ])("reads %j", (text, words) => {
    expect(wordsOf(text)).toEqual(words);
  });

  it("takes a house number as whole only once a street follows it", () => {
    expect(readAddressWords("2 gold")[0]?.isWhole).toBe(true);
    expect(readAddressWords("34")[0]?.isWhole).toBe(false);
  });
});
