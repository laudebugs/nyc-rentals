import type { ReactNode } from "react";
import { BottomBar } from "../../components/BottomBar";
import { IconButton } from "../../components/IconButton";
import { Link } from "../../components/Link";
import { SkipLink } from "../../components/SkipLink";
import { useTheme } from "../../components/ThemeProvider";
import { type NavPage, TopNav } from "../../components/TopNav";
import { LOOKS, type Look } from "../../lib/theme";
import { HeldBackToast } from "./HeldBackToast";
import { ShortlistToast } from "./ShortlistToast";

const PAGES: readonly NavPage[] = [
  { label: "Search", href: "/", icon: "search" },
  { label: "Affordable", href: "/affordable", icon: "key" },
  { label: "Managers", href: "/managers", icon: "person" },
  { label: "Saved", href: "/saved", icon: "bookmark" },
  { label: "Terms", href: "/terms", icon: "book" },
];
const LOOK_ICONS = { light: "sun", dark: "moon", auto: "auto" } as const;
const LOOK_NAMES: Record<Look, string> = { light: "Light theme", dark: "Dark theme", auto: "Theme of the device" };

function ThemeButton() {
  const { look, setLook } = useTheme();
  const next = LOOKS[(LOOKS.indexOf(look) + 1) % LOOKS.length] ?? "auto";
  return (
    <IconButton
      kind="quiet"
      icon={LOOK_ICONS[look]}
      label={`${LOOK_NAMES[look]}. Change`}
      onClick={() => setLook(next)}
    />
  );
}

interface AppPageProps {
  /** The main page this one belongs to. */
  currentHref: string;
  className?: string;
  /** What this page has just done, in a `Toast`. It shows at the bottom of the screen. */
  toast?: ReactNode;
  children: ReactNode;
}

/** The frame of every page: the ways around at the top, or at the bottom of a phone, and who made it. */
export function AppPage({ currentHref, className = "", toast, children }: AppPageProps) {
  return (
    <div className="app-page">
      <SkipLink href="#main">Skip to the page</SkipLink>
      <TopNav label="Main pages" pages={PAGES} currentHref={currentHref}>
        <ThemeButton />
      </TopNav>
      <main id="main" tabIndex={-1} className={className}>
        {children}
      </main>
      <footer className="made-by">
        A project by <Link href="https://laudebugs.me">Laurence Bugasu Ininda</Link>
      </footer>
      <div className="toast-place">
        {toast}
        <HeldBackToast />
        <ShortlistToast isOnSavedPage={currentHref === "/saved"} />
      </div>
      <BottomBar label="Main pages, at the bottom" pages={PAGES} currentHref={currentHref} />
    </div>
  );
}
