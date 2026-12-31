import { Button } from "./Button";
import { Notice } from "./Notice";

export function InstallLine({ onInstall, onDismiss }: { onInstall: () => void; onDismiss: () => void }) {
  return (
    <Notice
      icon="home"
      title="Put this app on your home screen"
      actions={
        <>
          <Button kind="main" onClick={onInstall}>
            Add it
          </Button>
          <Button kind="text" onClick={onDismiss}>
            Not now
          </Button>
        </>
      }
    >
      Your saved homes then open without a connection.
    </Notice>
  );
}
