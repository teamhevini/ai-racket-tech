import { useEffect, useRef } from "react";

/**
 * Runs when the browser brings this page back exactly as it was left, for example with Back from the payment
 * page. Nothing reloads then, so anything still "loading" has to be switched off by hand.
 */
export function usePageRestored(onRestored: () => void) {
  const latest = useRef(onRestored);
  latest.current = onRestored;
  useEffect(() => {
    const on = (e: PageTransitionEvent) => e.persisted && latest.current();
    window.addEventListener("pageshow", on);
    return () => window.removeEventListener("pageshow", on);
  }, []);
}
