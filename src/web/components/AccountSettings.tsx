import { useState } from "react";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Link } from "../../components/Link";
import { SectionHead } from "../../components/SectionHead";
import { SettingRow } from "../../components/SettingRow";
import { countOf } from "../../lib/count";
import { formatShortDay } from "../../lib/days";
import type { AccountDetails } from "../../shared/account-types";
import { deleteAccount, signOut, signOutDevice } from "../account/account-store";
import { useShortlist } from "../state/useShortlist";

interface AccountSettingsProps {
  account: AccountDetails;
  onFault: (fault: string | null) => void;
}

/** The devices, and what the person can do with the account itself. */
export function AccountSettings({ account, onFault }: AccountSettingsProps) {
  const [isAsking, setIsAsking] = useState(false);
  const savedCount = useShortlist().buildings.length;
  return (
    <>
      <section aria-label="Devices">
        <SectionHead title="Devices">
          <Link href="/saved">{countOf(savedCount, "saved building", "saved buildings")}</Link>
        </SectionHead>
        {account.devices.map(({ deviceId, name, isThisOne, lastUsedOn }) => (
          <SettingRow
            key={deviceId}
            title={name}
            note={isThisOne ? "This device" : `Last used on ${formatShortDay(lastUsedOn)}`}
          >
            {isThisOne ? (
              <Button onClick={() => void signOut().then(onFault)}>Sign out</Button>
            ) : (
              <Button aria-label={`Sign out ${name}`} onClick={() => void signOutDevice(deviceId).then(onFault)}>
                Sign out
              </Button>
            )}
          </SettingRow>
        ))}
        <p className="note">After you sign out, the saved buildings stay in that browser.</p>
      </section>
      <section aria-label="Your data">
        <SectionHead title="Your data">
          <Link href="/privacy">Privacy policy</Link>
        </SectionHead>
        <SettingRow title="Download my data" note="One file with your alerts, saved buildings and notes.">
          <a className="btn line" href="/api/account/data" download>
            Download
          </a>
        </SettingRow>
        <SettingRow title="Delete my account" note="Removes your alerts, saved buildings and notes from our servers.">
          <Button kind="danger" aria-haspopup="dialog" onClick={() => setIsAsking(true)}>
            Delete
          </Button>
        </SettingRow>
      </section>
      <ConfirmDialog
        isOpen={isAsking}
        title="Delete your account?"
        text="Your alerts and the emails stop, and every device is signed out. The buildings saved in this browser stay here."
        confirmLabel="Delete my account"
        cancelLabel="Keep it"
        onCancel={() => setIsAsking(false)}
        onConfirm={() => {
          setIsAsking(false);
          void deleteAccount().then(onFault);
        }}
      />
    </>
  );
}
