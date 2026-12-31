import { createFileRoute } from "@tanstack/react-router";
import { CATALOGUE_GROUPS } from "../catalogue/groups";
import { Link } from "../components/Link";
import { SkipLink } from "../components/SkipLink";
import { ThemePicker } from "../components/ThemePicker";
import { pageHead } from "../web/seo/page-head";

/** `?group=table` draws one group alone. Without it the page lists the groups and shows the first. */
interface CatalogueSearch {
  group?: string;
}

export const Route = createFileRoute("/components")({
  validateSearch: (search: Record<string, unknown>): CatalogueSearch =>
    typeof search.group === "string" ? { group: search.group } : {},
  head: () => pageHead({ title: "Components", isHiddenFromSearch: true }),
  component: CataloguePage,
});

function CataloguePage() {
  const { group: wantedId } = Route.useSearch();
  const group = CATALOGUE_GROUPS.find(({ id }) => id === wantedId) ?? CATALOGUE_GROUPS[0];
  if (!group) return null;
  const { Content } = group;
  return (
    <>
      <SkipLink href="#samples">Skip to the samples</SkipLink>
      <div className="catalogue-page">
        <header>
          <h1>{group.title}</h1>
          <ThemePicker />
        </header>
        <nav className="catalogue-nav" aria-label="Groups of components">
          {CATALOGUE_GROUPS.map(({ id, title }) => (
            <Link key={id} href={`/components?group=${id}`} aria-current={id === group.id ? "page" : undefined}>
              {title}
            </Link>
          ))}
        </nav>
        <main id="samples">
          <Content key={group.id} />
        </main>
      </div>
    </>
  );
}
