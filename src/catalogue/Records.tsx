import { useState } from "react";
import { BackLink } from "../components/BackLink";
import { BottomBar } from "../components/BottomBar";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { Count } from "../components/Count";
import { FactList } from "../components/FactList";
import { FactStrip } from "../components/FactStrip";
import { HomeRow } from "../components/HomeRow";
import { IconButton } from "../components/IconButton";
import { Link } from "../components/Link";
import { Pager } from "../components/Pager";
import { SectionHead } from "../components/SectionHead";
import { SubwayLines } from "../components/SubwayLines";
import { Tabs } from "../components/Tabs";
import { Tag } from "../components/Tag";
import { type NavPage, TopNav } from "../components/TopNav";
import type { SubwayLine } from "../lib/subway";
import { Part, Sample, Samples } from "./parts";
import { HOME_ROWS } from "./sample-data";

const PAGES: NavPage[] = [
  { label: "Search", href: "#search", icon: "search" },
  { label: "Lists", href: "#lists", icon: "bookmark", count: 3 },
  { label: "Compare", href: "#compare", icon: "compare", count: 2 },
  { label: "Letters", href: "#letters", icon: "mail" },
];
const EVERY_FAMILY: SubwayLine[] = ["1", "4", "7", "A", "B", "G", "J", "L", "N"];

export function Records() {
  const [page, setPage] = useState(1);
  return (
    <>
      <div className="cols">
        <Part title="HomeRow" note="Rest, hover, chosen, and a home nobody is renting out.">
          <SectionHead title="Homes to rent">
            <span className="note num">4 of 646</span>
          </SectionHead>
          <HomeRow home={HOME_ROWS.plain} href="#records" />
          <HomeRow home={HOME_ROWS.unknownDay} href="#records" className="is-hover" />
          <HomeRow home={HOME_ROWS.studio} href="#records" isChosen />
          <HomeRow home={HOME_ROWS.notForRent} href="#records" />
        </Part>
        <div>
          <Part title="FactList">
            <SectionHead title="The building">
              <Link href="#records">City record</Link>
            </SectionHead>
            <FactList
              facts={[
                { label: "Homes", value: "550" },
                { label: "Built", value: "1998" },
                { label: "Rent-stabilized", value: "Some homes", note: "Ask if this one is" },
                { label: "Pets", value: null },
              ]}
            />
          </Part>
          <Part title="Tabs">
            <Tabs
              label="About the building"
              tabs={[
                { id: "homes", label: "Homes", content: <p>3 homes to rent in this building.</p> },
                { id: "record", label: "City record", content: <p>Built in 1998, 40 floors, 550 homes.</p> },
                { id: "manager", label: "Manager", content: <p>14 buildings on our list.</p> },
              ]}
            />
          </Part>
        </div>
      </div>
      <Part title="FactStrip">
        <FactStrip
          facts={[
            { label: "Rent", value: "$4,574" },
            { label: "Size", value: "1 bed" },
            { label: "Square feet", value: "666" },
            { label: "Opens", value: null },
            { label: "Nearest train", value: "1 min" },
          ]}
        />
      </Part>
      <Part title="Tag, Count and SubwayLines" note="A mark and a word together, so color never says it alone.">
        <Samples>
          <Tag kind="ok">Fits the voucher limit</Tag>
          <Tag kind="warn">Price changed</Tag>
          <Tag kind="error">Letter not sent</Tag>
          <Tag kind="accent">New today</Tag>
          <Tag>Waiting for a reply</Tag>
          <Tag kind="framed">By a broker</Tag>
          <Tag icon="steady-rent">Rent-stabilized homes</Tag>
          <Tag icon="city-hall">City-financed homes</Tag>
          <Count value={1200} />
          <SubwayLines lines={EVERY_FAMILY} />
        </Samples>
      </Part>
      <Part title="Finding your way">
        <TopNav label="Main, example" pages={PAGES} currentHref="#search">
          <IconButton label="Account" icon="person" kind="quiet" />
        </TopNav>
        <Samples>
          <Sample name="Breadcrumbs">
            <Breadcrumbs
              parents={[
                { label: "Manhattan", href: "#manhattan" },
                { label: "Midtown West", href: "#midtown" },
              ]}
              current="250 West 50 St"
            />
          </Sample>
          <Sample name="BackLink">
            <BackLink href="#records">Back to the results</BackLink>
          </Sample>
          <Sample name="Pager">
            <Pager label="Pages, example" page={page} pageCount={3} onChange={setPage} />
          </Sample>
        </Samples>
        <BottomBar label="Main on a phone, example" pages={PAGES} currentHref="#search" />
      </Part>
    </>
  );
}
