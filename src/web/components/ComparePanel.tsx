import type { ReactNode } from "react";
import { Button } from "../../components/Button";
import { CompareTable } from "../../components/CompareTable";
import { EmptyState } from "../../components/EmptyState";
import type { IconName } from "../../components/Icon";
import { Link } from "../../components/Link";
import { LoadingRows } from "../../components/LoadingRows";
import { Select } from "../../components/Select";
import { todayInNewYork } from "../../lib/today";
import type { SavedBuilding } from "../../shared/saved-buildings";
import { type ComparedHome, compareHomes, contactFor, type FactLabel, homeToCompare } from "../building/compare";
import { HOUSING_AUTHORITY_PAGE, isPublicHousing } from "../building/facts";
import { describeHome } from "../building/inquiry";
import { focusNeighbour } from "../saved/focus";
import type { Shortlist } from "../state/shortlist";
import { type DetailsByBbl, isLoaded } from "../state/useBuildingDetails";
import { changeSaved } from "../state/useShortlist";
import { ContactLinks } from "./ContactLinks";

/** The app has no sign yet for the other facts. */
const FACT_ICONS: Readonly<Partial<Record<FactLabel, IconName>>> = {
  Rent: "rent",
  Size: "bed",
  Opens: "calendar",
  "Voucher limit": "voucher",
  Guarantor: "vouch",
  "Walk to the subway": "train",
  Elevator: "elevator",
  Floors: "building",
};

type Column = ComparedHome & { saved: SavedBuilding };

function ColumnHead({ saved, detail, home }: Column) {
  const isPickGone = saved.comparedListingKey !== null && home?.listingKey !== saved.comparedListingKey;
  return (
    <div className="compare-head">
      <Link href={`/?building=${saved.bbl}`} className="name">
        {saved.address}
      </Link>
      {detail.listings.length > 1 && home && (
        <Select
          label={`Home at ${saved.address}`}
          choices={detail.listings.map((listing) => ({
            value: listing.listingKey,
            label: describeHome(listing),
            id: listing.listingKey,
          }))}
          value={home.listingKey}
          onChange={(comparedListingKey) => changeSaved(saved.bbl, { comparedListingKey })}
        />
      )}
      {isPickGone && <span className="note">The home you picked is no longer listed.</span>}
      <Button
        kind="text"
        aria-label={`Take ${saved.address} out of Compare`}
        onClick={(event) => {
          const heads = [...document.querySelectorAll(".compare-head")];
          const index = heads.findIndex((head) => head.contains(event.currentTarget));
          changeSaved(saved.bbl, { isCompared: false });
          focusNeighbour(".compare-head .name", index);
        }}
      >
        Take out
      </Button>
    </div>
  );
}

function contactCell(column: Column): ReactNode {
  if (isPublicHousing(column.detail)) {
    return (
      <>
        NYC Housing Authority
        <span className="contact-links">
          <Link href={HOUSING_AUTHORITY_PAGE}>How to apply</Link>
        </span>
      </>
    );
  }
  const recipient = contactFor(column);
  if (!recipient) return null;
  const { name, phone, email, site } = recipient;
  return (
    <>
      {name}
      <ContactLinks leasingPhone={phone} leasingEmail={email} leasingUrl={site} />
    </>
  );
}

interface ComparePanelProps {
  buildings: Shortlist;
  details: DetailsByBbl;
  onLeave: () => void;
}

/** Up to four saved buildings side by side, each with one home that stands for it. */
export function ComparePanel({ buildings, details, onLeave }: ComparePanelProps) {
  const compared = buildings.filter(({ isCompared }) => isCompared);
  // A building without details is left out. The page says so: a notice above for one that did not load, a line below for
  // one that is no longer in our records.
  const columns = compared.flatMap((saved): Column[] => {
    const detail = details.get(saved.bbl);
    return isLoaded(detail) ? [{ saved, detail, home: homeToCompare(detail, saved.comparedListingKey) }] : [];
  });
  if (compared.length === 0) {
    return (
      <EmptyState title="Nothing to compare yet" actions={<Button onClick={onLeave}>Choose buildings</Button>}>
        Tick Compare beside up to four of your saved buildings.
      </EmptyState>
    );
  }
  const isLoading = compared.some(({ bbl }) => details.get(bbl) === undefined);
  if (isLoading) return <LoadingRows label="Looking for the buildings" count={5} />;
  const missing = compared.filter(({ bbl }) => details.get(bbl) === "missing").map(({ address }) => address);
  const missingNote = missing.length > 0 && (
    <p className="note">No longer in our records, so left out: {missing.join(", ")}.</p>
  );
  if (columns.length === 0) return missingNote || null;
  const facts = compareHomes(columns, todayInNewYork());
  return (
    <>
      <CompareTable
        label="Saved buildings side by side"
        homes={columns.map((column) => ({ id: column.saved.bbl, heading: <ColumnHead {...column} /> }))}
        rows={[
          ...facts.map((fact) => ({ ...fact, icon: FACT_ICONS[fact.label] })),
          { label: "Who to ask", icon: "person", values: columns.map(contactCell) },
        ]}
      />
      <p className="note">
        Each building shows its lowest rent until you pick another home. A voucher limit includes utilities, and the
        housing agency sets the final amount.
      </p>
      {missingNote}
    </>
  );
}
