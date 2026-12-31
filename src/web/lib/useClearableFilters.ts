import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Clears typed text along with the filters. A field applies its text a moment after the typing, also when it goes away,
 * so text typed just before "Clear all" would come back as a filter. Give the fields `key={clearCount}`: they start
 * afresh, and what they still apply on the way out is ignored.
 */
export function useClearableFilters<Change>(onChange: (change: Change) => void, onClear: () => void) {
  const [clearCount, setClearCount] = useState(0);
  const isClearing = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs after the old fields have gone.
  useEffect(() => {
    isClearing.current = false;
  }, [clearCount]);
  const change = useCallback(
    (next: Change) => {
      if (!isClearing.current) onChange(next);
    },
    [onChange],
  );
  const clear = useCallback(() => {
    isClearing.current = true;
    setClearCount((count) => count + 1);
    onClear();
  }, [onClear]);
  return { clearCount, change, clear };
}
