import type { IconName } from "../../components/Icon";

export interface Term {
  label: string;
  /** The words on a tag, where they differ: only some homes of a building may be of this kind. */
  tagLabel?: string;
  icon: IconName;
  /** A few words, for below a choice in a list. */
  brief: string;
  definition: string;
  source?: { label: string; href: string };
}

/** Each entry keeps the type it is checked against, so a wrong field fails here and not on the page. */
const define = <Id extends string>(terms: Record<Id, Term>): Record<Id, Term> => terms;

const INCOME_SOURCE = {
  label: "The city’s income chart",
  href: "https://www.nyc.gov/site/hpd/services-and-information/area-median-income.page",
};
const LOTTERY_SITE = { label: "Housing Connect", href: "https://housingconnect.nyc.gov/PublicWeb/" };

/** Programs that hold rents down. The keys are the ones the search filter uses. */
export const PROGRAM_TERMS = define({
  stabilized: {
    label: "Rent-stabilized",
    tagLabel: "Rent-stabilized homes",
    icon: "steady-rent",
    brief: "The law limits each rent increase",
    definition:
      "The law limits how much the rent can rise at each renewal, and the tenant has a right to renew the lease. Not every home in such a building has to be stabilized. Ask for the rent history of the home itself.",
    source: {
      label: "State housing agency",
      href: "https://hcr.ny.gov/rent-stabilization-and-emergency-tenant-protection-act",
    },
  },
  "housing-connect": {
    label: "Open lottery",
    icon: "ticket",
    brief: "The city draws who may rent",
    definition:
      "New affordable homes for people whose income is within a set range. You apply free on the city’s Housing Connect site before the closing date, and a draw decides the order in which people are called.",
    source: LOTTERY_SITE,
  },
  nychdc: {
    label: "City re-rental",
    icon: "home-again",
    brief: "An affordable home that is free again",
    definition:
      "An affordable home whose last tenant moved out. There is no new city lottery for it. Each building’s notice says who can apply, and how.",
    source: { label: "Open re-rentals", href: "https://www.nychdc.com/find-re-rentals" },
  },
  "mitchell-lama": {
    label: "Mitchell-Lama",
    icon: "twin-towers",
    brief: "Rentals and co-ops for middle incomes",
    definition:
      "Affordable rentals and co-ops for people with moderate and middle incomes, under a state law of 1955. Each development keeps its own waiting list.",
    source: {
      label: "The city’s Mitchell-Lama page",
      href: "https://www.nyc.gov/site/hpd/services-and-information/mitchell-lama-program.page",
    },
  },
  nycha: {
    label: "Public housing",
    icon: "public-towers",
    brief: "Run by the city’s Housing Authority",
    definition:
      "Homes that the city’s Housing Authority (NYCHA) owns and runs. Most tenants pay about 30% of their income as rent. One application covers all of it, and the wait is often years long.",
    source: {
      label: "How to apply",
      href: "https://www.nyc.gov/site/nycha/eligibility/apply.page",
    },
  },
  "nycha-private": {
    label: "Public housing, private manager",
    icon: "managed-tower",
    brief: "Housing Authority homes, run by a company",
    definition:
      "Housing Authority homes that a private or non-profit partner repairs and runs, under a program called PACT. Tenants who lived there keep paying 30% of their income, with few exceptions.",
    source: { label: "About PACT", href: "https://www.nyc.gov/site/nycha/about/pact.page" },
  },
  production: {
    label: "City-financed, openings not known",
    tagLabel: "City-financed homes",
    icon: "city-hall",
    brief: "The city paid towards affordable homes",
    definition:
      "The city paid towards affordable homes in this building, for people within an income range. The city’s records do not say whether one is free, so ask the building.",
  },
});

export const OWNERSHIP_TERMS = define({
  Condo: {
    label: "Condo",
    icon: "own-unit",
    brief: "Each home has its own owner",
    definition:
      "Each home has its own owner, who is your landlord if you rent it. The building’s board may ask for papers and fees of its own.",
  },
  "Co-op": {
    label: "Co-op",
    icon: "shared-roof",
    brief: "Residents own shares in the building",
    definition:
      "A company owns the building, and the people who live there own shares in it. Someone who rents from a shareholder often needs the board’s approval, and the board may limit how long a rental lasts.",
  },
  "Rental building": {
    label: "Rental building",
    icon: "building",
    brief: "One owner rents out the homes",
    definition: "One owner holds the whole building and rents the homes out, often through a manager.",
  },
});

/** The keys are the ones that the search filter writes. */
export const INCOME_BAND_TERMS = define({
  eli: {
    label: "Extremely low income",
    icon: "band-1",
    brief: "Up to 30% of the area median",
    definition: "A household that earns up to 30% of the area median income.",
    source: INCOME_SOURCE,
  },
  vli: {
    label: "Very low income",
    icon: "band-2",
    brief: "31% to 50% of the area median",
    definition: "A household that earns 31% to 50% of the area median income.",
    source: INCOME_SOURCE,
  },
  li: {
    label: "Low income",
    icon: "band-3",
    brief: "51% to 80% of the area median",
    definition: "A household that earns 51% to 80% of the area median income.",
    source: INCOME_SOURCE,
  },
  mi: {
    label: "Moderate income",
    icon: "band-4",
    brief: "81% to 120% of the area median",
    definition: "A household that earns 81% to 120% of the area median income.",
    source: INCOME_SOURCE,
  },
  mid: {
    label: "Middle income",
    icon: "band-5",
    brief: "121% to 165% of the area median",
    definition: "A household that earns 121% to 165% of the area median income.",
    source: INCOME_SOURCE,
  },
});

