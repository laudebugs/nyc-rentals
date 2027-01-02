import { useEffect, useState } from "react";
import { Button } from "../../components/Button";
import { Link } from "../../components/Link";
import { Notice } from "../../components/Notice";
import { PageHead } from "../../components/PageHead";
import { AppPage } from "../components/AppPage";

type Progress = "ready" | "busy" | "stopped" | "broken" | "failed";

/** Where the link in every email leads. One press is enough, and nobody has to sign in. */
export function StopEmailsPage() {
  const [token, setToken] = useState("");
  const [progress, setProgress] = useState<Progress>("ready");
  useEffect(() => {
    // The part after "#" never reaches a server, so no log keeps it.
    const given = decodeURIComponent(window.location.hash.slice(1));
    setToken(given);
    if (!given) setProgress("broken");
  }, []);
  const stop = async () => {
    setProgress("busy");
    try {
      const response = await fetch(`/api/email/stop?token=${encodeURIComponent(token)}`, { method: "POST" });
      if (response.status === 404) setProgress("broken");
      else setProgress(response.ok ? "stopped" : "failed");
    } catch {
      setProgress("failed");
    }
  };
  return (
    <AppPage currentHref="" className="account">
      <PageHead
        title={progress === "stopped" ? "The emails are stopped" : "Stop the emails?"}
        summary={
          progress === "stopped"
            ? "We send no more. Your alerts and saved buildings are still in your account."
            : "This stops every email with new homes. Your account stays as it is."
        }
      />
      <div aria-live="polite">
        {progress === "broken" && (
          <Notice kind="warn" title="This link does not work">
            It may be cut off, or the account is gone. You can also stop the emails{" "}
            <Link href="/account">in your account</Link>, by turning the alerts off.
          </Notice>
        )}
        {progress === "failed" && (
          <Notice kind="error" title="That did not work">
            The emails are not stopped yet. Check your connection, then try again.
          </Notice>
        )}
      </div>
      <div className="actions stop-actions">
        {progress === "stopped" || progress === "broken" ? (
          <Link className="btn line" href="/account">
            Open your account
          </Link>
        ) : (
          <Button kind="main" isBusy={progress === "busy"} onClick={() => void stop()}>
            {progress === "busy" ? "Stopping" : "Stop all emails"}
          </Button>
        )}
      </div>
    </AppPage>
  );
}
