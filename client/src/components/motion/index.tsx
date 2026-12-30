import * as React from "react";
import { cn } from "@/lib/utils";

/*
 * The small movements, in one place. Each one answers a question: what changed, was it accepted,
 * what went wrong. All of them stop when the phone asks for reduced motion (index.css).
 */

const prefersReduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A number that arrives digit by digit. Screen readers hear the whole number once. */
export function PopNumber({ value, className }: { value: string | number; className?: string }) {
  const text = String(value);
  return (
    <span className={cn("tabular whitespace-nowrap", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden key={text}>
        {[...text].map((c, i) => (
          <span key={i} className="pop-digit" style={{ "--i": i } as React.CSSProperties}>
            {c}
          </span>
        ))}
      </span>
    </span>
  );
}

/** Text that changes state ("Save" to "Saved"): the new words come in through a soft blur. */
export function SwapText({ children, className }: { children: string; className?: string }) {
  return (
    <span key={children} className={cn("reveal inline-block", className)}>
      {children}
    </span>
  );
}

/** Words that shimmer while something is being worked out. */
export function ShimmerText({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("shimmer-text", className)}>{children}</span>;
}

/** Shakes its children each time `when` changes to a new error. The last swing is the smallest. */
export function Shake({ when, children, className }: { when: unknown; children: React.ReactNode; className?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!when || !el) return;
    el.classList.remove("shake");
    void el.offsetWidth; // restart the animation
    el.classList.add("shake");
  }, [when]);
  return (
    <div ref={ref} className={className} onAnimationEnd={(e) => e.target === ref.current && ref.current?.classList.remove("shake")}>
      {children}
    </div>
  );
}

/** Done: the ring closes, then the check is drawn. Looks like an old sports stamp, on purpose. */
export function SuccessCheck({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" fill="none" aria-hidden className={cn("size-24", className)}>
      <circle cx="48" cy="48" r="45" pathLength={1} stroke="currentColor" strokeWidth="2.5" className="draw-line" style={{ animationDuration: "0.6s" }} />
      <circle cx="48" cy="48" r="37" fill="currentColor" className="reveal" style={{ animationDelay: "0.35s" }} />
      <path d="M33 49.5 43.5 60 64 38" pathLength={1} stroke="rgb(var(--bg))" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" className="draw-line" style={{ animationDelay: "0.55s" }} />
    </svg>
  );
}

/** "Learn more" arrow: a chevron that grows a line when you hover, focus or press the link around it. */
export function OpenArrow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 16" fill="none" aria-hidden stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={cn("arrow-open h-4 w-5 shrink-0", className)}>
      <path className="shaft" d="M3 8h12" />
      <path className="head" d="m10.5 3.5 4.5 4.5-4.5 4.5" />
    </svg>
  );
}

/** A short burst around its child when `on` turns true by a tap (not when the page opens that way). */
export function Burst({ on, children, className }: { on: boolean; children: React.ReactNode; className?: string }) {
  const was = React.useRef(on);
  const [n, setN] = React.useState(0);
  React.useEffect(() => {
    if (on && !was.current && !prefersReduced()) setN((x) => x + 1);
    was.current = on;
  }, [on]);
  return (
    <span className={cn("relative inline-grid place-items-center", className)}>
      <span key={`c${n}`} className={n ? "animate-[like-pop_0.4s_ease-out]" : undefined}>
        {children}
      </span>
      {n > 0 && (
        <span key={n} aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <i key={i} className={cn("absolute size-1 rounded-full opacity-0", i % 2 ? "bg-ink" : "bg-mark")} style={{ "--a": `${i * 45}deg`, animation: "particle 0.55s ease-out" } as React.CSSProperties} />
          ))}
        </span>
      )}
    </span>
  );
}

/** A gentle 3D tilt toward the mouse. Does nothing on touch or with reduced motion. */
export function Tilt({ children, className, max = 5 }: { children: React.ReactNode; className?: string; max?: number }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse" || prefersReduced()) return;
    const b = el.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width - 0.5;
    const y = (e.clientY - b.top) / b.height - 0.5;
    el.style.transform = `perspective(900px) rotateX(${(-y * max).toFixed(2)}deg) rotateY(${(x * max).toFixed(2)}deg)`;
  };
  const reset = () => ref.current && (ref.current.style.transform = "");
  return (
    <div ref={ref} data-tilt onPointerMove={move} onPointerLeave={reset} className={cn("transition-transform duration-300 ease-spring will-change-transform", className)}>
      {children}
    </div>
  );
}
