import { Button } from "./Button";
import { Notice } from "./Notice";

export function UpdateLine({ onUpdate }: { onUpdate: () => void }) {
  return (
    <Notice title="A newer version is ready" actions={<Button onClick={onUpdate}>Load it now</Button>}>
      It loads when you next open the app, or now.
    </Notice>
  );
}
