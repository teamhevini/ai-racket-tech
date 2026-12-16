import { useEffect, useSyncExternalStore } from "react";

type Theme = "light" | "dark";

const KEY = "10is-theme";
const root = document.documentElement;

const current = (): Theme => (root.dataset.theme === "dark" ? "dark" : "light");

/** Set while a full-screen view is open (useEdgeColor), so a day/night change doesn't paint over it. */
let held: string | null = null;

/** Phones paint the strips above and below the page in this color, so it has to match the page. */
function setEdge() {
  const color = held ?? `rgb(${getComputedStyle(root).getPropertyValue("--bg").trim().split(/\s+/).join(", ")})`;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
}

function apply(t: Theme) {
  root.dataset.theme = t;
  setEdge();
}

function saved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // private mode
  }
}

function setTheme(t: Theme) {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* private mode */
  }
  apply(t);
}

// Follow the phone until the player picks a theme themselves.
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
  if (!saved()) apply(e.matches ? "dark" : "light");
});

/** The theme lives on <html data-theme>, so every switch on the page shows the same thing. */
function subscribe(onChange: () => void) {
  const seen = new MutationObserver(onChange);
  seen.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  return () => seen.disconnect();
}

const toggle = () => setTheme(current() === "dark" ? "light" : "dark");

export function useTheme() {
  return { theme: useSyncExternalStore(subscribe, current), setTheme, toggle };
}

/** For full-screen views that are always one color, whatever the theme. Goes back when they close. */
export function useEdgeColor(color: string) {
  useEffect(() => {
    held = color;
    setEdge();
    return () => {
      held = null;
      setEdge();
    };
  }, [color]);
}
