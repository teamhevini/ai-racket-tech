import * as React from "react";
import { useSpecLabels, type HoloSpecs } from "@/components/holo/callouts";
import { isSolutionOne } from "@/components/solution-one/art";
import { HEAD, SolutionOne } from "@/components/solution-one/SolutionOne";
import type { RacketLike } from "@shared/frame-profiles";

const HoloRacket = React.lazy(() => import("@/components/holo/HoloRacket"));

export interface HoloProps {
  specs: HoloSpecs;
  className?: string;
  compact?: boolean;
  /** The frame to draw. Null or unknown draws a neutral frame. */
  racket: RacketLike | null;
  /** Spec callouts around the frame; off where the page already lists the specs. */
  showLabels?: boolean;
  /** The "Drag to spin" pill; off where the page says it once for several frames. */
  showHint?: boolean;
  /** Our racket stands straight, to match the others beside it. */
  upright?: boolean;
}

/** A racket in 3D. Our own Solution 1 is the real model; every other brand is drawn from its specs. */
export function Racket3D({ fallback = null, ...props }: HoloProps & { fallback?: React.ReactNode }) {
  if (isSolutionOne(props.racket)) return <OurRacket {...props} />;
  return (
    <React.Suspense fallback={fallback}>
      <HoloRacket {...props} />
    </React.Suspense>
  );
}

function OurRacket({ specs, className, compact, showLabels = true, showHint = true, upright }: HoloProps) {
  return <SolutionOne upright={upright || showLabels} className={className} callouts={useSpecLabels(specs, HEAD, showLabels, compact)} hint={showHint} />;
}
