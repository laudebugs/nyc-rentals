import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { Link } from "../../components/Link";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import type { ManagerDetailResponse, ManagerSummary } from "../../shared/types";
import { useJson } from "../lib/useJson";
import type { ManagerInArea, ManagerSortKey, ManagersSearch } from "../managers/search";
import { ManagerDetails } from "./ManagerDetails";

interface ManagerSplitViewProps {
  /** Already in the order of `search`. */
  managers: readonly ManagerInArea[];
  search: ManagersSearch;
  onChange: (changes: ManagersSearch) => void;
}

const COLUMNS: readonly { key: ManagerSortKey; label: string; isNumber: boolean }[] = [
  { key: "name", label: "Manager", isNumber: false },
  { key: "buildings", label: "Buildings", isNumber: true },
  { key: "homes", label: "Homes", isNumber: true },
];

interface SortHeaderProps extends Pick<ManagerSplitViewProps, "search" | "onChange"> {
  column: (typeof COLUMNS)[number];
}

function SortHeader({ column: { key, label, isNumber }, search, onChange }: SortHeaderProps) {
  const isSorted = (search.sort ?? "buildings") === key;
  // Names go up from A and numbers go down from the largest, until the order is turned around.
  const goesUp = isNumber === Boolean(search.reversed);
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
  const { data, hasFailed, retry } = useJson<ManagerDetailResponse>(`/api/managers/${encodeURIComponent(slug)}`);
  return (
    <>
      <header className="preview-head">
        <h2>{entityName}</h2>
        <Link href={`/managers/${slug}`}>Open the full page</Link>
      </header>
      {hasFailed && (
        <Notice kind="error" title="This manager did not load" actions={<Button onClick={retry}>Load it again</Button>}>
          Check your connection, then try again.
        </Notice>
      )}
      {!data && !hasFailed && <LoadingRows label="Looking for the manager" count={4} />}
      {data && <ManagerDetails detail={data} borough={borough} headingLevel={3} />}
    </>
  );
}

/** A table of managers, with a preview of the chosen one beside it. On a phone the preview takes the table's place. */
export function ManagerSplitView({ managers, search, onChange }: ManagerSplitViewProps) {
  const chosen = managers.find(({ manager }) => manager.slug === search.manager);
  const shown = chosen ?? managers[0];
  return (
    <div className="manager-split" data-chosen={chosen !== undefined}>
      <div className="manager-table">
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
              <tr key={row.manager.slug} data-chosen={row === shown}>
                <td className="strong">
                  <button
                    type="button"
                    aria-current={row === shown ? "true" : undefined}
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
      {shown && (
        <section className="manager-preview" aria-label={`Preview of ${shown.manager.entityName}`}>
          <div className="preview-back">
            <Button icon="back" onClick={() => onChange({ manager: undefined })}>
              Back to the table
            </Button>
          </div>
          {/* The key starts afresh, instead of showing the last one's buildings under a new name. */}
          <ManagerPreview key={shown.manager.slug} manager={shown.manager} borough={search.borough} />
        </section>
      )}
    </div>
  );
}
