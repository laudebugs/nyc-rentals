import { Button } from "../../components/Button";
import { ButtonGroup } from "../../components/ButtonGroup";
import { EmptyState } from "../../components/EmptyState";
import { Link } from "../../components/Link";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import { PageHead } from "../../components/PageHead";
import { useHydrated } from "../../components/useHydrated";
import { AppPage } from "../components/AppPage";
import { ComparePanel } from "../components/ComparePanel";
import { ShortlistPanel } from "../components/ShortlistPanel";
import { countOf } from "../lib/count";
import { focusSavedView } from "../saved/focus";
import type { SavedSearch } from "../saved/search";
import { type Shortlist, shortlistCsv } from "../state/shortlist";
import { useBuildingDetails } from "../state/useBuildingDetails";
import { useShortlist } from "../state/useShortlist";

/** Without this mark, Excel reads letters such as "é" wrongly. */
const UTF8_MARK = "\uFEFF";

function downloadCsv(buildings: Shortlist) {
  const csv = `${UTF8_MARK}${shortlistCsv(buildings, window.location.origin)}`;
  const address = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = address;
  link.download = "saved-buildings.csv";
  link.click();
  URL.revokeObjectURL(address);
}

interface SavedPageProps {
  view: SavedSearch["view"];
  onViewChange: (view: SavedSearch["view"]) => void;
}

function SavedToolbar({ buildings, view, onViewChange }: SavedPageProps & { buildings: Shortlist }) {
  const comparedCount = buildings.filter(({ isCompared }) => isCompared).length;
  return (
    <>
      <ButtonGroup label="View">
        <Button icon="calendar" aria-pressed={!view} onClick={() => onViewChange(undefined)}>
          By month
        </Button>
        <Button icon="compare" aria-pressed={view === "compare"} onClick={() => onViewChange("compare")}>
          Compare {comparedCount > 0 && comparedCount}
        </Button>
      </ButtonGroup>
      <Button onClick={() => downloadCsv(buildings)}>Download as CSV</Button>
    </>
  );
}

function SavedBuildings({ buildings, view, onViewChange }: SavedPageProps & { buildings: Shortlist }) {
  const { details, hasFailed, retry } = useBuildingDetails(buildings.map(({ bbl }) => bbl));
  return (
    <>
      {hasFailed && (
        <Notice
          kind="error"
          title="Some buildings did not load"
          actions={
            <Button
              onClick={() => {
                retry();
                focusSavedView();
              }}
            >
              Load them again
            </Button>
          }
        >
          Your list and notes are safe. Check your connection, then try again.
        </Notice>
      )}
      {view === "compare" ? (
        <ComparePanel buildings={buildings} details={details} onLeave={() => onViewChange(undefined)} />
      ) : (
        <ShortlistPanel buildings={buildings} details={details} />
      )}
    </>
  );
}

/** The buildings that the person saved in this browser, by month to move in or side by side. */
export function SavedPage({ view, onViewChange }: SavedPageProps) {
  const { buildings, isKept } = useShortlist();
  // The server cannot see what the browser saved, so it must not say that nothing is.
  const isReady = useHydrated();
  const hasSaved = buildings.length > 0;
  return (
    <AppPage currentHref="/saved" className="saved">
      <PageHead
        title={hasSaved ? countOf(buildings.length, "saved building", "saved buildings") : "Saved buildings"}
        summary="Kept in this browser only. Nobody else sees them, and clearing its data removes them."
        actions={hasSaved && <SavedToolbar buildings={buildings} view={view} onViewChange={onViewChange} />}
      />
      {!isKept && (
        <Notice kind="warn" title="This browser is not keeping your list">
          It blocks storage, as some private windows do. Download the list before you close this page.
        </Notice>
      )}
      {!isReady && <LoadingRows label="Reading your saved buildings" count={3} />}
      {isReady && !hasSaved && (
        <EmptyState
          title="No saved buildings yet"
          actions={
            <Link className="btn main" href="/">
              Search buildings
            </Link>
          }
        >
          Press the bookmark beside a building. You can then plan by month, keep notes and compare up to four.
        </EmptyState>
      )}
      {isReady && hasSaved && <SavedBuildings buildings={buildings} view={view} onViewChange={onViewChange} />}
    </AppPage>
  );
}
