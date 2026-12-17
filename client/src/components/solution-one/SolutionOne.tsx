import * as React from "react";
import { useTranslation } from "react-i18next";
import { ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCallouts, type Callout } from "@/components/holo/callouts";
import frontUrl from "@/assets/solution-one/front-white.webp";
import whiteUrl from "@/assets/solution-one/hero-white.webp";
import uprightUrl from "@/assets/solution-one/upright-white.webp";
import leatherUrl from "@/assets/solution-one/hero-leather.webp";
import { cn } from "@/lib/utils";
import type { Grip } from "./art";
import type { Stage } from "./stage";

const STILL: Record<Grip, string> = { white: whiteUrl, leather: leatherUrl };
/** Half width, half height and center of the head (cm), for the spec labels. */
export const HEAD = { rx: 12.9, ry: 17.2, cy: 50 };
/** Up close the racket runs past its box, so it melts away at the edges like pages do under the top bar. */
const FADE =
  "[mask-composite:intersect] [mask-image:linear-gradient(to_bottom,transparent,#000_12%,#000_88%,transparent),linear-gradient(to_right,transparent,#000_8%,#000_92%,transparent)]";
const NO_CALLOUTS: Callout[] = [];

function canDraw3D() {
  try {
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return false;
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext(); // phones allow only a few at a time
    return !!gl;
  } catch {
    return false;
  }
}

/** The racket from the front, as a small picture. Used while a page loads and where a live one isn't needed. */
export function SolutionOneStill({ className }: { className?: string }) {
  return <img src={frontUrl} width={271} height={700} alt="" aria-hidden decoding="async" draggable={false} className={cn("h-full w-auto select-none object-contain", className)} />;
}

/**
 * The Hevini Solution 1 in 3D: drag to turn, pinch or double tap to zoom, tap the strings.
 * A picture in exactly the same pose shows first. The 3D code and model load once this is near the screen and the
 * browser is idle, then take over without a jump. The picture stays if the phone can't do 3D or is saving data.
 */
export function SolutionOne({
  grip = "white",
  className,
  upright,
  zoomButton,
  callouts = NO_CALLOUTS,
  hint,
  eager,
}: {
  grip?: Grip;
  className?: string;
  /** Standing straight, for side by side views and spec labels. Comes with the white overgrip. */
  upright?: boolean;
  /** A button to look closer, for people who don't pinch. */
  zoomButton?: boolean;
  /** Spec labels pinned to the racket. */
  callouts?: Callout[];
  /** Says "Drag to spin" until someone does. */
  hint?: boolean;
  /** The picture is the first thing on the page, so load it first. */
  eager?: boolean;
}) {
  const { t } = useTranslation("home");
  const box = React.useRef<HTMLDivElement>(null);
  const host = React.useRef<HTMLDivElement>(null);
  const stage = React.useRef<Stage | null>(null);
  const wanted = React.useRef(grip);
  const [live, setLive] = React.useState(false);
  const [zoomed, setZoomed] = React.useState(false);
  const [touched, setTouched] = React.useState(false);
  const labels = useCallouts(callouts);
  const place = labels.place;

  React.useEffect(() => {
    if (!canDraw3D()) return;
    let gone = false;
    let idle = 0;
    const later = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 300));
    const never = window.cancelIdleCallback ?? window.clearTimeout;
    const start = async () => {
      try {
        const { createStage } = await import("./stage");
        if (gone) return;
        const s = createStage(host.current!, {
          grip: wanted.current,
          upright,
          still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          onFrame: place,
          onZoom: setZoomed,
          onTouch: () => setTouched(true),
        });
        stage.current = s;
        await s.ready;
        // In a background tab nothing is painted yet, so the picture stays until a real frame can take its place.
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
        if (gone) return;
        setLive(true);
        s.setGrip(wanted.current).catch(() => {});
      } catch {
        stage.current?.dispose(); // no signal, or no 3D: the picture stays
        stage.current = null;
      }
    };
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        idle = later(start, { timeout: 1500 }) as number;
      },
      { rootMargin: "200px" },
    );
    io.observe(box.current!);
    return () => {
      gone = true;
      io.disconnect();
      never(idle);
      stage.current?.dispose();
      stage.current = null;
      setLive(false);
      setZoomed(false);
    };
  }, [place, upright]);

  React.useEffect(() => {
    wanted.current = grip;
    stage.current?.setGrip(grip).catch(() => {});
  }, [grip]);

  const keys = (e: React.KeyboardEvent) => {
    const s = stage.current;
    if (!s || e.target !== e.currentTarget) return;
    if (e.key === "ArrowLeft") s.turn(-0.5);
    else if (e.key === "ArrowRight") s.turn(0.5);
    else if (e.key === "+" || e.key === "=") s.zoom(true);
    else if (e.key === "-" || e.key === "Escape") s.zoom(false);
    else return;
    e.preventDefault();
  };

  return (
    <div ref={box} className={cn("relative select-none", className)}>
      <div
        role="img"
        tabIndex={live ? 0 : undefined}
        onKeyDown={keys}
        aria-label={t(live ? "solution.aria" : "solution.ariaStill", { grip: t(`solution.${grip}`) })}
        className={cn("absolute inset-0 rounded-3xl", hint && "bottom-10")}
      >
        {(["white", "leather"] as const).map(
          (g) =>
            (g === "white" || grip === g) && (
              <img
                key={g}
                src={upright ? uprightUrl : STILL[g]}
                alt=""
                width={upright ? 450 : 735}
                height={1080}
                draggable={false}
                decoding="async"
                {...(eager && g === "white" ? { fetchpriority: "high" } : { loading: "lazy" as const })}
                className={cn("absolute inset-0 h-full w-full object-contain transition-opacity", live ? "opacity-0 delay-200 duration-200" : g === grip ? "duration-300" : "opacity-0 duration-300")}
              />
            ),
        )}
        <div ref={host} className={cn("absolute inset-0 cursor-grab transition-opacity duration-200 active:cursor-grabbing", !live && "opacity-0", zoomed && FADE)} />
      </div>
      {live && labels.layer}
      {hint && live && (
        <p className={cn("pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink/80 px-3 py-1 text-[0.6875rem] font-medium text-bg transition-opacity duration-300", touched && "opacity-0")}>{t("solution.hint")}</p>
      )}
      {zoomButton && live && (
        <Button
          variant="secondary"
          size="icon"
          className="reveal absolute bottom-0 right-4 bg-surface sm:right-0"
          aria-label={t(zoomed ? "solution.zoomOut" : "solution.zoomIn")}
          onClick={() => stage.current?.zoom(!zoomed)}
        >
          {zoomed ? <ZoomOut strokeWidth={1.75} /> : <ZoomIn strokeWidth={1.75} />}
        </Button>
      )}
    </div>
  );
}
