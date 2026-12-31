import { useState } from "react";
import { BottomSheet } from "../components/BottomSheet";
import { BusyLine } from "../components/BusyLine";
import { Button } from "../components/Button";
import { Checkbox } from "../components/Checkbox";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { LoadingRows } from "../components/LoadingRows";
import { Notice } from "../components/Notice";
import { OfflineLine } from "../components/OfflineLine";
import { ProgressBar } from "../components/ProgressBar";
import { Toast } from "../components/Toast";
import { Part, Sample, Samples } from "./Specimen";

function Layers() {
  const [isAsking, setIsAsking] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [hasPets, setHasPets] = useState(false);
  const [hasToast, setHasToast] = useState(true);
  return (
    <Part title="ConfirmDialog, BottomSheet and Toast" note="A dialog asks only before what cannot be undone.">
      <Samples>
        <Button kind="danger" onClick={() => setIsAsking(true)}>
          Delete the list
        </Button>
        <Button icon="filter" onClick={() => setIsSheetOpen(true)}>
          Open the filters
        </Button>
        {hasToast ? (
          <Toast onUndo={() => setHasToast(false)} onClose={() => setHasToast(false)}>
            Removed from Top picks
          </Toast>
        ) : (
          <Button onClick={() => setHasToast(true)}>Show the toast</Button>
        )}
      </Samples>
      <ConfirmDialog
        isOpen={isAsking}
        title="Delete the list Near work?"
        text="It has 6 homes. This cannot be undone."
        cancelLabel="Keep it"
        confirmLabel="Yes, delete it"
        onCancel={() => setIsAsking(false)}
        onConfirm={() => setIsAsking(false)}
      />
      <BottomSheet isOpen={isSheetOpen} title="Filters" onClose={() => setIsSheetOpen(false)}>
        <Checkbox label="Pets are welcome" checked={hasPets} onChange={setHasPets} />
      </BottomSheet>
    </Part>
  );
}

export function Feedback() {
  return (
    <>
      <div className="cols">
        <Part title="Notice" note="A mark, words, and a hairline. No box.">
          <Notice title="Listings are from 30 December">Newer ones may be online.</Notice>
          <Notice kind="ok" title="Your letter was sent">
            To Vivmark Residential Management, by their form.
          </Notice>
          <Notice kind="warn" title="This rent is far below the area">
            See it in person before you pay anything.
          </Notice>
          <Notice kind="error" title="The letter was not sent" actions={<Button>Send it again</Button>}>
            Their form did not answer. Your words are saved.
          </Notice>
        </Part>
        <div>
          <Part title="EmptyState" note="Says why, and offers the smallest way out.">
            <EmptyState
              title="No homes match"
              actions={
                <>
                  <Button kind="main">Raise it to $4,000</Button>
                  <Button kind="text">Clear the filters</Button>
                </>
              }
            >
              The rent limit rules out the most: 14 more homes open up at $4,000.
            </EmptyState>
          </Part>
          <Part title="OfflineLine">
            <OfflineLine savedAt="09:40" />
          </Part>
        </div>
      </div>
      <Part title="Loading">
        <LoadingRows label="Loading homes" />
        <Samples>
          <Sample name="BusyLine">
            <BusyLine>Looking for homes</BusyLine>
          </Sample>
          <Sample name="ProgressBar">
            <ProgressBar label="Saving for offline use" done={64} total={100} />
          </Sample>
        </Samples>
      </Part>
      <Layers />
    </>
  );
}
