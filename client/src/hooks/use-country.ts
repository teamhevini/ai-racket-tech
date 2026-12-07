import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { countryOf, guessCountry, isCountry } from "@shared/countries";
import { api } from "@/lib/api";
import type { Me } from "@/lib/types";
import { useMe } from "./use-me";

/**
 * Which country the person is in. Signed in: their account's (the US for every
 * account from before 10IS went worldwide). Signed out: what they picked on this
 * device, else a guess from the browser's time zone and languages. The guess is
 * only a starting value for pickers; it is never stored or sent on its own.
 */

const STORE = "10is-country";
const listeners = new Set<() => void>();
function stored(): string | null {
  try {
    const v = localStorage.getItem(STORE);
    return isCountry(v) ? v!.toUpperCase() : null;
  } catch {
    return null;
  }
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function browserCountry(): string {
  let tz: string | undefined;
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    /* old browser */
  }
  return guessCountry(typeof navigator !== "undefined" ? navigator.languages : [], tz);
}

export function useCountry() {
  const { me, signedIn } = useMe();
  const qc = useQueryClient();
  const local = React.useSyncExternalStore(subscribe, stored, () => null);
  const country = signedIn && me.country ? countryOf(me.country) : local ?? browserCountry();

  const setCountry = React.useCallback(
    async (next: string) => {
      const c = countryOf(next);
      try {
        localStorage.setItem(STORE, c);
      } catch {
        /* private mode */
      }
      listeners.forEach((l) => l());
      if (signedIn) {
        const updated = await api<Me>("PATCH", "/api/account/preferences", { country: c });
        qc.setQueryData(["/api/auth/me"], (old: Me | undefined) => (old ? { ...old, ...updated } : updated));
        qc.invalidateQueries({ queryKey: ["/api/account/location"] });
      }
    },
    [signedIn, qc],
  );

  return { country, setCountry, chosen: (signedIn && !!me.country) || !!local };
}
