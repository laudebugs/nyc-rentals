import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { Link } from "../../components/Link";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import { PageHead } from "../../components/PageHead";
import { Toast } from "../../components/Toast";
import { countOf } from "../../lib/count";
import type { AccountDetails, AlertItem } from "../../shared/account-types";
import {
  type AccountState,
  forgetAfterSignIn,
  loadAccount,
  readAfterSignIn,
  setAlertRemoved,
  useAccount,
} from "../account/account-store";
import { AccountAlerts } from "../components/AccountAlerts";
import { AccountSettings } from "../components/AccountSettings";
import { AppPage } from "../components/AppPage";
import { GoogleButton } from "../components/GoogleButton";
import { useShortlist } from "../state/useShortlist";

interface AccountPageProps {
  /** What went wrong on Google's side, as its code. */
  signInError: string | undefined;
}

/** Goes back to the page where the person pressed "Sign in", once they are. */
function useReturnAfterSignIn(state: AccountState["state"], signInError: string | undefined) {
  const router = useRouter();
  useEffect(() => {
    const after = readAfterSignIn();
    if (!after) return;
    if (signInError) {
      forgetAfterSignIn();
    } else if (state === "signed-in") {
      // The sheet of the alert forgets it, once it is open again.
      if (!after.opensAlert) forgetAfterSignIn();
      void router.navigate({ href: after.page, replace: true });
    }
  }, [state, signInError, router]);
}

/** Alerts first, because changing them is why people come back. */
export function AccountPage({ signInError }: AccountPageProps) {
  const account = useAccount();
  const [removed, setRemoved] = useState<AlertItem | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  useReturnAfterSignIn(account.state, signInError);
  const toast = removed ? (
    <Toast
      onClose={() => setRemoved(null)}
      onUndo={() => {
        setRemoved(null);
        void setAlertRemoved(removed.alertId, false).then(setFault);
      }}
    >
      {`Removed “${removed.name}”`}
    </Toast>
  ) : (
    fault && <Toast onClose={() => setFault(null)}>{fault}</Toast>
  );
  return (
    <AppPage currentHref="/account" className="account" toast={toast}>
      {account.state === "signed-in" ? (
        <>
          <PageHead title={titleFor(account.account)} summary={`Signed in as ${account.account.email}`} />
          <AccountAlerts
            account={account.account}
            canEmail={account.canEmail}
            onRemoved={setRemoved}
            onFault={setFault}
          />
          <AccountSettings account={account.account} onFault={setFault} />
        </>
      ) : (
        <WithoutAccount state={account.state} signInError={signInError} />
      )}
    </AppPage>
  );
}

function titleFor({ alerts }: AccountDetails): string {
  const count = alerts.filter(({ isOn }) => isOn).length;
  if (count === 0) return "Your account";
  return `${countOf(count, "alert is", "alerts are")} on`;
}

function WithoutAccount({
  state,
  signInError,
}: AccountPageProps & { state: Exclude<AccountState["state"], "signed-in"> }) {
  const { buildings } = useShortlist();
  if (state === "loading") {
    return (
      <>
        <PageHead title="Your account" />
        <LoadingRows label="Reading your account" />
      </>
    );
  }
  if (state === "failed") {
    return (
      <>
        <PageHead title="Your account" />
        <Notice
          kind="error"
          title="We could not read your account"
          actions={<Button onClick={() => void loadAccount()}>Try again</Button>}
        >
          Check your connection. The buildings you saved are safe in this browser.
        </Notice>
      </>
    );
  }
  if (state === "closed") {
    return (
      <>
        <PageHead title="Your account" />
        <EmptyState
          title="Accounts are not open yet"
          actions={
            <Link className="btn main" href="/">
              Search buildings
            </Link>
          }
        >
          Everything on the site works without one, and this browser keeps the buildings you save.
        </EmptyState>
      </>
    );
  }
  return (
    <>
      <PageHead
        title="Sign in"
        summary="Hear about new homes by email, and keep your saved buildings on every device."
      />
      {signInError && (
        <Notice kind="warn" title="You are not signed in">
          {signInError === "access_denied"
            ? "You left Google’s page before the end. Try again when you are ready."
            : "Google did not finish the sign-in. Try again in a moment."}
        </Notice>
      )}
      <section className="sign-in">
        <GoogleButton />
        <ul className="plain-list">
          <li>An email when a home that fits your search comes up, once a day at most.</li>
          <li>
            {buildings.length > 0
              ? `${countOf(buildings.length, "saved building", "saved buildings")} in this browser, with the notes, on your other devices too.`
              : "The buildings you save, with your notes, on each of your devices."}
          </li>
          <li>Google tells us your name and email address. We cannot read your Gmail.</li>
        </ul>
        <p className="note">
          Searching and saving work without an account. <Link href="/privacy">Privacy policy</Link>
        </p>
      </section>
    </>
  );
}
