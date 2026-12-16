import * as React from "react";
import { cn } from "@/lib/utils";

const lines = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const MAINS = lines(24, 136, 9).map((x) => `M${x} 0V200`).join("");
const CROSSES = lines(16, 187, 9).map((y) => `M0 ${y}H160`).join("");

/**
 * A plain line drawing of a racket. Stands in while the 3D racket loads, and wherever
 * more than one racket is on screen (only one live 3D racket runs at a time).
 * Colors come from the text color; `accent` paints the frame stripes and the grip.
 */
export function RacketDrawing({ className, accent = "rgb(var(--surface))", strings = 0.45 }: { className?: string; accent?: string; strings?: number }) {
  const id = React.useId();
  return (
    <svg viewBox="4 8 152 356" fill="none" aria-hidden className={cn("h-full w-auto", className)}>
      <clipPath id={id}>
        <ellipse cx="80" cy="102" rx="60" ry="80" />
      </clipPath>
      <path clipPath={`url(#${id})`} d={MAINS + CROSSES} stroke="currentColor" strokeOpacity={strings} strokeWidth="1.1" />
      <ellipse cx="80" cy="102" rx="64" ry="84" stroke="currentColor" strokeWidth="9" />
      <path d="M34 160a64 84 0 0 1-17-48M126 44a64 84 0 0 1 17 48" stroke={accent} strokeWidth="9" />
      <path d="M44 168C58 200 70 214 72 246M116 168C102 200 90 214 88 246" stroke="currentColor" strokeWidth="9" strokeLinecap="round" />
      <path d="M80 244V352" stroke="currentColor" strokeWidth="19" strokeLinecap="round" />
      <path d="M80 272V350" stroke={accent} strokeWidth="19" strokeLinecap="round" />
    </svg>
  );
}
