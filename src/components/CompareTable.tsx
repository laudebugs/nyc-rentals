import type { ReactNode } from "react";
import { FactValue } from "./FactList";
import { Icon, type IconName } from "./Icon";
import { Tag } from "./Tag";

interface CompareRow {
  label: string;
  icon?: IconName;
  /** One value for each home, in order. Null means that nobody stated it. */
  values: readonly ReactNode[];
  /** The place of the best value, with the word that says why, such as "Lowest". */
  best?: { index: number; label: string };
}

interface ComparedColumn {
  id: string;
  heading: ReactNode;
}

interface CompareTableProps {
  label: string;
  /** Up to four homes. */
  homes: readonly ComparedColumn[];
  rows: readonly CompareRow[];
}

export function CompareTable({ label, homes, rows }: CompareTableProps) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a part that scrolls sideways must be reachable by keyboard.
    <section className="compare" aria-label={label} tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr">Fact</span>
            </th>
            {homes.map((home) => (
              <th key={home.id} scope="col">
                {home.heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row">
                <span>
                  {row.icon && <Icon name={row.icon} />}
                  {row.label}
                </span>
              </th>
              {homes.map((home, index) => (
                <td key={home.id}>
                  {row.values[index] ?? <FactValue value={null} />}{" "}
                  {row.best?.index === index && <Tag kind="accent">{row.best.label}</Tag>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
