import { formatDay } from "../lib/days";
import { Link } from "./Link";

/** Goes under every fact that comes from a record. `source` follows "From", such as "the city's building records". */
export function SourceLine({ source, date, href }: { source: string; date: string; href: string }) {
  return (
    <p className="note">
      From {source}, {formatDay(date)}. <Link href={href}>See the record</Link>
    </p>
  );
}
