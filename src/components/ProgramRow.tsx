import { Link } from "./Link";
import { Tag } from "./Tag";

interface ProgramRowProps {
  name: string;
  href: string;
  address: string;
  /** Such as "29 homes, 1 and 2 beds". */
  homes: string;
  rents: string;
  isOpen: boolean;
}

/** A building with affordable homes, and whether people can apply now. */
export function ProgramRow({ name, href, address, homes, rents, isOpen }: ProgramRowProps) {
  return (
    <Link href={href} className="row program">
      <span>
        <span className="name">{name}</span>
        <span className="note">
          {address}. {homes}
        </span>
      </span>
      <span>
        <span className="strong num">{rents}</span>
        <Tag kind={isOpen ? "ok" : "plain"}>{isOpen ? "Open now" : "Waiting list only"}</Tag>
      </span>
    </Link>
  );
}
