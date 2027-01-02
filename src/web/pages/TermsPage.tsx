import { Icon } from "../../components/Icon";
import { Link } from "../../components/Link";
import { PageHead } from "../../components/PageHead";
import { SubwayLines } from "../../components/SubwayLines";
import { AppPage } from "../components/AppPage";
import { PinKey, type PinMeaning } from "../components/PinKey";
import { SUBWAY_LINES } from "../explorer/search";
import { TERM_GROUPS, type Term, termAnchor } from "../terms/terms";

const PINS: readonly PinMeaning[] = [
  { pin: { kind: "rent", rent: 3500 }, meaning: "A home to rent, with its lowest rent" },
  { pin: { kind: "rent", rent: 3500, notOpenYet: true }, meaning: "Opens later, or has a waiting list" },
  { pin: { kind: "home" }, meaning: "A home to rent, seen from far out" },
  { pin: { kind: "building" }, meaning: "A building with nothing listed" },
  { pin: { kind: "many", count: 23 }, meaning: "Many buildings together. Press to zoom in" },
  { pin: { kind: "stop", mode: "subway" }, meaning: "Subway stop, in the colors of its lines" },
  { pin: { kind: "stop", mode: "bike" }, meaning: "Citi Bike docks" },
  { pin: { kind: "stop", mode: "ferry" }, meaning: "Ferry landing" },
];

const MAP_TITLE = "On the map";
const sectionAnchor = (title: string) => title.toLowerCase().replaceAll(" ", "-");

function TermRow({ term }: { term: Term }) {
  const { label, tagLabel, icon, definition, source } = term;
  return (
    <div id={termAnchor(term)} className="term">
      <dt>
        <Icon name={icon} size="medium" />
        <span>
          {label}
          {tagLabel && <span className="note">On a tag: {tagLabel}</span>}
        </span>
      </dt>
      <dd>
        {definition}
        {source && (
          <>
            {" "}
            <Link href={source.href}>{source.label}</Link>
          </>
        )}
      </dd>
    </div>
  );
}

/** What every term, tag and map sign in the app means. The "i" notes show the same words. */
export function TermsPage() {
  return (
    <AppPage currentHref="/terms" className="terms">
      <PageHead title="Terms and signs" summary="What the words, tags and map signs in this app mean." />
      <nav aria-label="On this page" className="term-links">
        {[...TERM_GROUPS.map(({ title }) => title), MAP_TITLE].map((title) => (
          <a key={title} href={`#${sectionAnchor(title)}`}>
            {title}
          </a>
        ))}
      </nav>
      {TERM_GROUPS.map(({ title, terms }) => (
        <section key={title} aria-labelledby={sectionAnchor(title)}>
          <h2 id={sectionAnchor(title)}>{title}</h2>
          <dl>
            {Object.values(terms).map((term) => (
              <TermRow key={term.label} term={term} />
            ))}
          </dl>
        </section>
      ))}
      <section aria-labelledby={sectionAnchor(MAP_TITLE)}>
        <h2 id={sectionAnchor(MAP_TITLE)}>{MAP_TITLE}</h2>
        <PinKey entries={PINS} />
        <p className="term-lines">
          <SubwayLines lines={SUBWAY_LINES} /> Each train line keeps the color and shape the MTA gives it.
        </p>
      </section>
      <p className="note">
        This page explains words. It is not legal advice. <Link href="/privacy">Privacy policy</Link>
      </p>
    </AppPage>
  );
}
