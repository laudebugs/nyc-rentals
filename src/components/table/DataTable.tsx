import { type ReactNode, useRef, useState } from "react";
import { Button } from "../Button";
import { focusAfterRedraw } from "../focus-after-redraw";
import { Pager } from "../Pager";
import { Select } from "../Select";
import { TableEntries, type TableEntry } from "./TableEntries";
import { TableGrid } from "./TableGrid";
import { TableMessage } from "./TableMessage";
import { TableToolbar } from "./TableToolbar";
import { type DataColumn, getChosenRows, type SortOrder, setRowsChosen, useDataTable } from "./table-model";

interface DataTableProps<Row extends object> {
  /** Names the table for screen readers, such as "Homes to rent". */
  caption: string;
  /** Keep `rows` and `columns` the same objects between renders, or the table starts over. */
  rows: readonly Row[];
  columns: readonly DataColumn<Row>[];
  rowId: (row: Row) => string;
  rowName: (row: Row) => string;
  /** What a row is called, such as "home" and "homes". */
  noun: { one: string; many: string };
  toEntry: (row: Row) => TableEntry;
  searchPlaceholder: string;
  /** The first one is the order that the table opens with. */
  sortOrders: readonly SortOrder[];
  pageSize?: number;
  /** Buttons for the chosen rows. */
  renderActions?: (chosen: Row[]) => ReactNode;
}

const PAGE_SIZES = [12, 25, 50];
const DEFAULT_PAGE_SIZE = 12;

/** Rows to search, filter, sort, choose and lay out. On a phone each row becomes a short entry. */
export function DataTable<Row extends object>(props: DataTableProps<Row>) {
  const { columns, noun, caption, pageSize: firstPageSize = DEFAULT_PAGE_SIZE } = props;
  const table = useDataTable({ ...props, firstSort: props.sortOrders[0], pageSize: firstPageSize });
  const tableRef = useRef<HTMLDivElement>(null);
  const lastTouchedId = useRef<string | null>(null);
  const [isDense, setIsDense] = useState(false);

  const { pageIndex, pageSize } = table.state.pagination;
  const rowCount = table.getFilteredRowModel().rows.length;
  const firstRow = pageIndex * pageSize + 1;
  const lastRow = Math.min(rowCount, firstRow + pageSize - 1);
  const chosen = getChosenRows(table);
  const nounFor = (count: number) => (count === 1 ? noun.one : noun.many);
  const findSearch = () => tableRef.current?.querySelector<HTMLElement>(".tb-bar input");

  const clearSearchAndFilters = () => {
    table.resetColumnFilters(true);
    table.setGlobalFilter("");
    focusAfterRedraw(findSearch);
  };
  const choose = (id: string, isChosen: boolean, withShift: boolean) => {
    setRowsChosen(table, id, isChosen, withShift ? lastTouchedId.current : null);
    lastTouchedId.current = id;
  };
  const chooseNone = () => {
    lastTouchedId.current = null;
    table.resetRowSelection(true);
    focusAfterRedraw(findSearch);
  };

  return (
    <div className="tb" ref={tableRef}>
      <TableToolbar
        table={table}
        columns={columns}
        searchLabel={`Search these ${noun.many}`}
        searchPlaceholder={props.searchPlaceholder}
        sortOrders={props.sortOrders}
        isDense={isDense}
        onDenseChange={setIsDense}
        findSearch={findSearch}
        onClearAll={clearSearchAndFilters}
      />
      {chosen.length > 0 && (
        <section className="bulk" aria-label={`Chosen ${noun.many}`}>
          <span className="num strong" role="status">
            {chosen.length} {nounFor(chosen.length)} chosen
          </span>
          {props.renderActions?.(chosen)}
          <Button kind="quiet" icon="close" onClick={chooseNone}>
            Choose none
          </Button>
        </section>
      )}
      {rowCount > 0 ? (
        <>
          <TableGrid
            table={table}
            columns={columns}
            caption={caption}
            rowName={props.rowName}
            isDense={isDense}
            onChoose={choose}
            onChoosePage={() => {
              lastTouchedId.current = null;
              table.toggleAllPageRowsSelected();
            }}
          />
          <TableEntries table={table} toEntry={props.toEntry} onChoose={choose} />
        </>
      ) : (
        <TableMessage
          title={`No ${noun.many} match`}
          action={<Button onClick={clearSearchAndFilters}>Clear all</Button>}
        >
          Remove a filter, or start again.
        </TableMessage>
      )}
      <div className="tb-foot">
        <span className="num" role="status">
          {rowCount > 0 ? `${firstRow} to ${lastRow} of ${rowCount}` : `No ${noun.many}`}
        </span>
        <div>
          <Select
            label={`${noun.many} on a page`}
            choices={PAGE_SIZES.map((size) => ({ value: size, label: `${size} a page` }))}
            value={pageSize}
            emptyText={`${pageSize} a page`}
            onChange={(size) => table.setPageSize(size)}
            opensUp
          />
          <Pager
            label={`Pages of ${caption.toLowerCase()}`}
            page={pageIndex + 1}
            pageCount={Math.max(1, table.getPageCount())}
            onChange={(page) => table.setPageIndex(page - 1)}
          />
        </div>
      </div>
    </div>
  );
}
