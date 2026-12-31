const SCHEME = /^[a-z][a-z\d+.-]*:/i;
/** "localhost:3000" has a port, not a scheme. */
const HOST_WITH_PORT = /^[^:/]+:\d+([/?#]|$)/;
const FEWEST_PHONE_DIGITS = 10;

/** Turns what a person types into a safe address, or null. Only web, email and phone links are allowed. */
export function readLink(text: string): string | null {
  const address = text.trim();
  if (/^\+?[\d\s().-]+$/.test(address)) {
    const digits = address.replace(/\D/g, "");
    return digits.length >= FEWEST_PHONE_DIGITS ? `tel:${address.startsWith("+") ? "+" : ""}${digits}` : null;
  }
  // \p{C} covers control and invisible characters, which can make an address look like another one.
  if (/[\p{C}\s\\]/u.test(address) || address.startsWith("/")) return null;
  if (/^mailto:[^@]+@[^@]+\.[^@]+$/i.test(address) || /^tel:\+?[\d().-]+$/i.test(address)) return address;
  if (/^[^@:/]+@[^@/]+\.[^@/]+$/.test(address)) return `mailto:${address}`;
  return readWebAddress(address);
}

function readWebAddress(address: string): string | null {
  const isWeb = /^https?:\/\//i.test(address);
  if (!isWeb && SCHEME.test(address) && !HOST_WITH_PORT.test(address)) return null;
  const full = isWeb ? address : `https://${address}`;
  if (!URL.canParse(full)) return null;
  const { hostname, username, password } = new URL(full);
  // "https://google.com@evil.com" goes to evil.com, so an address with a user name is refused.
  const isHonest = !username && !password && /^[^.]+(\.[^.]+)+$/.test(hostname);
  return isHonest ? full : null;
}
