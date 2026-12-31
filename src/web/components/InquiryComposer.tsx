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
import { describeHome, mailtoHref, moveInMonths, smsHref, writeMessage, writeSubject } from "../building/inquiry";
import { formatBeds } from "../explorer/search";
import { phoneHref } from "../lib/phone";
import { todayInNewYork } from "../lib/today";

const ANY_HOME = "any";
const ANY_SIZE = -1;
const SIZES = [
  { value: ANY_SIZE, label: "Any size" },
  ...[0, 1, 2, 3, 4].map((beds) => ({ value: beds, label: formatBeds(beds) })),
];
/** The message travels inside a link, and some email apps cut a long one off. */
const MOST_CHARACTERS = 1500;

interface InquiryComposerProps {
  address: string;
  recipient: Recipient;
  homes: readonly BuildingListingItem[];
  /** The home that the question is about. Null asks about any home that opens. */
  home: BuildingListingItem | null;
  /** False when nobody is known to ask about a home that is not listed. */
  canAskManager: boolean;
  onHomeChange: (listingKey: string | null) => void;
}

interface InquiryActionsProps {
  recipient: Recipient;
  subject: string;
  message: string;
  siteWords: string;
}

/** The ways to send the message. Without an address or number, it goes through the page that lists the home. */
function InquiryActions({ recipient: { email, phone, site }, subject, message, siteWords }: InquiryActionsProps) {
  const hasOnlySite = !email && !phone;
  return (
    <>
      {hasOnlySite && <p>We have no email or number for them. Copy the message, then paste it on their page.</p>}
      <div className="actions">
        {email && (
          <Link className="btn main" href={mailtoHref(email, subject, message)}>
            Write the email
          </Link>
        )}
        {phone && (
          <Link className={email ? "btn line" : "btn main"} href={smsHref(phoneHref(phone), message)}>
            Text it
          </Link>
        )}
        <CopyButton text={message}>Copy message</CopyButton>
        {phone && <Link href={phoneHref(phone)}>Call</Link>}
        {site && <Link href={site}>{siteWords}</Link>}
      </div>
      <p className="note">You send this yourself. If copying fails, select the message and copy it by hand.</p>
    </>
  );
}

/** Writes a message that the person sends from their own email or phone. The app never sends anything itself. */
export function InquiryComposer(props: InquiryComposerProps) {
  const { address, recipient, homes, home, canAskManager, onHomeChange } = props;
  const headingId = useId();
  const [months] = useState(() => moveInMonths(todayInNewYork()));
  const [moveIn, setMoveIn] = useState(months[0] ?? "");
  const [beds, setBeds] = useState(ANY_SIZE);
  const [name, setName] = useState("");
  /** The person's own wording for each home, so words about one home never go to the lister of another. */
  const [ownWordsByHome, setOwnWordsByHome] = useState<Readonly<Record<string, string | null>>>({});
  const homeKey = home?.listingKey ?? ANY_HOME;
  const ownWords = ownWordsByHome[homeKey] ?? null;
  const setOwnWords = (words: string | null) => setOwnWordsByHome((last) => ({ ...last, [homeKey]: words }));

  const inquiry = { address, home, beds: beds === ANY_SIZE ? null : beds, moveIn, name };
  const message = ownWords ?? writeMessage(inquiry);
  return (
    <section className="inquiry" aria-labelledby={headingId}>
      <h4 id={headingId}>Write to {recipient.name}</h4>
      <div className="inquiry-fields">
        {homes.length > 0 && (
          <Select
            label="About"
            hasVisibleLabel
            className="inquiry-home"
            value={homeKey}
            choices={[
              ...(canAskManager ? [{ value: ANY_HOME, label: "Any home that opens" }] : []),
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
      <InquiryActions
        recipient={recipient}
        subject={writeSubject(inquiry)}
        message={message}
        siteWords={home ? "Open the listing" : "Open the leasing site"}
      />
    </section>
  );
}
