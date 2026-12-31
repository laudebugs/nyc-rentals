import { useCallback, useEffect, useRef } from "react";

const PAUSE_MS = 300;

/**
 * Applies typed text once typing pauses. `flush` applies what still waits at once, and so does closing the part, so
 * nothing typed is ever lost.
 */
export function useApplyAfterPause<Value>(apply: (value: Value) => void) {
  const applyRef = useRef(apply);
  const waiting = useRef<{ value: Value; timer: ReturnType<typeof setTimeout> } | null>(null);
  useEffect(() => {
    applyRef.current = apply;
  }, [apply]);

  const cancel = useCallback(() => {
    clearTimeout(waiting.current?.timer);
    waiting.current = null;
  }, []);
  const flush = useCallback(() => {
    if (!waiting.current) return;
    const { value } = waiting.current;
    cancel();
    applyRef.current(value);
  }, [cancel]);
  const applyLater = useCallback(
    (value: Value) => {
      cancel();
      waiting.current = { value, timer: setTimeout(flush, PAUSE_MS) };
    },
    [cancel, flush],
  );
  useEffect(() => flush, [flush]);
  return { applyLater, flush, cancel };
}
