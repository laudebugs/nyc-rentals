import { Link } from "../../components/Link";
import type { ManagerSummary } from "../../shared/types";
import { useJson } from "../lib/useJson";

const FEWEST_LETTERS = 3;

/** Managers whose name holds the typed words, because people also type a company into the address box. */
export function ManagerMatches({ words }: { words: string | undefined }) {
  const isLongEnough = words !== undefined && words.length >= FEWEST_LETTERS;
  const { data } = useJson<{ managers: ManagerSummary[] }>(isLongEnough ? "/api/managers" : null);
  const matches = isLongEnough
    ? (data?.managers ?? []).filter(({ entityName }) => entityName.toLowerCase().includes(words.toLowerCase()))
    : [];
  if (matches.length === 0) return null;
  return (
    <p className="manager-matches">
      {matches.length === 1 ? "Manager with this name:" : "Managers with this name:"}
      {matches.map(({ slug, entityName }) => (
        <Link key={slug} href={`/managers/${slug}`}>
          {entityName}
        </Link>
      ))}
    </p>
  );
}
