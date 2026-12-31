import { Toast } from "../../components/Toast";
import { forgetRemoval, undoRemoval, useShortlist } from "../state/useShortlist";

/** After a building is taken out of the saved ones, on whichever page that happened. Its notes come back with it. */
export function RemovalToast() {
  const { lastRemoval } = useShortlist();
  if (!lastRemoval) return null;
  return (
    <div className="toast-place">
      <Toast onUndo={undoRemoval} onClose={forgetRemoval}>
        {`Removed ${lastRemoval.removed.address}`}
      </Toast>
    </div>
  );
}
