import { Link } from "../../components/Link";
import type { ApplicationPolicyItem } from "../../shared/types";
import { formatPhone, phoneHref } from "../lib/phone";

type Contact = Pick<ApplicationPolicyItem, "leasingPhone" | "leasingEmail" | "leasingUrl">;

/** The ways to reach whoever rents the homes out. */
export function ContactLinks({ leasingPhone, leasingEmail, leasingUrl }: Contact) {
  return (
    <span className="contact-links">
      {leasingPhone && <Link href={phoneHref(leasingPhone)}>{formatPhone(leasingPhone)}</Link>}
      {leasingEmail && <Link href={`mailto:${leasingEmail}`}>{leasingEmail}</Link>}
      {leasingUrl && <Link href={leasingUrl}>Leasing site</Link>}
    </span>
  );
}
