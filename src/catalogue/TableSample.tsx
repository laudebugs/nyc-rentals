import { useState } from "react";
import { Button } from "../components/Button";
import { Toast } from "../components/Toast";
import { DataTable } from "../components/table/DataTable";
import type { TableEntry } from "../components/table/TableEntries";
import { TableLoading } from "../components/table/TableLoading";
import { TableMessage } from "../components/table/TableMessage";
import type { DataColumn, SortOrder } from "../components/table/table-model";
import { formatShortDay } from "../lib/days";
import { formatUsd } from "../lib/money";
import { Part } from "./parts";
import { SAMPLE_DAY, SAMPLE_HOMES, type SampleHome } from "./sample-data";

const MOST_COMPARED = 4;

function sizeText(beds: number): string {
  if (beds === 0) return "Studio";
  return beds === 1 ? "1 bed" : `${beds} beds`;
}
const openingText = (day: string) => (day <= SAMPLE_DAY ? "Now" : formatShortDay(day));

const COLUMNS: DataColumn<SampleHome>[] = [
  {
    id: "home",
    header: "Home",
    width: 230,
    read: (home) => home.address,
    href: () => "#table",
    searchText: (home) => home.address,
  },
  {
    id: "area",
    header: "Area",
    width: 200,
    read: (home) => home.area,
    filter: "choices",
    noFilterText: "Any area",
    searchText: (home) => home.area,
  },
  {
    id: "rent",
    header: "Rent",
    width: 106,
    align: "end",
    read: (home) => home.rent,
    show: (rent) => formatUsd(Number(rent)),
    filter: "rent",
    noFilterText: "Any rent",
  },
  {
    id: "beds",
    header: "Size",
    width: 96,
    read: (home) => home.beds ?? undefined,
    show: (beds) => sizeText(Number(beds)),
    filter: "choices",
    noFilterText: "Any size",
  },
  {
    id: "sqft",
    header: "Sq ft",
    width: 112,
    align: "end",
    read: (home) => home.sqft ?? undefined,
    show: (area) => Number(area).toLocaleString("en-US"),
  },
  {
    id: "opens",
    header: "Opens",
    width: 116,
    read: (home) => home.opens ?? undefined,
    show: (day) => openingText(String(day)),
  },
  {
    id: "walk",
    header: "Nearest train",
    width: 220,
    read: (home) => home.walkMinutes,
    show: (minutes, home) => `${minutes} min, ${home.station}`,
    // The column sorts by minutes, and people search for the station.
    searchText: (home) => home.station,
  },
  {
    id: "by",
    header: "Listed by",
    width: 118,
    read: (home) => home.listedBy,
    filter: "choices",
    noFilterText: "Listed by anyone",
  },
  {
    id: "manager",
    header: "Manager",
    width: 240,
    read: (home) => home.manager ?? undefined,
    searchText: (home) => home.manager ?? undefined,
  },
];
const SORT_ORDERS: SortOrder[] = [
  { label: "Opens soonest", columnId: "opens", isDescending: false },
  { label: "Lowest rent", columnId: "rent", isDescending: false },
  { label: "Highest rent", columnId: "rent", isDescending: true },
  { label: "Shortest walk to a train", columnId: "walk", isDescending: false },
  { label: "Largest", columnId: "sqft", isDescending: true },
];

function toEntry(home: SampleHome): TableEntry {
  const size = home.beds === null ? "Size not stated" : sizeText(home.beds);
  const area = home.sqft === null ? "" : `, ${home.sqft.toLocaleString("en-US")} sq ft`;
  return {
    title: home.address,
    href: "#table",
    notes: [home.area, size + area],
    figure: formatUsd(home.rent),
    figureNote: home.opens ? `Opens ${openingText(home.opens).toLowerCase()}` : "Opening day not stated",
  };
}

export function TableSample() {
  const [message, setMessage] = useState<string | null>(null);
  return (
    <>
      <Part title="DataTable" note="Built on TanStack Table, with real homes from the sample.">
        <DataTable
          caption="Homes to rent"
          rows={SAMPLE_HOMES}
          columns={COLUMNS}
          rowId={(home) => home.id}
          rowName={(home) => home.address}
          noun={{ one: "home", many: "homes" }}
          toEntry={toEntry}
          searchPlaceholder="Address, area or manager"
          sortOrders={SORT_ORDERS}
          renderActions={(chosen) => (
            <Button
              kind="quiet"
              icon="compare"
              disabled={chosen.length > MOST_COMPARED}
              onClick={() => setMessage(`${chosen.length} in compare`)}
            >
              {chosen.length > MOST_COMPARED ? `Compare takes ${MOST_COMPARED} at most` : "Compare"}
            </Button>
          )}
        />
        {message && <Toast onClose={() => setMessage(null)}>{message}</Toast>}
      </Part>
      <Part title="Its other states">
        <div className="cols three">
          <TableLoading label="Loading the table" />
          <div className="tb">
            <TableMessage title="The homes did not load" action={<Button>Load them again</Button>}>
              Your filters are kept.
            </TableMessage>
          </div>
          <div className="tb">
            <TableMessage title="Nothing saved yet" action={<Button kind="main">Find homes</Button>}>
              Homes you save show up here.
            </TableMessage>
          </div>
        </div>
      </Part>
    </>
  );
}
