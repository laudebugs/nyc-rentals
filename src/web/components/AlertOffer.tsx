import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { ButtonGroup } from "../../components/ButtonGroup";
import { Checkbox } from "../../components/Checkbox";
import { FieldMessage } from "../../components/FieldMessage";
import { Link } from "../../components/Link";
import { Tag } from "../../components/Tag";
import { TextField } from "../../components/TextField";
import { countOf } from "../../lib/count";
import {
  type AlertKind,
  type AlertPreviewResponse,
  LONGEST_ALERT_NAME,
  MOST_ALERT_HOMES,
} from "../../shared/account-types";
import { forgetAfterSignIn, makeAlert, readAfterSignIn, useAccount } from "../account/account-store";
import { useJson } from "../lib/useJson";
import { GoogleButton } from "./GoogleButton";

/** One place that the alert can look in, such as the part of the city on the map. */
export interface AlertPlace {
  label: string;
  query: string;
  page: string;
}

interface AlertOfferProps {
  kind: Exclude<AlertKind, "saved">;
  /** A name to start from. */
  name: string;
  /** The chosen filters, in words. */
  filters: readonly string[];
  /** The first one is chosen at the start. */
  places: readonly [AlertPlace, ...AlertPlace[]];
}

/** The button that turns a search into an alert, and the sheet behind it. Hidden on a server without accounts. */
export function AlertOffer(props: AlertOfferProps) {
  const { state } = useAccount();
  const [isOpen, setIsOpen] = useState(false);
  const [isDone, setIsDone] = useState(false);
  // The person pressed the button, signed in with Google, and is back.
  useEffect(() => {
    if (state !== "signed-in" || !readAfterSignIn()?.opensAlert) return;
    forgetAfterSignIn();
    setIsOpen(true);
  }, [state]);
  if (state !== "signed-in" && state !== "signed-out") return null;
  return (
    <>
      <Button
        kind="text"
        icon="bell"
        aria-haspopup="dialog"
        onClick={() => {
          setIsDone(false);
          setIsOpen(true);
        }}
      >
        Email me new homes
      </Button>
      <BottomSheet
        isOpen={isOpen}
        title={isDone ? "The alert is on" : "Email me new homes"}
        onClose={() => setIsOpen(false)}
      >
        {isOpen &&
          (isDone ? (
            <AlertDone onClose={() => setIsOpen(false)} />
          ) : (
            <AlertForm {...props} onDone={() => setIsDone(true)} />
          ))}
      </BottomSheet>
    </>
  );
}

function AlertDone({ onClose }: { onClose: () => void }) {
  return (
    <div className="alert-form">
      <p role="status">
        We look for new homes every morning. You find them, and every alert,{" "}
        <Link href="/account">in your account</Link>.
      </p>
      <div>
        <Button kind="main" onClick={onClose}>
          Back to the search
        </Button>
      </div>
    </div>
  );
}

function AlertForm({ kind, name, filters, places, onDone }: AlertOfferProps & { onDone: () => void }) {
  const account = useAccount();
  const router = useRouter();
  const [draft, setDraft] = useState(name);
  const [placeIndex, setPlaceIndex] = useState(0);
  const [tellsDrops, setTellsDrops] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [fault, setFault] = useState<string | null>(null);
  const place = places[placeIndex] ?? places[0];
  const preview = useJson<AlertPreviewResponse>(
    `/api/account/preview?kind=${kind}&query=${encodeURIComponent(place.query)}`,
  );
  const isTooWide = !preview.isLoading && preview.data?.isTooWide === true;
  const save = async () => {
    setIsSaving(true);
    const problem = await makeAlert({ kind, name: draft, query: place.query, page: place.page, tellsDrops });
    setIsSaving(false);
    setFault(problem);
    if (!problem) onDone();
  };
  return (
    <div className="alert-form">
      {filters.length > 0 && (
        <div className="alert-filters">
          {filters.map((label) => (
            <Tag key={label} kind="framed">
              {label}
            </Tag>
          ))}
        </div>
      )}
      {places.length > 1 && (
        <ButtonGroup label="Where to look">
          {places.map(({ label }, index) => (
            <Button key={label} aria-pressed={index === placeIndex} onClick={() => setPlaceIndex(index)}>
              {label}
            </Button>
          ))}
        </ButtonGroup>
      )}
      <PreviewLine preview={preview} things={kind === "affordable" ? "buildings" : "homes"} />
      {account.state === "signed-in" ? (
        <>
          <TextField
            label="Name"
            value={draft}
            onChange={setDraft}
            maxLength={LONGEST_ALERT_NAME}
            error={draft.trim() ? null : "Give the alert a name, so that you know it in the email."}
          />
          <Checkbox label="Also tell me when a rent goes down" checked={tellsDrops} onChange={setTellsDrops} />
          <div>
            <Button kind="main" isBusy={isSaving} disabled={isTooWide || !draft.trim()} onClick={() => void save()}>
              {isSaving ? "Turning on" : "Turn on the alert"}
            </Button>
          </div>
          <div aria-live="polite">{fault && <FieldMessage kind="wrong">{fault}</FieldMessage>}</div>
          <p className="note">
            {account.canEmail
              ? `It joins your one email, to ${account.account.email}. Every email has a link that stops them.`
              : "Emails are not running yet. Until then your account page shows what each alert found."}
          </p>
        </>
      ) : (
        <>
          <GoogleButton after={{ page: router.latestLocation.href, opensAlert: true }} />
          <p className="note">
            We need an account to know where to write. Google tells us your name and email address, and we cannot read
            your Gmail. <Link href="/privacy">Privacy policy</Link>
          </p>
        </>
      )}
    </div>
  );
}

function PreviewLine({
  preview,
  things,
}: {
  preview: ReturnType<typeof useJson<AlertPreviewResponse>>;
  things: string;
}) {
  const { data, isLoading, hasFailed } = preview;
  if (hasFailed) return <p className="note">We could not count the {things} that match now.</p>;
  if (isLoading || !data) return <p className="alert-count soft">Counting…</p>;
  if (data.isTooWide) {
    return (
      <FieldMessage kind="wrong">
        {`More than ${MOST_ALERT_HOMES} ${things} match, so there would be news every hour. Add a filter first.`}
      </FieldMessage>
    );
  }
  return (
    <p className="alert-count">
      <strong className="num">{countOf(data.matchCount, things.slice(0, -1), things)}</strong>{" "}
      <span className="soft">{data.matchCount === 1 ? "matches" : "match"} now. We tell you about the next ones.</span>
    </p>
  );
}
