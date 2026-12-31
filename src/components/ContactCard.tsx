import type { ReactNode } from "react";
import { formatDay } from "../lib/days";
import { readLink } from "../lib/links";
import { CopyButton } from "./CopyButton";
import { Link } from "./Link";

interface ContactCardProps {
  company: string;
  /** As people write it, such as "312-474-1300". */
  phone: string;
  /** What the number reaches, such as "Company line". */
  phoneNote: string;
  checkedOn: string;
  sourceHref: string;
  /** The main action, such as "Write to them". */
  children?: ReactNode;
}

/** The one contact to use for a home, with where it came from. */
export function ContactCard({ company, phone, phoneNote, checkedOn, sourceHref, children }: ContactCardProps) {
  const phoneHref = readLink(phone);
  return (
    <section className="card key-card contact" aria-label={`Who to contact: ${company}`}>
      <p className="note">Who to contact</p>
      <h3>{company}</h3>
      <p className="num phone">
        {phoneHref ? (
          <Link className="plain" href={phoneHref}>
            {phone}
          </Link>
        ) : (
          phone
        )}
      </p>
      <p className="note">
        {phoneNote}. Checked {formatDay(checkedOn)}. <Link href={sourceHref}>See the source</Link>
      </p>
      <div className="actions">
        {children}
        <CopyButton text={phone}>Copy number</CopyButton>
      </div>
    </section>
  );
}
