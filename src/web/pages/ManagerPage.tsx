import { BackLink } from "../../components/BackLink";
import { Button } from "../../components/Button";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import { PageHead } from "../../components/PageHead";
import type { ManagerDetailResponse } from "../../shared/types";
import { AppPage } from "../components/AppPage";
import { ManagerDetails } from "../components/ManagerDetails";
import { type FirstAnswer, useJson } from "../lib/useJson";

const buildingCount = (count: number) => `${count.toLocaleString("en-US")} ${count === 1 ? "building" : "buildings"}`;

function managerSummary({ manager, total, buildings }: ManagerDetailResponse): string {
  const found = `${buildingCount(total)} found.`;
  const shown = total > buildings.length ? ` The ${buildings.length} largest are below.` : "";
  return `${manager.directLeasing ? "Rents direct. " : ""}${found}${shown}`;
}

export const managerAddress = (slug: string): string => `/api/managers/${encodeURIComponent(slug)}`;

interface ManagerPageProps {
  slug: string;
  first: FirstAnswer<ManagerDetailResponse> | null;
}

/** One manager: how to reach them, what they ask for, and all their buildings on the map. */
export function ManagerPage({ slug, first }: ManagerPageProps) {
  const { data, hasFailed, retry } = useJson<ManagerDetailResponse>(managerAddress(slug), first);
  return (
    <AppPage currentHref="/managers" className="managers">
      <PageHead
        title={data?.manager.entityName ?? "Manager"}
        summary={data ? managerSummary(data) : undefined}
        breadcrumbs={<BackLink href="/managers">All managers</BackLink>}
      />
      {hasFailed && (
        <Notice kind="error" title="This manager did not load" actions={<Button onClick={retry}>Load it again</Button>}>
          The link may name a manager we do not have.
        </Notice>
      )}
      {!data && !hasFailed && <LoadingRows label="Looking for the manager" count={4} />}
      {data && <ManagerDetails detail={data} headingLevel={2} />}
    </AppPage>
  );
}
