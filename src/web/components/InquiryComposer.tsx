import { useId, useState } from "react";
import { Button } from "../../components/Button";
import { CopyButton } from "../../components/CopyButton";
import { Link } from "../../components/Link";
import { NoteField } from "../../components/NoteField";
import { Select } from "../../components/Select";
import { TextField } from "../../components/TextField";
import { formatMonth } from "../../lib/days";
import type { BuildingListingItem } from "../../shared/types";
import type { Recipient } from "../building/contact";
import { describeHome, mailtoHref, moveInMonths, writeMessage, writeSubject } from "../building/inquiry";
import { formatBeds } from "../explorer/search";
import { phoneHref } from "../lib/phone";

const ANY_HOME = "any";
const ANY_SIZE = -1;
const SIZES = [
  { value: ANY_SIZE, label: "Any size" },
  ...[0, 1, 2, 3, 4].map((beds) => ({ value: beds, label: formatBeds(beds) })),
];
/** Some email apps cut a longer link off. */
const MOST_CHARACTERS = 1500;

interface InquiryComposerProps {
  address: string;
  recipient: Recipient;
  homes: readonly BuildingListingItem[];
  /** The home that the question is about. Null asks about any home that opens. */
  home: BuildingListingItem | null;
  onHomeChange: (listingKey: string | null) => void;
}

/** Writes a message that the person sends from their own email or phone. The app never sends anything itself. */
export function InquiryComposer({ address, recipient, homes, home, onHomeChange }: InquiryComposerProps) {
  const headingId = useId();
  const [months] = useState(() => moveInMonths(new Date().toISOString().slice(0, 10)));
  const [moveIn, setMoveIn] = useState(months[0] ?? "");
  const [beds, setBeds] = useState(ANY_SIZE);
  const [name, setName] = useState("");
  /** The person's own wording. Null follows the choices above it. */
  const [ownWords, setOwnWords] = useState<string | null>(null);

  const inquiry = { address, home, beds: beds === ANY_SIZE ? null : beds, moveIn, name };
  const message = ownWords ?? writeMessage(inquiry);
  const { email, phone, site } = recipient;
  return (
    <section className="inquiry" aria-labelledby={headingId}>
      <h4 id={headingId}>Write to {recipient.name}</h4>
      <div className="inquiry-fields">
        {homes.length > 0 && (
          <Select
            label="About"
            hasVisibleLabel
            value={home?.listingKey ?? ANY_HOME}
            choices={[
              { value: ANY_HOME, label: "Any home that opens" },
              ...homes.map((listed) => ({ value: listed.listingKey, label: describeHome(listed) })),
            ]}
            onChange={(key) => onHomeChange(key === ANY_HOME ? null : key)}
          />
        )}
        {!home && <Select label="Size" hasVisibleLabel value={beds} choices={SIZES} onChange={setBeds} />}
        <Select
          label="Move in"
          hasVisibleLabel
          value={moveIn}
          choices={months.map((month) => ({ value: month, label: formatMonth(month) }))}
          onChange={setMoveIn}
        />
        <TextField label="Your name" value={name} onChange={setName} autoComplete="name" />
      </div>
      <NoteField label="Message" value={message} onChange={setOwnWords} mostCharacters={MOST_CHARACTERS} />
      {ownWords !== null && (
        <Button kind="text" onClick={() => setOwnWords(null)}>
          Go back to the suggested words
        </Button>
      )}
      <div className="actions">
        {email && (
          <Link className="btn main" href={mailtoHref(email, writeSubject(inquiry), message)}>
            Write the email
          </Link>
        )}
        {phone && (
          <Link className={email ? "btn line" : "btn main"} href={phoneHref(phone)}>
            Call
          </Link>
        )}
        <CopyButton text={message}>Copy message</CopyButton>
        {home && site && <Link href={site}>See the listing</Link>}
      </div>
      <p className="note">You send this yourself. If copying fails, select the message and copy it by hand.</p>
    </section>
  );
}
