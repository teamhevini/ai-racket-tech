import type { MakerNote } from "./racket-profile";

/**
 * A maker's own description of a frame, shown on the compare page under a clear label and never used in a
 * score. 10IS is made by Hevini Sporting, so Hevini's notes say so.
 */
export const MAKER_NOTES: MakerNote[] = [
  {
    brand: "Hevini",
    model: "Solution 1",
    label: "From Hevini, the maker (Hevini Sporting also makes 10IS)",
    lines: [
      "Very stiff, and swings very much like a Pro Staff 97.",
      "The contact is compact.",
      "Polyurethane in the frame damps the vibration, so there's little feedback. Players who love feel probably won't like it.",
      "Manoeuvrable, and you can still feel some of the ball.",
      "The founder still uses a dampener, but many players don't.",
    ],
  },
];
