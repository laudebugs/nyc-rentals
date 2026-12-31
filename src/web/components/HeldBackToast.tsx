import { useState } from "react";
import { Toast } from "../../components/Toast";
import { useIsHeldBack } from "../lib/fetch-when-allowed";

/** Explains why a page takes up to a minute to load. */
export function HeldBackToast() {
  const isHeldBack = useIsHeldBack();
  const [isClosed, setIsClosed] = useState(false);
  if (!isHeldBack || isClosed) return null;
  return (
    <Toast onClose={() => setIsClosed(true)}>You opened a lot in a short time. The rest loads within a minute</Toast>
  );
}
