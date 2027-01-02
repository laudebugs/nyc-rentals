import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import type { ReactNode } from "react";
import { ThemeProvider } from "../components/ThemeProvider";
import { DEFAULT_THEME, readTheme, THEME_COOKIE } from "../lib/theme";
import { SITE_NAME, SITE_URL } from "../shared/site";
import appCss from "../styles/app.css?url";
import { readAnalyticsToken } from "../worker/page-api";

/** What a link to any page of the site shows in a chat or a post. */
const SHARE_IMAGE = `${SITE_URL}/share.png`;

const loadDocument = createServerFn({ method: "GET" }).handler(() => ({
  theme: readTheme(getCookie(THEME_COOKIE)),
  analyticsToken: readAnalyticsToken(),
}));

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: SITE_NAME },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "en_US" },
      { property: "og:image", content: SHARE_IMAGE },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "NYC Rentals: a map of Manhattan with homes to rent and subway stops" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  loader: () => loadDocument(),
  // The browser owns the theme after the first paint, so moving between pages never asks for it again.
  staleTime: Number.POSITIVE_INFINITY,
  shellComponent: Document,
  component: Outlet,
});

function Document({ children }: { children: ReactNode }) {
  // An error page is drawn without loader data.
  const { theme, analyticsToken } = Route.useLoaderData() ?? { theme: DEFAULT_THEME, analyticsToken: null };
  return (
    <ThemeProvider initialTheme={theme}>
      <head>
        <HeadContent />
      </head>
      <body className="ui">
        {children}
        <Scripts />
        {analyticsToken && (
          <script
            defer
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token: analyticsToken })}
          />
        )}
      </body>
    </ThemeProvider>
  );
}
