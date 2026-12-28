import { useCallback, useLayoutEffect, useRef } from "react";

// Keep memoized consumers (such as the 3D canvas) independent of changing closures
// while ensuring event callbacks always invoke the latest committed handler.
export function useLatestHandler<Args extends unknown[]>(
  handler: (...args: Args) => void,
) {
  const handlerRef = useRef(handler);
  useLayoutEffect(() => {
    handlerRef.current = handler;
  });
  return useCallback((...args: Args) => handlerRef.current(...args), []);
}
