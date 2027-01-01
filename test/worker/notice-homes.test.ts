import { describe, expect, it } from "vitest";
import type { AffordableHome } from "../../src/shared/types";
import { hasOtherIncomeLimits, parseNoticeHomes } from "../../src/worker/ingest/notice-homes";

const INTRODUCTION = "We take 3-bedroom homes at 150% AMI. Requirements listed in the table below may apply.\n";
const read = (table: string) => parseNoticeHomes(INTRODUCTION + table);

/** Such as "1 bed, 60%, $1800: 1p 65418-71280, 2p 65418-81420", to compare a whole table at a glance. */
const inShort = (homes: AffordableHome[] | null) =>
  homes?.map(({ beds, amiPercent, rentMin, rentMax, households }) => {
    const limits = households.map(
      ({ sizeMin, sizeMax, incomeMin, incomeMax }) =>
        `${sizeMin === sizeMax ? sizeMin : `${sizeMin}-${sizeMax}`}p ${incomeMin}-${incomeMax}`,
    );
    return `${beds} bed, ${amiPercent}%, $${rentMin === rentMax ? rentMin : `${rentMin}-${rentMax}`}: ${limits.join(", ")}`;
  });

// Each text is how the PDF reader gave the table of a real notice of December 2026, shortened.
describe("parseNoticeHomes", () => {
  it("reads one row after the other, with the asset limit anywhere between", () => {
    const table = `60% AREA MEDIAN INCOME\n1 Bedroom $1,800 $101,760 1 Person $65,418 - $71,280 N/A
2 People $65,418 - $81,420\n2 Bedroom $2,148\n2 Person $78,515 - $81,420 N/A\n$101,760 3 People $78,515 - $91,620`;
    expect(inShort(read(table))).toEqual([
      "1 bed, 60%, $1800: 1p 65418-71280, 2p 65418-81420",
      "2 bed, 60%, $2148: 2p 78515-81420, 3p 78515-91620",
    ]);
  });

  it("pairs all household sizes of a home with the incomes that follow them", () => {
    const table = `Studio\n130% AMI $2,422.56-\n2601.19\n$220,480 → 1 person\n2 people
$88,351 - $154,440\n$88,351 - $176,410\n1 Bedroom $3,223.51 →\n1 person\n$114,224 - $154,440`;
    expect(inShort(read(table))).toEqual([
      "0 bed, 130%, $2423-2601: 1p 88351-154440, 2p 88351-176410",
      "1 bed, 130%, $3224: 1p 114224-154440",
    ]);
  });

  it("tells two tables apart that come line by line, and takes a size that comes late", () => {
    const table = `60% AREA MEDIAN INCOME (AMI) Monthly\n100% AREA MEDIAN INCOME (AMI)
Studio $1,602\n$101,760\n1 Person $ 58,218 - $71,280 $1,778 -\n$1,831\n$169,600\n1 Person $ 64,252 - $118,800
2 People $ 58,218 - $81,420 2 People $ 64,252 - $135,700
$2,750\n2 People $ 99,155 - $135,700\n2\nBedroom 4 People $ 99,155 - $169,600`;
    expect(inShort(read(table))).toEqual([
      "0 bed, 60%, $1602: 1p 58218-71280, 2p 58218-81420",
      "0 bed, 100%, $1778-1831: 1p 64252-118800, 2p 64252-135700",
      "2 bed, 100%, $2750: 2p 99155-135700, 4p 99155-169600",
    ]);
  });

  it("keeps the span of a waiting list apart from a free home with the same lowest income", () => {
    const table = `60% AREA MEDIAN\n1 Bedroom $1,782\n1 Person $65,418 - $71,280
60% AREA MEDIAN INCOME (AMI)\n1 - 3 Bedroom $1,782-$2,437 $101,760 1 - 7 People $65,418 - $126,240
50% AREA MEDIAN INCOME (AMI)\nStudio, 1BR, 2BR,\n3BR $1,374 - $1,996 1 - 7 People $50,915 - $105,200`;
    expect(inShort(read(table))).toEqual([
      "1 bed, 60%, $1782: 1p 65418-71280",
      "1,2,3 bed, 60%, $1782-2437: 1-7p 65418-126240",
      "0,1,2,3 bed, 50%, $1374-1996: 1-7p 50915-105200",
    ]);
  });

  it("does not take the number of free homes for a size", () => {
    const table = "1 3 Bedroom\n80% AREA MEDIAN\n$3,031 $135,680\n3 people $111,189.00 - $122,160.00";
    expect(inShort(read(table))).toEqual(["3 bed, 80%, $3031: 3p 111189-122160"]);
  });

  it.each([
    ["an income without a household size", "1 Bedroom $1,800 $65,418 - $71,280"],
    ["a household size without an income", "1 Bedroom $1,800 1 Person $65,418 - $71,280 2 People"],
    ["a home without a rent", "1 Bedroom $1,800 1 Person $65,418 - $71,280 2 Bedroom 2 People $78,515 - $81,420"],
    ["no table", "Call us."],
  ])("gives nothing rather than a guess for %s", (_case, table) => {
    expect(read(table)).toBeNull();
  });
});

it("notices when a notice follows other income limits than the app's table", () => {
  const homes = (highestIncome: string) => read(`60% AREA 1 Bedroom $1,800 1 Person $65,418 - ${highestIncome}`) ?? [];
  expect([hasOtherIncomeLimits(homes("$71,280")), hasOtherIncomeLimits(homes("$73,500"))]).toEqual([false, true]);
});
