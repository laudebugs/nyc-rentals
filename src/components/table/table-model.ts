import {
  columnFacetingFeature,
  columnFilteringFeature,
  columnOrderingFeature,
  columnPinningFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createColumnHelper,
  createFacetedRowModel,
  createFacetedUniqueValues,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_includesString,
  globalFilteringFeature,
  type ReactTable,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { useMemo } from "react";

export type CellValue = string | number;

export interface DataColumn<Row> {
  id: string;
  header: string;
  /** In pixels, before the person drags the edge. */
  width: number;
  /** Undefined when nobody gave the value. It then says "Not stated", and sorts last in both directions. */
  read: (row: Row) => CellValue | undefined;
  show?: (value: CellValue, row: Row) => string;
  /** Turns the cell into a link. */
  href?: (row: Row) => string;
  align?: "start" | "end";
  /** `choices` offers every value in the rows, `rent` a lowest and a highest one. */
  filter?: "choices" | "rent";
  /** The words of a filter that is not in use, such as "Any area". */
  noFilterText?: string;
  /** What the search looks through. A column without it is left out of the search. */
  searchText?: (row: Row) => string | undefined;
}

export type AmountRange = readonly [low: number | null, high: number | null];

export interface SortOrder {
  label: string;
  columnId: string;
  isDescending: boolean;
}

const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  columnFacetingFeature,
  columnVisibilityFeature,
  columnOrderingFeature,
  columnPinningFeature,
  columnSizingFeature,
  rowSortingFeature,
  rowSelectionFeature,
  rowPaginationFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  facetedRowModel: createFacetedRowModel(),
  facetedUniqueValues: createFacetedUniqueValues(),
  filterFns: { includesString: filterFn_includesString },
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic },
});

export type DataTableModel<Row extends object> = ReactTable<typeof features, Row>;

const NARROWEST_COLUMN = 84;
const WIDEST_COLUMN = 460;
export const CHECK_COLUMN_WIDTH = 46;

/** Keeps a row whose value is one of the chosen ones. */
function isOneOf(row: { getValue: (id: string) => unknown }, id: string, chosen: readonly unknown[]): boolean {
  return chosen.includes(row.getValue(id));
}

/** Keeps a row inside the range. A row without a value is in no range. */
function isInRange(row: { getValue: (id: string) => unknown }, id: string, [low, high]: AmountRange): boolean {
  const value = row.getValue(id);
  if (typeof value !== "number") return false;
  return (low === null || value >= low) && (high === null || value <= high);
}

interface DataTableModelOptions<Row> {
  rows: readonly Row[];
  /** The first column stays in place while the others scroll, and cannot be hidden. */
  columns: readonly DataColumn<Row>[];
  rowId: (row: Row) => string;
  firstSort?: SortOrder;
  pageSize: number;
}

/** The state of the table: what is searched, filtered, sorted, chosen, shown and how wide. */
export function useDataTable<Row extends object>(options: DataTableModelOptions<Row>): DataTableModel<Row> {
  const { rows, columns, rowId, firstSort, pageSize } = options;
  // TanStack Table starts over whenever the columns or rows are new objects.
  const data = useMemo(() => [...rows], [rows]);
  const tableColumns = useMemo(() => {
    const helper = createColumnHelper<typeof features, Row>();
    // A number, or a column with `show`, holds a raw value such as an amount or a day, which compares as it is.
    const holdsRawValue = (column: DataColumn<Row>) => column.align === "end" || column.show !== undefined;
    return helper.columns(
      columns.map((column, index) =>
        helper.accessor((row: Row) => column.read(row), {
          id: column.id,
          header: column.header,
          size: column.width,
          minSize: NARROWEST_COLUMN,
          maxSize: WIDEST_COLUMN,
          sortUndefined: "last",
          sortDescFirst: false,
          sortFn: holdsRawValue(column) ? "basic" : "alphanumeric",
          enableHiding: index > 0,
          filterFn: column.filter === "rent" ? isInRange : isOneOf,
        }),
      ),
    );
  }, [columns]);
  const searchable = useMemo(() => new Map(columns.map((column) => [column.id, column.searchText])), [columns]);
  const pinnedId = columns[0]?.id;

  return useTable({
    features,
    data,
    columns: tableColumns,
    getRowId: rowId,
    // Shift adds a second column to the order.
    isMultiSortEvent: (event) => event instanceof Object && "shiftKey" in event && event.shiftKey === true,
    getColumnCanGlobalFilter: (column) => searchable.get(column.id) !== undefined,
    globalFilterFn: (row, columnId, words: string) => {
      const text = searchable.get(columnId)?.(row.original) ?? "";
      return text.toLowerCase().includes(words.trim().toLowerCase());
    },
    initialState: {
      sorting: firstSort ? [{ id: firstSort.columnId, desc: firstSort.isDescending }] : [],
      pagination: { pageIndex: 0, pageSize },
      columnPinning: { start: pinnedId ? [pinnedId] : [], end: [] },
      columnOrder: columns.map((column) => column.id),
      columnFilters: [],
      globalFilter: "",
      rowSelection: {},
    },
  });
}

/** Only rows that the filters still show count as chosen, so no action touches one out of sight. */
export function getChosenRows<Row extends object>(table: DataTableModel<Row>): Row[] {
  return table
    .getFilteredRowModel()
    .rows.filter((row) => row.getIsSelected())
    .map((row) => row.original);
}

export function setColumnWidth<Row extends object>(table: DataTableModel<Row>, id: string, wanted: number): void {
  const width = Math.max(NARROWEST_COLUMN, Math.min(WIDEST_COLUMN, wanted));
  table.setColumnSizing((widths) => ({ ...widths, [id]: width }));
}

/**
 * Chooses a row, or lets it go. With `fromId`, every row from that one to this one gets the same state,
 * across pages and in the order shown.
 */
export function setRowsChosen<Row extends object>(
  table: DataTableModel<Row>,
  id: string,
  isChosen: boolean,
  fromId: string | null,
): void {
  const ids = table.getSortedRowModel().rows.map((row) => row.id);
  const to = ids.indexOf(id);
  const from = fromId === null ? -1 : ids.indexOf(fromId);
  const range = from < 0 ? [id] : ids.slice(Math.min(from, to), Math.max(from, to) + 1);
  table.setRowSelection((old) => {
    const next = { ...old };
    for (const rowId of range) {
      if (isChosen) next[rowId] = true;
      else delete next[rowId];
    }
    return next;
  });
}

export const UNKNOWN_VALUE = "Not stated";

export function showValue<Row>(column: DataColumn<Row>, row: Row): string | null {
  const value = column.read(row);
  if (value === undefined) return null;
  return column.show ? column.show(value, row) : String(value);
}
