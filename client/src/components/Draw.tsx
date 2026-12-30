import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * A line icon that draws itself in once. Give it a new `key` to play it again
 * (the tab bar does this when a tab is tapped). Off under reduced motion (index.css).
 */
export function Draw({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = React.useRef<HTMLSpanElement>(null);
  React.useLayoutEffect(() => {
    ref.current?.querySelectorAll("svg > *").forEach((el) => el.setAttribute("pathLength", "1"));
  }, []);
  return (
    <span ref={ref} aria-hidden className={cn("draw-icon grid place-items-center", className)}>
      {children}
    </span>
  );
}
