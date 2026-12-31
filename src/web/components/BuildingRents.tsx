import { FactList } from "../../components/FactList";
import { Link } from "../../components/Link";
import { RentHistory } from "../../components/RentHistory";
import { SectionHead } from "../../components/SectionHead";
import type { BuildingDetailResponse } from "../../shared/types";
import { benchmarkSources, describeSeason, rentsBySize, yearlyRents } from "../building/rents";

/** What rents are like around the building. None of these figures is a guess at the rent of a home in it. */
export function BuildingRents({ detail }: { detail: BuildingDetailResponse }) {
  const { building, benchmarks, rentHistory, lowSeason } = detail;
  const history = yearlyRents(rentHistory);
  return (
    <section>
      <SectionHead title={`Asking rents in ${building.borough}`} />
      <FactList facts={rentsBySize(benchmarks)} />
      {history ? (
        <RentHistory label="Middle asking rent, all sizes" rents={history.rents} firstYear={history.firstYear} />
      ) : (
        <p className="soft">Not enough history to show how rents moved.</p>
      )}
      {lowSeason && <p>{describeSeason(lowSeason)}</p>}
      {benchmarkSources(benchmarks, building.borough).map(({ words, href }) => (
        <p key={words} className="note">
          {words} {href && <Link href={href}>Source</Link>}
        </p>
      ))}
    </section>
  );
}
