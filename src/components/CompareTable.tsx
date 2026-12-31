import { FactValue } from "./FactList";
import { Icon, type IconName } from "./Icon";
import { Tag } from "./Tag";

interface CompareRow {
  label: string;
  icon: IconName;
  /** One value for each home, in order. Null means that nobody stated it. */
  values: readonly (string | null)[];
  /** The place of the best value, with the word that says why, such as "Lowest". */
  best?: { index: number; label: string };
}

interface CompareTableProps {
  label: string;
  /** Up to four homes. */
  homes: readonly string[];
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
              <th key={home} scope="col">
                {home}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row">
                <span>
                  <Icon name={row.icon} />
                  {row.label}
                </span>
              </th>
              {homes.map((home, index) => (
                <td key={home}>
                  <FactValue value={row.values[index] ?? null} />{" "}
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
