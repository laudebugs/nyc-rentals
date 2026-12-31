import { Button } from "../Button";
import { Checkbox } from "../Checkbox";
import { keepFocus } from "../focus-after-redraw";
import { Icon } from "../Icon";
import { IconButton } from "../IconButton";
import { usePopup } from "../usePopup";
import type { DataColumn, DataTableModel } from "./table-model";

interface ColumnMenuProps<Row extends object> {
  table: DataTableModel<Row>;
  columns: readonly DataColumn<Row>[];
  isDense: boolean;
  onDenseChange: (isDense: boolean) => void;
}

/** Shows, hides and moves columns. The first column always stays. */
export function ColumnMenu<Row extends object>({ table, columns, isDense, onDenseChange }: ColumnMenuProps<Row>) {
  const { isOpen, toggle, boxProps } = usePopup();
  const [firstId, ...movableIds] = table.state.columnOrder;
  const headerOf = (id: string) => columns.find((column) => column.id === id)?.header ?? id;

  const move = (id: string, step: -1 | 1, button: HTMLButtonElement) => {
    const from = movableIds.indexOf(id);
    const next = movableIds.filter((other) => other !== id);
    next.splice(from + step, 0, id);
    table.setColumnOrder(firstId === undefined ? next : [firstId, ...next]);
    keepFocus(button);
  };
  const reset = () => {
    table.setColumnOrder(columns.map((column) => column.id));
    table.resetColumnVisibility(true);
    table.resetColumnSizing(true);
    onDenseChange(false);
  };

  return (
    <div className="pop tb-columns" {...boxProps}>
      <Button icon="columns" iconAfter="down" aria-haspopup="dialog" aria-expanded={isOpen} onClick={toggle}>
        Columns
      </Button>
      {isOpen && (
        <div className="float right columns-panel" role="dialog" aria-label="Columns">
          <p className="menu-head">Show, and change the order</p>
          {movableIds.map((id, index) => (
            <div key={id} className="column-choice">
              <Checkbox
                look="option"
                label={headerOf(id)}
                checked={table.getColumn(id)?.getIsVisible() ?? false}
                onChange={() => table.getColumn(id)?.toggleVisibility()}
              />
              <IconButton
                kind="quiet"
                icon="sort-up"
                label={`Move ${headerOf(id)} left`}
                disabled={index === 0}
                onClick={(event) => move(id, -1, event.currentTarget)}
              />
              <IconButton
                kind="quiet"
                icon="sort-down"
                label={`Move ${headerOf(id)} right`}
                disabled={index === movableIds.length - 1}
                onClick={(event) => move(id, 1, event.currentTarget)}
              />
            </div>
          ))}
          <hr className="rule" />
          <Checkbox look="option" label="Tighter rows" checked={isDense} onChange={onDenseChange} />
          <button type="button" className="opt" onClick={reset}>
            <Icon name="undo" />
            <span className="grow">Back to the first layout</span>
          </button>
        </div>
      )}
    </div>
  );
}
