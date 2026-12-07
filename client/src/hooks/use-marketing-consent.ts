import * as React from "react";
import { isGdpr } from "@shared/countries";

/**
 * The marketing-email box on sign-up. In the US it starts ticked, as it always has.
 * In the UK, EU/EEA and Switzerland it starts unticked: GDPR and the UK's PECR only
 * count a box the person ticked themselves as consent. If they change country before
 * touching the box, its starting state follows the new country.
 */
export function useMarketingConsent(country: string) {
  const touched = React.useRef(false);
  const [checked, setChecked] = React.useState(() => !isGdpr(country));
  React.useEffect(() => {
    if (!touched.current) setChecked(!isGdpr(country));
  }, [country]);
  const onChange = (v: boolean) => {
    touched.current = true;
    setChecked(v);
  };
  return [checked, onChange] as const;
}
