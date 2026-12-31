import { type CSSProperties, type PointerEvent, useEffect, useRef } from "react";
import { Checkbox } from "../Checkbox";
import { Icon, type IconName } from "../Icon";
import { Link } from "../Link";
import {
  CHECK_WIDTH,
  type DataColumn,
  type DataTableModel,
  setColumnWidth,
  showValue,
  UNKNOWN_VALUE,
} from "./table-model";

/** Pixels for each press of Alt and an arrow key. */
const WIDTH_STEP = 16;
const WIDTH_STEP_BY_KEY: Record<string, number> = { ArrowLeft: -WIDTH_STEP, ArrowRight: WIDTH_STEP };

export interface TableGridProps<Row extends object> {
  table: DataTableModel<Row>;
  columns: readonly DataColumn<Row>[];
  caption: string;
  rowName: (row: Row) => string;
  isDense: boolean;
  onChoose: (id: string, isChosen: boolean, withShift: boolean) => void;
  onChoosePage: () => void;
}

/** The table on a wide screen. The check boxes and the first column stay in place while the rest scrolls. */
export function TableGrid<Row extends object>(props: TableGridProps<Row>) {
  const { table, columns, caption } = props;
  const visible = table.getVisibleLeafColumns();
  const columnById = new Map(columns.map((column) => [column.id, column]));
  const pinnedStyle: CSSProperties = { left: CHECK_WIDTH };
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a part that scrolls sideways must be reachable by keyboard.
    <section className="tb-scroll" tabIndex={0} aria-label={`${caption}, scrolls sideways`}>
      <table
        className="grid"
        data-dense={props.isDense}
        aria-label={caption}
        style={{ width: CHECK_WIDTH + table.getTotalSize() }}
      >
        <colgroup>
          <col style={{ width: CHECK_WIDTH }} />
          {visible.map((column) => (
            <col key={column.id} style={{ width: column.getSize() }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="pin" style={{ left: 0 }}>
              <Checkbox
                look="row"
                label="Choose every row on this page"
                checked={table.getIsAllPageRowsSelected()}
                isMixed={!table.getIsAllPageRowsSelected() && table.getIsSomePageRowsSelected()}
                onChange={props.onChoosePage}
              />
            </th>
            {visible.map((column, index) => (
              <HeaderCell key={column.id} table={table} column={columnById.get(column.id)} isPinned={index === 0} />
            ))}
          </tr>
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id} data-chosen={row.getIsSelected()}>
              <td className="pin tight" style={{ left: 0 }}>
                <Checkbox
                  look="row"
                  label={`Choose ${props.rowName(row.original)}`}
                  checked={row.getIsSelected()}
                  onChange={(isChosen, withShift) => props.onChoose(row.id, isChosen, withShift)}
                />
              </td>
              {visible.map(({ id }, index) => {
                const column = columnById.get(id);
                return (
                  column && (
                    <BodyCell
                      key={id}
                      column={column}
                      row={row.original}
                      pinnedStyle={index === 0 ? pinnedStyle : undefined}
                    />
                  )
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

interface BodyCellProps<Row> {
  column: DataColumn<Row>;
  row: Row;
  pinnedStyle: CSSProperties | undefined;
}

function BodyCell<Row>({ column, row, pinnedStyle }: BodyCellProps<Row>) {
  const text = showValue(column, row);
  const classes = [
    pinnedStyle ? "pin edge strong" : "",
    column.align === "end" ? "end" : "",
    text === null ? "soft" : "",
  ].join(" ");
  const words = text ?? UNKNOWN_VALUE;
  return (
    <td className={classes} style={pinnedStyle} title={words}>
      {column.href ? <Link href={column.href(row)}>{words}</Link> : words}
    </td>
  );
}

const ARIA_SORT = { asc: "ascending", desc: "descending" } as const;
const SORT_ICON: Record<"asc" | "desc", IconName> = { asc: "sort-up", desc: "sort-down" };

interface HeaderCellProps<Row extends object> {
  table: DataTableModel<Row>;
  column: DataColumn<Row> | undefined;
  isPinned: boolean;
}

function HeaderCell<Row extends object>({ table, column, isPinned }: HeaderCellProps<Row>) {
  const model = column && table.getColumn(column.id);
  const stopDragging = useRef<(() => void) | null>(null);
  // A drag must not outlive its column.
  useEffect(() => () => stopDragging.current?.(), []);
  if (!column || !model) return null;

  const sorted = model.getIsSorted();
  const startDragging = (event: PointerEvent) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = model.getSize();
    const listeners = new AbortController();
    stopDragging.current = () => listeners.abort();
    const { signal } = listeners;
    const onMove = (move: globalThis.PointerEvent) =>
      setColumnWidth(table, column.id, startWidth + move.clientX - startX);
    window.addEventListener("pointermove", onMove, { signal });
    window.addEventListener("pointerup", () => listeners.abort(), { signal });
    window.addEventListener("pointercancel", () => listeners.abort(), { signal });
  };
  const classes = `${isPinned ? "pin edge" : ""} ${column.align === "end" ? "end" : ""}`;
  return (
    <th
      scope="col"
      className={classes}
      style={isPinned ? { left: CHECK_WIDTH } : undefined}
      aria-sort={sorted ? ARIA_SORT[sorted] : undefined}
    >
      <button
        type="button"
        className="th"
        onClick={(event) => model.toggleSorting(undefined, event.shiftKey)}
        onKeyDown={(event) => {
          const step = event.altKey ? WIDTH_STEP_BY_KEY[event.key] : undefined;
          if (!step) return;
          event.preventDefault();
          setColumnWidth(table, column.id, model.getSize() + step);
        }}
      >
        <span>{column.header}</span>
        <Icon name={sorted ? SORT_ICON[sorted] : "sort"} />
        {sorted && table.state.sorting.length > 1 && <span className="note num">{model.getSortIndex() + 1}</span>}
      </button>
      <span className="grip" aria-hidden="true" onPointerDown={startDragging} />
    </th>
  );
}
