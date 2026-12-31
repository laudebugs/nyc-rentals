import { useEffect, useRef } from "react";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { Link } from "../../components/Link";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import type { ManagerDetailResponse, ManagerSummary } from "../../shared/types";
import { managerApiAddress } from "../lib/api-addresses";
import { useJson } from "../lib/useJson";
import { DEFAULT_SORT, type ManagerInArea, type ManagerSortKey, type ManagersSearch } from "../managers/search";
import { ManagerDetails } from "./ManagerDetails";

interface ManagerSplitViewProps {
  /** Already in the order of `search`. */
  managers: readonly ManagerInArea[];
  search: ManagersSearch;
  onChange: (changes: ManagersSearch) => void;
}

const PREVIEW_NAME_ID = "manager-preview-name";
const rowIdOf = (slug: string) => `manager-row-${slug}`;

const COLUMNS: readonly { key: ManagerSortKey; label: string; isNumber: boolean }[] = [
  { key: "name", label: "Manager", isNumber: false },
  { key: "buildings", label: "Buildings", isNumber: true },
  { key: "homes", label: "Homes", isNumber: true },
];

interface SortHeaderProps extends Pick<ManagerSplitViewProps, "search" | "onChange"> {
  column: (typeof COLUMNS)[number];
}

function SortHeader({ column: { key, label, isNumber }, search, onChange }: SortHeaderProps) {
  const isSorted = (search.sort ?? DEFAULT_SORT) === key;
  // Names go up from A, and numbers go down from the largest.
  const usuallyGoesUp = !isNumber;
  const goesUp = search.reversed ? !usuallyGoesUp : usuallyGoesUp;
  const direction = goesUp ? "ascending" : "descending";
  const sortIcon = goesUp ? "sort-up" : "sort-down";
  return (
    <th scope="col" className={isNumber ? "end" : undefined} aria-sort={isSorted ? direction : undefined}>
      <button
        type="button"
        className="th"
        onClick={() => onChange({ sort: key, reversed: isSorted && !search.reversed ? true : undefined })}
      >
        {label}
        <Icon name={isSorted ? sortIcon : "sort"} />
      </button>
    </th>
  );
}

function ManagerPreview({ manager, borough }: { manager: ManagerSummary; borough?: string }) {
  const { slug, entityName } = manager;
  const { data, hasFailed, retry } = useJson<ManagerDetailResponse>(managerApiAddress(slug));
  return (
    <>
      <header className="preview-head">
        <h2 id={PREVIEW_NAME_ID} tabIndex={-1}>
          {entityName}
        </h2>
        <Link href={`/managers/${slug}`}>Open the full page</Link>
      </header>
      {hasFailed && (
        <Notice kind="error" title="This manager did not load" actions={<Button onClick={retry}>Load it again</Button>}>
          Check your connection, then try again.
        </Notice>
      )}
      {!data && !hasFailed && <LoadingRows label="Looking for the manager" count={4} />}
      {data && data.total > data.buildings.length && (
        <p className="note">Only their {data.buildings.length} largest buildings are listed here.</p>
      )}
      {data && <ManagerDetails detail={data} borough={borough} headingLevel={3} />}
    </>
  );
}

const isHidden = (element: HTMLElement | null) => element !== null && element.offsetParent === null;

/** On a phone, opening or closing the preview hides the button that did it, so the keyboard moves to what took its place. */
function useFocusAcrossViews(openSlug: string | undefined) {
  const tableRef = useRef<HTMLDivElement>(null);
  const lastSlug = useRef(openSlug);
  useEffect(() => {
    const closedSlug = lastSlug.current;
    lastSlug.current = openSlug;
    if (openSlug === closedSlug) return;
    const name = document.getElementById(PREVIEW_NAME_ID);
    if (openSlug && isHidden(tableRef.current)) name?.focus();
    if (!openSlug && closedSlug && isHidden(name)) document.getElementById(rowIdOf(closedSlug))?.focus();
  }, [openSlug]);
  return tableRef;
}

/** A table of managers, with a preview of the chosen one beside it. On a phone the preview takes the table's place. */
export function ManagerSplitView({ managers, search, onChange }: ManagerSplitViewProps) {
  const requested = managers.find(({ manager }) => manager.slug === search.manager);
  const previewed = requested ?? managers[0];
  const tableRef = useFocusAcrossViews(requested?.manager.slug);
  return (
    <div className="manager-split" data-preview-open={requested !== undefined}>
      <div className="manager-table" ref={tableRef}>
        <table className="grid" aria-label="Managers">
          <thead>
            <tr>
              {COLUMNS.map((column) => (
                <SortHeader key={column.key} column={column} search={search} onChange={onChange} />
              ))}
            </tr>
          </thead>
          <tbody>
            {managers.map((row) => (
              <tr key={row.manager.slug} data-chosen={row === previewed}>
                <td className="strong">
                  <button
                    type="button"
                    id={rowIdOf(row.manager.slug)}
                    aria-current={row === previewed ? "true" : undefined}
                    onClick={() => onChange({ manager: row.manager.slug })}
                  >
                    {row.manager.entityName}
                  </button>
                </td>
                <td className="end">{row.buildings ? row.buildings.toLocaleString("en-US") : "Not known"}</td>
                <td className="end">{row.homes ? row.homes.toLocaleString("en-US") : "Not known"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {previewed && (
        <section className="manager-preview" aria-label={`Preview of ${previewed.manager.entityName}`}>
          <div className="preview-back">
            <Button icon="back" onClick={() => onChange({ manager: undefined })}>
              Back to the table
            </Button>
          </div>
          {/* The key starts afresh, instead of showing the last one's buildings under a new name. */}
          <ManagerPreview key={previewed.manager.slug} manager={previewed.manager} borough={search.borough} />
        </section>
      )}
    </div>
  );
}