/** The bands, after the figure that they are measured by. That figure is no choice in the filter. */
export const INCOME_TERMS = {
  ...define({
    ami: {
      label: "Area median income (AMI)",
      icon: "bars",
      brief: "The middle income that limits are measured by",
      definition:
        "A yearly figure from the federal government for the city and its surroundings, by the size of a household. Affordable homes are set aside for people who earn a certain share of it.",
      source: INCOME_SOURCE,
    },
  }),
  ...INCOME_BAND_TERMS,
};

export const OPENING_TERMS = define({
  openNow: {
    label: "Open now",
    icon: "ok",
    brief: "Takes applications today",
    definition: "The building takes applications for a home that is free, or soon will be.",
  },
  lottery: {
    label: "Lottery",
    icon: "ticket",
    brief: "Apply by the closing date",
    definition:
      "You can apply on Housing Connect until the date on the tag. Applying early does not help your chances.",
    source: LOTTERY_SITE,
  },
  waitingList: {
    label: "Waiting list only",
    icon: "clock",
    brief: "No home is free now",
    definition: "No home is free. The building takes names, and calls people when one opens.",
  },
  adapted: {
    label: "Adapted homes",
    icon: "access",
    brief: "Fitted for a disability",
    definition:
      "Homes fitted for people with a mobility, hearing or vision disability. Some are only for a household where somebody has one.",
  },
  anyAge: {
    label: "No age limit",
    icon: "people",
    brief: "Not only for older people",
    definition: "Leaves out the buildings that are only for older people, such as 62 and over.",
  },
});

export const RENTING_TERMS = define({
  direct: {
    label: "Rents direct, no broker",
    icon: "direct",
    brief: "The company leases its own homes",
    definition:
      "The company that runs the building leases some or all of its homes itself, so you can write or call it.",
  },
  broker: {
    label: "Broker listing",
    icon: "broker",
    brief: "Someone between you and the landlord",
    definition:
      "A broker shows the home and takes the application for somebody else. Ask who signs the lease, and who pays the broker.",
  },
  manager: {
    label: "Listed by the manager",
    icon: "person",
    brief: "From the company that runs the building",
    definition: "The company that runs the building listed this home itself.",
  },
  owner: {
    label: "Listed by the owner",
    icon: "home-owner",
    brief: "From the owner of the home",
    definition: "The owner of the home or of the building listed it.",
  },
  voucher: {
    label: "Under voucher limit",
    icon: "voucher",
    brief: "Within the federal rent limit for the ZIP code",
    definition:
      "The rent is below the federal government’s fair market rent for the ZIP code and size. Housing vouchers, such as Section 8, are based on that figure. The agency that gave you the voucher has the last word.",
  },
  guarantor: {
    label: "Guarantor",
    icon: "vouch",
    brief: "Pays if you cannot",
    definition:
      "A person or a company that promises to pay the rent if you do not. Landlords often ask for one when an income is below their limit.",
  },
  newDeed: {
    label: "Sold lately",
    icon: "deed",
    brief: "A new deed in the last 18 months",
    definition:
      "The city has a new deed for the building. That can be a sale, or a move between related companies. Ask who the landlord is now.",
  },
});

export const SIZE_TERMS = define({
  small: {
    label: "Small landlords",
    icon: "home",
    brief: "1 to 5 buildings",
    definition: "The owner’s name is on 1 to 5 buildings in the city’s records.",
  },
  mid: {
    label: "Mid-size owners",
    icon: "row-homes",
    brief: "6 to 20 buildings",
    definition: "The owner’s name is on 6 to 20 buildings in the city’s records.",
  },
  large: {
    label: "Large portfolios",
    icon: "city",
    brief: "More than 20 buildings",
    definition:
      "The owner’s name is on more than 20 buildings in the city’s records. Many landlords use a new company for each building, so an owner can be larger than it looks.",
  },
});

/** Every term, in the order of the page that explains them. */
export const TERM_GROUPS: readonly { title: string; terms: Readonly<Record<string, Term>> }[] = [
  { title: "Affordable homes", terms: PROGRAM_TERMS },
  { title: "Applying for one", terms: OPENING_TERMS },
  { title: "Income limits", terms: INCOME_TERMS },
  { title: "Who owns the home", terms: OWNERSHIP_TERMS },
  { title: "Renting it", terms: RENTING_TERMS },
  { title: "Size of the owner", terms: SIZE_TERMS },
];

/** The anchor of a term on that page. */
export const termAnchor = ({ label }: Term): string =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
