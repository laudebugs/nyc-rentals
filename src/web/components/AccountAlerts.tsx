import { useState } from "react";
import { Button } from "../../components/Button";
import { ButtonGroup } from "../../components/ButtonGroup";
import { EmptyState } from "../../components/EmptyState";
import { focusAfterRedraw } from "../../components/focus-after-redraw";
import { IconButton } from "../../components/IconButton";
import { Link } from "../../components/Link";
import { Notice } from "../../components/Notice";
import { SectionHead } from "../../components/SectionHead";
import { SettingRow } from "../../components/SettingRow";
import { Switch } from "../../components/Switch";
import { countOf } from "../../lib/count";
import { formatShortDay } from "../../lib/days";
import { type AccountDetails, type AlertItem, type EmailFrequency, MOST_ALERTS } from "../../shared/account-types";
import { makeAlert, restartEmails, setAlertRemoved, setFrequency, switchAlert } from "../account/account-store";
import { useShortlist } from "../state/useShortlist";

interface AccountAlertsProps {
  account: AccountDetails;
  canEmail: boolean;
  onRemoved: (alert: AlertItem) => void;
  onFault: (fault: string | null) => void;
}

const FREQUENCY_NAMES: readonly { frequency: EmailFrequency; label: string }[] = [
  { frequency: "daily", label: "Every morning" },
  { frequency: "weekly", label: "Every Monday" },
];

const ALERTS_ID = "your-alerts";

/** What the alert found lately, and how much there is now. */
function newsOf({ newCount, dropCount, matchCount, lastNewsOn, isOn }: AlertItem): string {
  const now = `${matchCount} ${matchCount === 1 ? "matches" : "match"} now`;
  if (!isOn) return "Off. It finds nothing until you turn it on.";
  const news = [
    newCount > 0 && `${newCount} new`,
    dropCount > 0 && countOf(dropCount, "lower rent", "lower rents"),
  ].filter(Boolean);
  if (news.length > 0) return `${news.join(" and ")} this week. ${now}`;
  return lastNewsOn ? `Last news on ${formatShortDay(lastNewsOn)}. ${now}` : `No news yet. ${now}`;
}

function AlertRow({
  alert,
  onRemoved,
  onFault,
}: Pick<AccountAlertsProps, "onRemoved" | "onFault"> & { alert: AlertItem }) {
  const { alertId, name, page, isOn } = alert;
  // The switch moves at once, and goes back when the server refuses.
  const [wanted, setWanted] = useState<boolean | null>(null);
  const turn = async (next: boolean) => {
    setWanted(next);
    onFault(await switchAlert(alertId, next));
    setWanted(null);
  };
  const remove = async () => {
    const fault = await setAlertRemoved(alertId, true);
    onFault(fault);
    if (fault) return;
    onRemoved(alert);
    focusAfterRedraw(() => document.getElementById(ALERTS_ID));
  };
  return (
    <li className="alert-row">
      <span>
        <Link href={page} className="name">
          {name}
        </Link>
        <span className="note">{newsOf(alert)}</span>
      </span>
      <Switch label={`Alert: ${name}`} isLabelHidden isOn={wanted ?? isOn} onChange={(next) => void turn(next)} />
      <IconButton label={`Remove ${name}`} icon="trash" kind="quiet" onClick={() => void remove()} />
    </li>
  );
}

function EmailNotice({ account, canEmail, onFault }: Omit<AccountAlertsProps, "onRemoved">) {
  if (!canEmail) {
    return (
      <Notice title="Emails are not running yet">
        Your alerts look for homes every morning all the same, and this page shows what they found.
      </Notice>
    );
  }
  if (!account.areEmailsStopped) return null;
  return (
    <Notice
      kind="warn"
      title="Emails are stopped"
      actions={<Button onClick={() => void restartEmails().then(onFault)}>Send them again</Button>}
    >
      You stopped them, or your mailbox refused one. This page still shows what your alerts find.
    </Notice>
  );
}

/** "A home opens in a building you saved", until there is an alert for it in the list. */
function SavedAlertOffer({ account, onFault }: Pick<AccountAlertsProps, "account" | "onFault">) {
  const { alerts } = account;
  // The list here is the same as that of the account, and newer.
  const savedCount = useShortlist().buildings.length;
  const isOffered = savedCount > 0 && alerts.length < MOST_ALERTS && !alerts.some(({ kind }) => kind === "saved");
  if (!isOffered) return null;
  const turnOn = async () => {
    onFault(
      await makeAlert({
        kind: "saved",
        name: "Homes in buildings I saved",
        query: "",
        page: "/saved",
        tellsDrops: true,
      }),
    );
    focusAfterRedraw(() => document.getElementById(ALERTS_ID));
  };
  return (
    <SettingRow
      title="Homes in buildings you saved"
      note={`Hear when one opens, or a rent goes down, in any of ${countOf(savedCount, "building", "buildings")}.`}
    >
      <Button icon="bell" onClick={() => void turnOn()}>
        Turn on
      </Button>
    </SettingRow>
  );
}

export function AccountAlerts({ account, canEmail, onRemoved, onFault }: AccountAlertsProps) {
  const { alerts, frequency } = account;
  return (
    <section aria-label="Alerts">
      <EmailNotice account={account} canEmail={canEmail} onFault={onFault} />
      <div id={ALERTS_ID} tabIndex={-1}>
        <SectionHead title="Alerts">
          <span className="note num">{`${alerts.length} of ${MOST_ALERTS}`}</span>
        </SectionHead>
      </div>
      {alerts.length === 0 && (
        <EmptyState
          title="No alerts yet"
          actions={
            <>
              <Link className="btn main" href="/">
                Search homes
              </Link>
              <Link className="btn line" href="/affordable">
                Affordable homes
              </Link>
            </>
          }
        >
          Choose your filters in a search, then press “Email me new homes”.
        </EmptyState>
      )}
      {alerts.length > 0 && (
        <ul className="alert-rows">
          {alerts.map((alert) => (
            <AlertRow key={alert.alertId} alert={alert} onRemoved={onRemoved} onFault={onFault} />
          ))}
        </ul>
      )}
      <SavedAlertOffer account={account} onFault={onFault} />
      {alerts.length > 0 && canEmail && !account.areEmailsStopped && (
        <SettingRow title="How often" note="One email with the news of every alert. No news, no email.">
          <ButtonGroup label="How often">
            {FREQUENCY_NAMES.map(({ frequency: choice, label }) => (
              <Button
                key={choice}
                aria-pressed={choice === frequency}
                onClick={() => void setFrequency(choice).then(onFault)}
              >
                {label}
              </Button>
            ))}
          </ButtonGroup>
        </SettingRow>
      )}
    </section>
  );
}
