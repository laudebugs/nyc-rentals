import type { Ref } from "react";
import { Button } from "../../components/Button";
import { Link } from "../../components/Link";
import { Notice } from "../../components/Notice";
import type { BuildingDetailResponse, BuildingEntityItem } from "../../shared/types";
import {
  canAskManager,
  canBeReached,
  findAgent,
  findManager,
  findRecipient,
  type Recipient,
} from "../building/contact";
import { isPublicHousing } from "../building/facts";
import { formatAddress, formatCapitals } from "../lib/address";
import { ContactLinks } from "./ContactLinks";
import { InquiryComposer } from "./InquiryComposer";

const HOUSING_AUTHORITY_PAGE = "https://www.nyc.gov/site/nycha/eligibility/apply.page";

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
  const nameOnFile = agent && formatCapitals(agent.displayName);
  const [, ...otherPortals] = detail.leasingPortals;
  return (
    <>
      <p className="manager-name">{page ? <Link href={page}>{name}</Link> : name}</p>
      {nameOnFile && nameOnFile !== name && <p className="note">In city records: {nameOnFile}</p>}
      <ContactLinks leasingPhone={phone} leasingEmail={email} leasingUrl={site} />
      {otherPortals.map(({ portalUrl }) => (
        <Link key={portalUrl} href={portalUrl}>
          Another leasing page
        </Link>
      ))}
      {!canBeReached(manager) && agent && <UnreachableAgent agent={agent} />}
      <ContactSource {...manager} />
    </>
  );
}

/** Public housing has one landlord, and its own way to apply. */
function HousingAuthority() {
  return (
    <>
      <p className="manager-name">NYC Housing Authority</p>
      <p>Rent here follows your income, and the Housing Authority keeps a waiting list.</p>
      <Link className="btn main" href={HOUSING_AUTHORITY_PAGE}>
        How to apply
      </Link>
    </>
  );
}

function ServicerWarning({ detail }: { detail: BuildingDetailResponse }) {
  const owner = detail.entities.find(({ role, entityClass }) => role === "owner" && entityClass !== "person");
  return (
    <Notice kind="warn" title="Mortgage/REO Servicer — Not a Leasing Office">
      The company on file looks after a loan on this building, and we do not know who rents out its homes.
      {owner && ` City records name ${formatCapitals(owner.displayName)} as the owner.`}
    </Notice>
  );
}

function WhoRunsIt({ detail }: { detail: BuildingDetailResponse }) {
  if (detail.building.isMortgageServicer) return <ServicerWarning detail={detail} />;
  return isPublicHousing(detail) ? <HousingAuthority /> : <ManagerContact detail={detail} />;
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
      <WhoRunsIt detail={detail} />
      {(!isWriting || !recipient) && canAskManager(detail) && (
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
            canAskManager={canAskManager(detail)}
            onHomeChange={onHomeChange}
          />
        )}
      </div>
    </section>
  );
}
