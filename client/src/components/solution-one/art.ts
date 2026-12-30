import { resolveFrameProfile, type RacketLike } from "@shared/frame-profiles";

export type Grip = "white" | "leather";

/** Solution 1 is our own racket and the only one with a real 3D model. Every other racket keeps its drawing. */
export const isSolutionOne = (r: RacketLike | null | undefined) => !!r && !!(r.brand || r.model) && !!resolveFrameProfile(r).hevini;
