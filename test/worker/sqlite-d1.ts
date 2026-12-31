import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

/** An empty in-memory database with every migration applied. */
export function createMigratedDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync("migrations").sort()) db.exec(readFileSync(`migrations/${file}`, "utf8"));
  return db;
}

export function createSqliteD1Adapter(db: DatabaseSync): D1Database {
  return {
    prepare(query: string) {
      let boundValues: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          boundValues = values;
          return stmt;
        },
        async first<T = Record<string, unknown>>() {
          const row = db.prepare(query).get(...(boundValues as never[])) as T | undefined;
          return row ?? null;
        },
        async all<T = Record<string, unknown>>() {
          const results = db.prepare(query).all(...(boundValues as never[])) as T[];
          return { results, success: true, meta: {} };
        },
        async run() {
          const { changes } = db.prepare(query).run(...(boundValues as never[]));
          return { success: true, meta: { changes } };
        },
      };
      return stmt;
    },
    async batch(statements: D1PreparedStatement[]) {
      const results = [];
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      return results;
    },
  } as unknown as D1Database;
}
