import { DatabaseSync } from "node:sqlite";

/**
 * Some of the columns that each NYC Open Data dataset published on 2026-12-31. A query for any other column gets
 * HTTP 400, so check the city's schema and add a column here before a pipeline uses it.
 */
const PUBLISHED_COLUMNS = {
  "wvxf-dwi5":
    "violationid buildingid registrationid boroid boro block lot class inspectiondate currentstatus violationstatus bin bbl",
  "ygpa-z7cr":
    "received_date problem_id complaint_id building_id borough block lot type major_category minor_category complaint_status problem_status bin bbl",
  "wz6d-d3jb":
    "building_id registration_id borough of_dwelling_units infested_dwelling_unit_count eradicated_unit_count filing_date filing_period_start_date filling_period_end_date bin bbl",
  "59kj-x8nc":
    "litigationid buildingid boroid block lot casetype caseopendate casestatus openjudgement respondent bin bbl",
  "6z8x-wfk4":
    "court_index_number docket_number executed_date residential_commercial_ind borough ejectment eviction_possession bin bbl",
  "rbx6-tga4": "job_filing_number work_permit work_type issued_date permit_status borough block lot bin bbl",
  "w9ak-ipjd": "job_filing_number job_type filing_date bin bbl",
  "ipu4-2q9a": "borough bin__ job__ job_type block lot permit_type permit_status filing_date issuance_date",
  "vy5i-a666":
    "lottery_id lottery_name lottery_status development_type lottery_start_date lottery_end_date building_count unit_count unit_distribution_studio unit_distribution_1bed unit_distribution_2bed unit_distribution_3bed unit_distribution_4bed applied_income_ami_ext_low applied_income_ami_very_low applied_income_ami_low applied_income_ami_moderate applied_income_ami_middle applied_income_ami_above borough postcode community_board latitude longitude lottery_mobility_percent lottery_vision_hearing_percent lottery_community_board_percent lottery_municipal_employee_percent lottery_nycha_percent lottery_62_percent",
  "nibs-na6y": "lottery_id house_number street_name borough address_bbl address_zipcode",
  "bnx9-e6tj":
    "document_id record_type crfn recorded_borough doc_type document_date document_amt recorded_datetime modified_date good_through_date",
  "8h5j-fqxa":
    "document_id record_type borough block lot easement partial_lot property_type street_number street_name unit good_through_date",
};

export type CityDatasetId = keyof typeof PUBLISHED_COLUMNS;
export type CityRow = Record<string, string>;

function isCityDatasetId(id: string | undefined): id is CityDatasetId {
  return id !== undefined && id in PUBLISHED_COLUMNS;
}

/** Socrata sends every value as text, and leaves out a column that is empty. */
function toSocrataJson(row: Record<string, unknown>): CityRow {
  return Object.fromEntries(
    Object.entries(row)
      .filter(([, value]) => value !== null)
      .map(([column, value]) => [column, String(value)]),
  );
}

/** Socrata quotes every value, and leaves an empty column without quotes. */
function toSocrataCsv(columns: string[], rows: Record<string, unknown>[]): string {
  const lines = rows.map((row) => columns.map((column) => (row[column] === null ? "" : `"${row[column]}"`)).join(","));
  return [columns.map((column) => `"${column}"`).join(","), ...lines].map((line) => `${line}\n`).join("");
}

/**
 * Stands in for data.cityofnewyork.us. It holds raw rows in SQLite and runs each query on them, because the SoQL
 * that the pipelines use is also valid SQL. An unknown column gives HTTP 400, as it does live.
 */
export function createFakeCityFetch(rowsByDataset: Partial<Record<CityDatasetId, CityRow[]>>): typeof fetch {
  const city = new DatabaseSync(":memory:");
  for (const [datasetId, columns] of Object.entries(PUBLISHED_COLUMNS)) {
    city.exec(`CREATE TABLE "${datasetId}" (${columns.split(" ").join(" TEXT, ")} TEXT)`);
  }
  for (const [datasetId, rows] of Object.entries(rowsByDataset)) {
    for (const row of rows) {
      const columns = Object.keys(row);
      city
        .prepare(`INSERT INTO "${datasetId}" (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`)
        .run(...Object.values(row));
    }
  }

  return async (input) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const datasetId = url.pathname.match(/^\/resource\/(.+)\.(?:json|csv)$/)?.[1];
    if (!isCityDatasetId(datasetId)) return new Response("Not found", { status: 404 });

    const clause = (keyword: string, parameter: string) => {
      const value = url.searchParams.get(parameter);
      return value ? ` ${keyword} ${value}` : "";
    };
    const sql =
      `SELECT ${url.searchParams.get("$select") ?? "*"} FROM "${datasetId}"` +
      clause("WHERE", "$where") +
      clause("GROUP BY", "$group") +
      // ":id" is Socrata's name for the row ID.
      clause("ORDER BY", "$order").replace(":id", "rowid") +
      ` LIMIT ${url.searchParams.get("$limit") ?? "1000"}`;
    try {
      const statement = city.prepare(sql);
      if (url.pathname.endsWith(".csv")) {
        return new Response(
          toSocrataCsv(
            statement.columns().map(({ name }) => name),
            statement.all(),
          ),
        );
      }
      return Response.json(statement.all().map(toSocrataJson));
    } catch (error) {
      return new Response(String(error), { status: 400 });
    }
  };
}
