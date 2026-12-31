import type { Ref } from "react";
import { Button } from "../../components/Button";
import { Link } from "../../components/Link";
import { Notice } from "../../components/Notice";
import type { BuildingDetailResponse, BuildingEntityItem } from "../../shared/types";
import { canBeReached, findAgent, findManager, findRecipient, type Recipient } from "../building/contact";
import { formatAddress, formatCapitals } from "../lib/address";
import { ContactLinks } from "./ContactLinks";
import { InquiryComposer } from "./InquiryComposer";

const searchFor = (agent: BuildingEntityItem) =>
  `https://www.google.com/search?${new URLSearchParams({ q: `${agent.displayName} New York apartments` })}`;

/** A manager with only a postal address, or with nothing but a name. */
function UnreachableAgent({ agent }: { agent: BuildingEntityItem }) {
  const isPerson = agent.entityClass === "person";
  return (
    <>
      {agent.businessAddress && (
        <p>
          <span className="note">Mail</span> {formatCapitals(agent.businessAddress)} {agent.businessZip}
        </p>
      )}
      <p className="soft">
        {isPerson
          ? "This looks like a person, not a company, so we show no address or phone number."
          : "We found no public phone number or email for them."}
      </p>
      {!isPerson && <Link href={searchFor(agent)}>Search the web for this company</Link>}
    </>
  );
}

function ContactSource({ sourceUrl, isFromDirectory }: Recipient) {
  if (!sourceUrl) return null;
  return (
    <p className="note">
      <Link href={sourceUrl}>
        {isFromDirectory ? "From a business directory, not the company’s own site" : "Where this contact comes from"}
      </Link>
    </p>
  );
}

function ManagerContact({ detail }: { detail: BuildingDetailResponse }) {
  const manager = findManager(detail);
  if (!manager) return <p className="soft">City records name no manager for this building.</p>;
  const { name, page, phone, email, site } = manager;
  const agent = findAgent(detail);
  return (
    <>
      <p className="manager-name">{page ? <Link href={page}>{name}</Link> : name}</p>
      <ContactLinks leasingPhone={phone} leasingEmail={email} leasingUrl={site} />
      {!canBeReached(manager) && agent && <UnreachableAgent agent={agent} />}
      <ContactSource {...manager} />
    </>
  );
}

/** Whether anybody can be asked about homes that are not listed. */
export function canAskManager(detail: BuildingDetailResponse): boolean {
  const manager = findManager(detail);
  return manager !== null && canBeReached(manager) && !detail.building.isMortgageServicer;
}

interface BuildingContactProps {
  detail: BuildingDetailResponse;
  /** False until the person asks to write, so the homes stay near the top. */
  isWriting: boolean;
  onStartWriting: () => void;
  homeKey: string | null;
  onHomeChange: (listingKey: string | null) => void;
  inquiryRef: Ref<HTMLDivElement>;
}

/** Who runs the building, and a message to whoever answers for the chosen home. */
export function BuildingContact(props: BuildingContactProps) {
  const { detail, isWriting, onStartWriting, homeKey, onHomeChange, inquiryRef } = props;
  const { building, listings } = detail;
  const home = listings.find(({ listingKey }) => listingKey === homeKey) ?? null;
  const recipient = findRecipient(detail, home);
  return (
    <section className="card key-card contact" aria-label="Who to contact">
      <h3>Who runs it</h3>
      {building.isMortgageServicer ? (
        <Notice kind="warn" title="Mortgage/REO Servicer — Not a Leasing Office">
          The company on file looks after a loan on this building. It does not rent out homes.
        </Notice>
      ) : (
        <ManagerContact detail={detail} />
      )}
      {!isWriting && canAskManager(detail) && (
        <Button kind="main" onClick={onStartWriting}>
          Write to them
        </Button>
      )}
      <div ref={inquiryRef} tabIndex={-1}>
        {isWriting && recipient && (
          <InquiryComposer
            address={formatAddress(building.address)}
            recipient={recipient}
            homes={listings}
            home={home}
            onHomeChange={onHomeChange}
          />
        )}
      </div>
    </section>
  );
}
