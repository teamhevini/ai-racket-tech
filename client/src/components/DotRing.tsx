import * as React from "react";
import { cn } from "@/lib/utils";

const DOTS = 30;
/** x and y of each dot as a share of the box, starting at the top and going clockwise. */
const POSITIONS = Array.from({ length: DOTS }, (_, i) => {
  const a = (i / DOTS) * 2 * Math.PI - Math.PI / 2;
  return [50 + 47 * Math.cos(a), 50 + 47 * Math.sin(a)] as const;
});

/**
 * A ring of 30 dots: one lit dot for each day left (30 or more lights them all).
 * While `loading`, the dots light one after another; that only lasts as long as the data takes.
 */
export function DotRing({
  days,
  loading,
  tone = "lime",
  dot = 7,
  className,
  children,
}: {
  days: number | null;
  loading?: boolean;
  /** "lime" sits on the lime card, "card" on a normal surface. */
  tone?: "lime" | "card";
  dot?: number;
  className?: string;
  children?: React.ReactNode;
}) {
  const lit = Math.max(0, Math.min(DOTS, days ?? 0));
  const base = tone === "lime" ? "bg-[#A6BD30]" : "bg-line";
  const on = tone === "lime" ? "bg-ball-ink" : "bg-[#5F7212] dark:bg-ball";
  return (
    <div className={cn("relative aspect-square shrink-0", className)} aria-hidden>
      {POSITIONS.map(([x, y], i) => (
        <span
          key={i}
          className={cn("absolute -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full", base)}
          style={{ left: `${x}%`, top: `${y}%`, width: dot, height: dot }}
        >
          <span
            className={cn("block size-full rounded-full transition-opacity duration-500", on, loading ? "animate-ring-sweep" : i < lit ? "opacity-100" : "opacity-0")}
            style={loading ? { animationDelay: `${i * 50}ms`, opacity: 0 } : { transitionDelay: `${i * 12}ms` }}
          />
        </span>
      ))}
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

/** Three pulsing dots, shown where a number is about to appear. */
export function WaitDots({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex gap-2", className)} aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-3 animate-wait-dot rounded-full bg-current" style={{ animationDelay: `${i * 180}ms` }} />
      ))}
    </span>
  );
}
