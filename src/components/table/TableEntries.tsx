import { Checkbox } from "../Checkbox";
import { Link } from "../Link";
import type { DataTableModel } from "./table-model";

/** What a row says on a phone. */
export interface TableEntry {
  title: string;
  href: string;
  notes: readonly string[];
  figure: string;
  figureNote: string;
}

interface TableEntriesProps<Row extends object> {
  table: DataTableModel<Row>;
  toEntry: (row: Row) => TableEntry;
  onChoose: (id: string, isChosen: boolean, withShift: boolean) => void;
}

/** The rows as short entries, on a phone. */
export function TableEntries<Row extends object>({ table, toEntry, onChoose }: TableEntriesProps<Row>) {
  return (
    <ul className="entries">
      {table.getRowModel().rows.map((row) => {
        const entry = toEntry(row.original);
        return (
          <li key={row.id} className="entry">
            <Checkbox
              look="row"
              label={`Choose ${entry.title}`}
              checked={row.getIsSelected()}
              onChange={(isChosen, withShift) => onChoose(row.id, isChosen, withShift)}
            />
            <span>
              <Link href={entry.href}>{entry.title}</Link>
              {entry.notes.map((note) => (
                <span key={note} className="note">
                  {note}
                </span>
              ))}
            </span>
            <span>
              <span className="num figure">{entry.figure}</span>
              <span className="note">{entry.figureNote}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
