import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import type { ReactNode } from "react";
import { ThemeProvider } from "../components/ThemeProvider";
import { DEFAULT_THEME, readTheme, THEME_COOKIE } from "../lib/theme";
import appCss from "../styles/app.css?url";

const loadTheme = createServerFn({ method: "GET" }).handler(() => readTheme(getCookie(THEME_COOKIE)));

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "NYC Rentals — Apartment Building & Transit Explorer" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  loader: () => loadTheme(),
  // The browser owns the theme after the first paint, so moving between pages never asks for it again.
  staleTime: Number.POSITIVE_INFINITY,
  shellComponent: Document,
  component: Outlet,
});

function Document({ children }: { children: ReactNode }) {
  // An error page is drawn without loader data.
  const theme = Route.useLoaderData() ?? DEFAULT_THEME;
  return (
    <ThemeProvider initialTheme={theme}>
      <head>
        <HeadContent />
      </head>
      <body className="ui">
        {children}
        <Scripts />
      </body>
    </ThemeProvider>
  );
}
