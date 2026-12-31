/** The first stop of the Tab key, hidden until it has the focus. */
export function SkipLink({ href, children }: { href: `#${string}`; children: string }) {
  return (
    <a className="skip" href={href}>
      {children}
    </a>
  );
}
