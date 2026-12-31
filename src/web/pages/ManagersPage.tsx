import { useEffect, useMemo } from "react";
import { Button } from "../../components/Button";
import { ButtonGroup } from "../../components/ButtonGroup";
import { EmptyState } from "../../components/EmptyState";
import { Link } from "../../components/Link";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import { PageHead } from "../../components/PageHead";
import type { ManagerSummary } from "../../shared/types";
import { AppPage } from "../components/AppPage";
import { ContactLinks } from "../components/ContactLinks";
import { BoroughFilter } from "../components/filter-fields";
import { ManagerSplitView } from "../components/ManagerSplitView";
import { MANAGERS_API_ADDRESS } from "../lib/api-addresses";
import { type FirstAnswer, useJson } from "../lib/useJson";
import { type ManagerInArea, type ManagersSearch, managersIn, sortManagers } from "../managers/search";

export interface ManagersResponse {
  managers: ManagerSummary[];
}

interface ManagersToolbarProps {
  search: ManagersSearch;
  onChange: (changes: ManagersSearch) => void;
}

interface ManagersPageProps extends ManagersToolbarProps {
  /** The managers, when they came with the page. */
  firstAnswer: FirstAnswer<ManagersResponse> | null;
}

function ManagerRow({ row: { manager, buildings }, mostBuildings }: { row: ManagerInArea; mostBuildings: number }) {
  return (
    <li className="building-row manager-row">
      <Link href={`/managers/${manager.slug}`} className="name">
        {manager.entityName}
      </Link>
      <ContactLinks {...manager} />
      <span className="manager-size">
        <span className="num strong">{buildings || "Not known"}</span>
        <span className="size-bar" aria-hidden="true">
          <span style={{ width: `${(100 * buildings) / mostBuildings}%` }} />
        </span>
      </span>
    </li>
  );
}

function ManagerList({ managers }: { managers: readonly ManagerInArea[] }) {
  const mostBuildings = Math.max(1, ...managers.map(({ buildings }) => buildings));
  return (
    <>
      <div className="manager-row manager-head" aria-hidden="true">
        <span>Manager</span>
        <span>Contact</span>
        <span>Buildings found</span>
      </div>
      <ul className="building-rows">
        {managers.map((row) => (
          <ManagerRow key={row.manager.slug} row={row} mostBuildings={mostBuildings} />
        ))}
      </ul>
    </>
  );
}

function ManagersToolbar({ search, onChange }: ManagersToolbarProps) {
  const isSplit = search.view === "split";
  return (
    <div className="managers-toolbar">
      <BoroughFilter value={search.borough} onChange={(borough) => onChange({ borough })} hasCounties />
      <ButtonGroup label="View">
        <Button
          icon="bullets"
          aria-pressed={!isSplit}
          onClick={() => onChange({ view: undefined, manager: undefined })}
        >
          List
        </Button>
        <Button icon="pin" aria-pressed={isSplit} onClick={() => onChange({ view: "split" })}>
          Table and map
        </Button>
      </ButtonGroup>
    </div>
  );
}

/** Every manager that rents its homes itself, as a list or as a table with a preview. */
export function ManagersPage({ firstAnswer, search, onChange }: ManagersPageProps) {
  const { data, hasFailed, retry } = useJson<ManagersResponse>(MANAGERS_API_ADDRESS, firstAnswer);
  const isSplit = search.view === "split";
  const managers = useMemo(
    () => sortManagers(managersIn(data?.managers ?? [], search.borough), isSplit ? search : {}),
    [data, search, isSplit],
  );
  const isGone = data !== null && !managers.some(({ manager }) => manager.slug === search.manager);
  useEffect(() => {
    // Left in the address bar, it would keep the next preview from being a step for the Back button.
    if (search.manager && isGone) onChange({ manager: undefined });
  }, [search.manager, isGone, onChange]);
  const title = `${managers.length} ${managers.length === 1 ? "manager that rents" : "managers that rent"} direct`;
  const place = search.borough ? ` in ${search.borough}` : "";
  return (
    <AppPage currentHref="/managers" className={isSplit ? "managers is-split" : "managers"}>
      <PageHead
        title={data ? `${title}${place}` : "Managers that rent direct"}
        summary="They lease some or all of their homes themselves, so you can write or call without a broker."
        actions={<ManagersToolbar search={search} onChange={onChange} />}
      />
      <p className="sr" role="status">
        {data ? `${title}${place}` : ""}
      </p>
      {hasFailed && (
        <Notice
          kind="error"
          title="The managers did not load"
          actions={<Button onClick={retry}>Load them again</Button>}
        >
          Check your connection, then try again.
        </Notice>
      )}
      {!data && !hasFailed && <LoadingRows label="Looking for managers" count={5} />}
      {data && managers.length === 0 && (
        <EmptyState
          title={`No managers${place}`}
          actions={<Button onClick={() => onChange({ borough: undefined })}>Show the whole city</Button>}
        >
          City records name none of these companies for a building there.
        </EmptyState>
      )}
      {managers.length > 0 &&
        (isSplit ? (
          <ManagerSplitView managers={managers} search={search} onChange={onChange} />
        ) : (
          <ManagerList managers={managers} />
        ))}
      {data && (
        <p className="note">
          Contacts and policies come from each company’s own site. Building counts come from the city’s housing
          registrations and the companies’ leasing pages, and miss names we cannot match.
        </p>
      )}
    </AppPage>
  );
}
