import { type RefObject, useCallback, useState } from "react";
import { Button } from "../Button";
import { Count } from "../Count";
import { type FilterToken, FilterTokens } from "../FilterTokens";
import { focusNext } from "../focus-next";
import { MultiSelect } from "../MultiSelect";
import { SearchBox } from "../SearchBox";
import { Select } from "../Select";
import { useApplyAfterPause } from "../useApplyAfterPause";
import { ColumnMenu } from "./ColumnMenu";
import { RentFilter, rangeText } from "./RentFilter";
import type { AmountRange, CellValue, DataColumn, DataTableModel, SortOrder } from "./table-model";

interface TableToolbarProps<Row extends object> {
  table: DataTableModel<Row>;
  columns: readonly DataColumn<Row>[];
  searchLabel: string;
  searchPlaceholder: string;
  /** Named orders, for a phone, where there are no column headers. */
  sortOrders: readonly SortOrder[];
  isDense: boolean;
  onDenseChange: (isDense: boolean) => void;
  tableRef: RefObject<HTMLDivElement | null>;
}

const NO_RANGE: AmountRange = [null, null];
const DEFAULT_NO_FILTER = "Any";

/** Reads the filter's value back from TanStack Table, which keeps it as unknown. */
function chosenValues<Row extends object>(table: DataTableModel<Row>, id: string): CellValue[] {
  const value = table.getColumn(id)?.getFilterValue();
  return Array.isArray(value) ? (value as CellValue[]) : [];
}
function chosenRange<Row extends object>(table: DataTableModel<Row>, id: string): AmountRange {
  const value = table.getColumn(id)?.getFilterValue();
  return Array.isArray(value) ? (value as unknown as AmountRange) : NO_RANGE;
}

export function clearFilters<Row extends object>(table: DataTableModel<Row>): void {
  table.resetColumnFilters(true);
  table.setGlobalFilter("");
}

function activeTokens<Row extends object>(
  table: DataTableModel<Row>,
  columns: readonly DataColumn<Row>[],
): FilterToken[] {
  return table.state.columnFilters.flatMap(({ id }) => {
    const column = columns.find((candidate) => candidate.id === id);
    const setFilter = (value: CellValue[] | undefined) => table.getColumn(id)?.setFilterValue(value);
    if (column?.filter === "rent") {
      const label = rangeText(chosenRange(table, id), DEFAULT_NO_FILTER);
      return [{ id, label, onRemove: () => setFilter(undefined) }];
    }
    const chosen = chosenValues(table, id);
    return chosen.map((value) => ({
      id: `${id}-${value}`,
      label: valueText(table, column, value),
      onRemove: () => {
        const left = chosen.filter((other) => other !== value);
        setFilter(left.length > 0 ? left : undefined);
      },
    }));
  });
}

/** The words of a value, taken from the first row that has it. */
function valueText<Row extends object>(
  table: DataTableModel<Row>,
  column: DataColumn<Row> | undefined,
  value: CellValue,
): string {
  const row = table.getCoreRowModel().rows.find((candidate) => column?.read(candidate.original) === value);
  return row && column?.show ? column.show(value, row.original) : String(value);
}

/** The search, the filters and the column menu. Everything acts at once. */
export function TableToolbar<Row extends object>(props: TableToolbarProps<Row>) {
  const { table, columns, sortOrders, tableRef } = props;
  const [showsFilters, setShowsFilters] = useState(false);
  const tokens = activeTokens(table, columns);
  const findSearch = () => tableRef.current?.querySelector<HTMLElement>(".tb-bar input");
  const { sorting } = table.state;
  const [only] = sorting;
  const orderIndex = sortOrders.findIndex(
    (order) => sorting.length === 1 && only?.id === order.columnId && only.desc === order.isDescending,
  );
  return (
    <>
      <div className="tb-bar">
        <TableSearch
          label={props.searchLabel}
          placeholder={props.searchPlaceholder}
          words={table.state.globalFilter ?? ""}
          onSearch={(words) => table.setGlobalFilter(words)}
        />
        <Button
          className="phone-only"
          icon="filter"
          aria-expanded={showsFilters}
          onClick={() => setShowsFilters(!showsFilters)}
        >
          Filters
          {tokens.length > 0 && <Count value={tokens.length} />}
        </Button>
        <Select
          className="phone-only order"
          label="Order"
          choices={sortOrders.map((order, index) => ({ value: index, label: order.label }))}
          value={orderIndex < 0 ? null : orderIndex}
          emptyText="Your own order"
          onChange={(index) => {
            const order = sortOrders[index];
            if (order) table.setSorting([{ id: order.columnId, desc: order.isDescending }]);
          }}
        />
        <div className={showsFilters ? "tb-filters shown" : "tb-filters"}>
          {columns.map((column) => column.filter && <ColumnFilter key={column.id} table={table} column={column} />)}
        </div>
        <ColumnMenu table={table} columns={columns} isDense={props.isDense} onDenseChange={props.onDenseChange} />
      </div>
      {tokens.length > 0 && (
        <FilterTokens className="tb-chips" tokens={tokens} findNextFocus={findSearch}>
          <Button
            kind="text"
            onClick={() => {
              clearFilters(table);
              focusNext(findSearch);
            }}
          >
            Clear all
          </Button>
        </FilterTokens>
      )}
    </>
  );
}

interface TableSearchProps {
  label: string;
  placeholder: string;
  /** The words that the rows are searched for now. */
  words: string;
  onSearch: (words: string) => void;
}

function TableSearch({ label, placeholder, words, onSearch }: TableSearchProps) {
  // The words as typed, until the search has them.
  const [typed, setTyped] = useState<string | null>(null);
  const { applyLater, flush } = useApplyAfterPause((newWords: string) => {
    onSearch(newWords);
    setTyped(null);
  });
  return (
    <SearchBox
      frameClass="search"
      aria-label={label}
      placeholder={placeholder}
      value={typed ?? words}
      onChange={(newWords) => {
        setTyped(newWords);
        applyLater(newWords);
        if (newWords === "") flush();
      }}
      onBlur={flush}
    />
  );
}

function ColumnFilter<Row extends object>({ table, column }: { table: DataTableModel<Row>; column: DataColumn<Row> }) {
  const { id, header, noFilterText = DEFAULT_NO_FILTER } = column;
  const setRange = useCallback(
    ([low, high]: AmountRange) =>
      table.getColumn(id)?.setFilterValue(low === null && high === null ? undefined : [low, high]),
    [table, id],
  );
  if (column.filter === "rent") {
    return <RentFilter label={header} value={chosenRange(table, id)} onChange={setRange} noFilterText={noFilterText} />;
  }
  const allValues = new Set(table.getCoreRowModel().rows.map((row) => column.read(row.original)));
  const counts = table.getColumn(id)?.getFacetedUniqueValues();
  const choices = [...allValues]
    .filter((value) => value !== undefined)
    .sort((a, b) => (a > b ? 1 : -1))
    .map((value) => ({
      value,
      label: valueText(table, column, value),
      note: String(counts?.get(value) ?? 0),
    }));
  return (
    <MultiSelect
      label={header}
      choices={choices}
      values={chosenValues(table, id)}
      emptyText={noFilterText}
      onChange={(values) => table.getColumn(id)?.setFilterValue(values.length > 0 ? values : undefined)}
      listMinWidth={220}
    />
  );
}
