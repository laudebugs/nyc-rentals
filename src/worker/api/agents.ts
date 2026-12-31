import { parseJsonStringArray } from "./http";
import { normalizeCompareName, nullableString } from "./query-helpers";

interface AgentRow {
  entity_id: string;
  display_name: string;
  buildings_count: number;
}

/** The longest word of a firm's name, which finds its other spellings without reading all 60,000 agents. */
function longestWord(normalizedName: string): string {
  return normalizedName.split(" ").reduce((longest, word) => (word.length > longest.length ? word : longest), "");
}

/** The agents in city records whose name matches one of `normalizedNames`, whatever the spelling. */
export async function findAgents(db: D1Database, normalizedNames: ReadonlySet<string>): Promise<AgentRow[]> {
  const words = [...new Set([...normalizedNames].map(longestWord).filter(Boolean))];
  // The words go in as JSON because D1 allows only 100 bound values.
  const rows = await db
    .prepare(
      `SELECT entity_id, display_name, buildings_count FROM entities
       WHERE entity_kind = 'agent'
         AND EXISTS (SELECT 1 FROM json_each(?) WHERE instr(UPPER(display_name), value) > 0)`,
    )
    .bind(JSON.stringify(words))
    .all<AgentRow>();
  return (rows.results ?? []).filter((row) => normalizedNames.has(normalizeCompareName(row.display_name)));
}

/** A firm's own name and its other names, in the form that names are compared in. */
export function normalizedNamesOf(policyRow: Record<string, unknown>): Set<string> {
  const aliases = parseJsonStringArray(nullableString(policyRow.aliases_json));
  return new Set([String(policyRow.entity_name), ...aliases].map(normalizeCompareName).filter(Boolean));
}

/** The ids, in city records, of every firm that rents its homes itself. */
export async function findDirectLeasingAgentIds(db: D1Database): Promise<string[]> {
  const policies = await db
    .prepare("SELECT entity_name, aliases_json FROM entity_application_policies WHERE direct_leasing = 1")
    .all<Record<string, unknown>>();
  const names = new Set((policies.results ?? []).flatMap((row) => [...normalizedNamesOf(row)]));
  return (await findAgents(db, names)).map((agent) => agent.entity_id);
}
