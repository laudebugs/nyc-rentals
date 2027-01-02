import { useEffect, useRef } from "react";
import { Button } from "../../components/Button";
import { Link } from "../../components/Link";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import { formatAddress } from "../../lib/address";
import type { BuildingDetailResponse } from "../../shared/types";
import { buildingApiAddress } from "../lib/api-addresses";
import { useJson } from "../lib/useJson";
import { BuildingDetails } from "./BuildingDetails";

interface BuildingDrawerProps {
  bbl: string;
  /** On a phone, whether the list side shows instead of the map. A wide screen shows both and does not use this. */
  isListView: boolean;
  /** False for a building that the link itself named, when nobody has pressed anything yet. */
  takesFocus: boolean;
  backWords: string;
  onClose: () => void;
}

const isTextField = (target: EventTarget) =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

/** Everything about one building. It takes the place of the list, so the map stays in use beside it. */
export function BuildingDrawer({ bbl, isListView, takesFocus, backWords, onClose }: BuildingDrawerProps) {
  const { data, isLoading, hasFailed, isMissing, retry } = useJson<BuildingDetailResponse>(buildingApiAddress(bbl));
  const headingRef = useRef<HTMLHeadingElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a phone the heading takes the focus only once it shows.
  useEffect(() => {
    if (takesFocus) headingRef.current?.focus();
  }, [isListView, takesFocus]);
  const address = !isLoading && !hasFailed && data ? formatAddress(data.building.address) : "Building";
  return (
    <section
      className="building-drawer"
      aria-label="Building details"
      onKeyDown={(event) => {
        // In a text field Escape would throw away the message being written.
        if (event.key === "Escape" && !isTextField(event.target)) onClose();
      }}
    >
      <Button kind="text" icon="back" onClick={onClose}>
        {backWords}
      </Button>
      <h2 ref={headingRef} tabIndex={-1}>
        {isMissing ? "No such building" : address}
      </h2>
      {isLoading && <LoadingRows label="Looking for the building" count={4} />}
      {isMissing && <p>We have no building at this link. Search for its address instead.</p>}
      {hasFailed && !isMissing && (
        <Notice
          kind="error"
          title="This building did not load"
          actions={<Button onClick={retry}>Load it again</Button>}
        >
          Check your connection, then try again.
        </Notice>
      )}
      {!isLoading && !hasFailed && data && (
        <>
          <BuildingDetails detail={data} />
          <p className="city-pages">
            <Link href={`/buildings/${bbl}`}>This building’s own page, to share</Link>
          </p>
        </>
      )}
    </section>
  );
}
