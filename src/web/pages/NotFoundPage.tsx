import { Link } from "../../components/Link";
import { PageHead } from "../../components/PageHead";
import { AppPage } from "../components/AppPage";

export function NotFoundPage() {
  return (
    <AppPage currentHref="">
      <PageHead title="No such page" summary="The link may be wrong, or name a building or a manager we do not have." />
      <p>
        <Link href="/">Search for a building</Link>
      </p>
    </AppPage>
  );
}
