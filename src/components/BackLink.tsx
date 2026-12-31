import { Icon } from "./Icon";
import { Link } from "./Link";

export function BackLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="back">
      <Icon name="back" />
      {children}
    </Link>
  );
}
