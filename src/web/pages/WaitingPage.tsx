import { LoadingRows } from "../../components/LoadingRows";
import { AppPage } from "../components/AppPage";

/** Stands in for a page while its content is on the way. */
export function WaitingPage({ currentHref, label }: { currentHref: string; label: string }) {
  return (
    <AppPage currentHref={currentHref}>
      <LoadingRows label={label} count={5} />
    </AppPage>
  );
}
