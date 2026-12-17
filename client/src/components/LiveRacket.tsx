import * as React from "react";
import { cn } from "@/lib/utils";
import { RacketDrawing } from "./RacketDrawing";
import { isSolutionOne } from "./solution-one/art";
import { SolutionOne } from "./solution-one/SolutionOne";

const load = () => import("@/components/holo/HoloRacket");
const HoloRacket = React.lazy(load);

function canDraw3D() {
  try {
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return false;
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

class KeepDrawing extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface LiveRacketProps {
  brand?: string | null;
  model?: string | null;
  headSize?: string | number | null;
  pattern?: string | null;
  className?: string;
}

/** The player's own racket in 3D. A Solution 1 is the real model; any other is drawn from its specs. */
export function LiveRacket(props: LiveRacketProps) {
  if (isSolutionOne(props)) return <SolutionOne className={cn("relative", props.className)} />;
  return <DrawnLive {...props} />;
}

/**
 * The page's words come first: the 3D code loads once the
 * browser is idle, and the line drawing holds the place until then. It stays if the phone
 * can't do 3D, is saving data, or we don't know the frame.
 */
function DrawnLive({
  brand,
  model,
  headSize,
  pattern,
  className,
}: LiveRacketProps) {
  const known = !!(brand || model);
  const [start, setStart] = React.useState(false);
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    if (!known || !canDraw3D()) return;
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 600));
    const cancel = window.cancelIdleCallback ?? window.clearTimeout;
    const id = idle(() => setStart(true), { timeout: 2500 });
    return () => cancel(id as number);
  }, [known]);

  const head = parseFloat(String(headSize ?? "")) || null;
  // Stable props, so a refetch doesn't rebuild the 3D scene.
  const racket = React.useMemo(() => ({ brand: brand ?? "", model: model ?? "" }), [brand, model]);
  const specs = React.useMemo(() => ({ headSize: head, pattern }), [head, pattern]);
  const done = React.useCallback(() => setReady(true), []);

  return (
    <div className={cn("relative", className)}>
      <div className={cn("absolute inset-0 flex items-center justify-center transition-opacity duration-500", ready && "opacity-0")}>
        <RacketDrawing className="h-[82%]" />
      </div>
      {start && (
        <KeepDrawing>
          <React.Suspense fallback={null}>
            <div className={cn("absolute inset-0 transition-opacity duration-500", ready ? "opacity-100" : "opacity-0")}>
              <HoloRacket compact showLabels={false} showHint={false} className="h-full" racket={racket} specs={specs} />
              <Ready onReady={done} />
            </div>
          </React.Suspense>
        </KeepDrawing>
      )}
    </div>
  );
}

/** Mounts together with the 3D racket, so this fires once it has had a moment to draw its first frame. */
function Ready({ onReady }: { onReady: () => void }) {
  React.useEffect(() => {
    const id = setTimeout(onReady, 200);
    return () => clearTimeout(id);
  }, [onReady]);
  return null;
}
