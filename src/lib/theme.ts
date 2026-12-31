export const LOOKS = ["light", "dark", "auto"] as const;
export type Look = (typeof LOOKS)[number];

export interface Theme {
  look: Look;
  hasMoreContrast: boolean;
}

export const DEFAULT_THEME: Theme = { look: "auto", hasMoreContrast: false };
export const THEME_COOKIE = "theme";
const MORE_CONTRAST = "more";
const ONE_YEAR_S = 31_536_000;

/** Reads the cookie's value, such as "dark" or "dark.more". Anything unknown gives the default. */
export function readTheme(cookie: string | undefined): Theme {
  const [name, contrast] = (cookie ?? "").split(".");
  const look = LOOKS.find((known) => known === name);
  return look ? { look, hasMoreContrast: contrast === MORE_CONTRAST } : DEFAULT_THEME;
}

export function themeCookie({ look, hasMoreContrast }: Theme): string {
  const value = hasMoreContrast ? `${look}.${MORE_CONTRAST}` : look;
  return `${THEME_COOKIE}=${value}; Path=/; Max-Age=${ONE_YEAR_S}; SameSite=Lax`;
}
