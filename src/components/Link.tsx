import { useRouter } from "@tanstack/react-router";
import type { ComponentPropsWithRef, MouseEvent } from "react";
import { Icon } from "./Icon";

interface LinkProps extends ComponentPropsWithRef<"a"> {
  href: string;
}

const isPageOfThisApp = (href: string) => href.startsWith("/") && !href.startsWith("//");
const isOtherSite = (href: string) => /^https?:\/\//i.test(href);

/** Goes somewhere: a page of this app, a place on this page, a phone number, or another site, which gets a mark. */
export function Link({ href, children, className = "", onClick, target, ...rest }: LinkProps) {
  const router = useRouter();
  const leavesApp = isOtherSite(href);

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    const opensElsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || target === "_blank";
    if (event.defaultPrevented || opensElsewhere || !isPageOfThisApp(href)) return;
    event.preventDefault();
    void router.navigate({ href }).catch((error: unknown) => {
      console.error(`Could not open ${href} inside the app, so the browser opens it.`, error);
      window.location.assign(href);
    });
  };

  return (
    <a
      href={href}
      target={target}
      rel={leavesApp ? "noopener noreferrer" : undefined}
      className={leavesApp ? `with-icon ${className}` : className}
      onClick={handleClick}
      {...rest}
    >
      {children}
      {leavesApp && <Icon name="out" />}
    </a>
  );
}
