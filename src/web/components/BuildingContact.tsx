import { Button } from "../../components/Button";
import { Link } from "../../components/Link";
import type { BuildingDetailResponse } from "../../shared/types";
import { formatCapitals } from "../lib/address";
import { useJson } from "../lib/useJson";
import { ContactLinks } from "./ContactLinks";

type Contact = Parameters<typeof ContactLinks>[0];

interface NamedContact {
  name: string;
  /** The manager's page in this app, for a firm whose policies we know. */
  page: string | null;
  contact: Contact;
}

/** The manager with a leasing contact, or the registered agent when only that is known. */
function readContact({ applicationPolicy, entities, leasingPortals }: BuildingDetailResponse): NamedContact | null {
  const [portal] = leasingPortals;
  if (applicationPolicy) {
    return {
      name: applicationPolicy.entityName,
      page: `/managers/${applicationPolicy.slug}`,
      // The building's own leasing page says more than the firm's.
      contact: { ...applicationPolicy, leasingUrl: portal?.portalUrl ?? applicationPolicy.leasingUrl },
    };
  }
  const agents = entities.filter(({ role, isMortgageServicer }) => role === "agent" && !isMortgageServicer);
  const agent = agents.find(({ businessPhone, businessEmail }) => businessPhone || businessEmail) ?? agents[0];
  if (!agent && !portal) return null;
  return {
    name: formatCapitals(agent?.displayName ?? portal?.firmName ?? "Leasing office"),
    page: null,
    contact: {
      leasingPhone: agent?.businessPhone ?? null,
      leasingEmail: agent?.businessEmail ?? null,
      leasingUrl: portal?.portalUrl ?? agent?.applyUrl ?? agent?.website ?? null,
    },
  };
}

/** Who to call about a building. */
export function BuildingContact({ bbl }: { bbl: string }) {
  const { data, isLoading, hasFailed, retry } = useJson<BuildingDetailResponse>(`/api/buildings/${bbl}`);
  if (hasFailed) {
    return (
      <p className="building-contact">
        The contact did not load.{" "}
        <Button kind="text" onClick={retry}>
          Load it again
        </Button>
      </p>
    );
  }
  if (isLoading || !data) return <p className="building-contact soft">Looking for a contact</p>;
  const found = readContact(data);
  if (!found) return <p className="building-contact soft">City records name no manager for this building.</p>;
  const { name, page, contact } = found;
  const canBeReached = contact.leasingPhone || contact.leasingEmail || contact.leasingUrl;
  return (
    <div className="building-contact">
      <span className="note">Managed by</span>
      {page ? <Link href={page}>{name}</Link> : <span className="strong">{name}</span>}
      {canBeReached ? <ContactLinks {...contact} /> : <span className="note">No phone or email found yet.</span>}
    </div>
  );
}
