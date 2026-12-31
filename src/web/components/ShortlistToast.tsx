import { useState } from "react";
import { Toast } from "../../components/Toast";
import { focusBuildingOrPage } from "../saved/focus";
import { forgetRemoval, undoRemoval, useShortlist } from "../state/useShortlist";

/** What the person must know about their saved buildings, on whichever page it happens. */
export function ShortlistToast({ isOnSavedPage }: { isOnSavedPage: boolean }) {
  const { buildings, lastRemoval, isKept } = useShortlist();
  const [isWarningClosed, setIsWarningClosed] = useState(false);
  if (lastRemoval) {
    const { address, bbl } = lastRemoval.removed;
    const leaveBy = (act: () => void) => () => {
      act();
      focusBuildingOrPage(bbl);
    };
    return (
      <div className="toast-place">
        {/* Its notes come back with it. */}
        <Toast onUndo={leaveBy(undoRemoval)} onClose={leaveBy(forgetRemoval)}>
          {`Removed ${address}`}
        </Toast>
      </div>
    );
  }
  // The Saved page has its own notice about this.
  if (isKept || isOnSavedPage || isWarningClosed || buildings.length === 0) return null;
  return (
    <div className="toast-place">
      <Toast onClose={() => setIsWarningClosed(true)}>
        This browser blocks storage, so your saved buildings go when you close the page
      </Toast>
    </div>
  );
}
