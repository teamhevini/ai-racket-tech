/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

const SANS = ["-apple-system", "BlinkMacSystemFont", '"SF Pro Text"', "Inter", "system-ui", "sans-serif"];

module.exports = {
  // A tap on a phone must not leave the hover color behind.
  future: { hoverOnlyWhenSupported: true },
  darkMode: ["class", '[data-theme="dark"]'],
  content: ["./client/src/**/*.{ts,tsx}", "./client/index.html"],
  theme: {
    extend: {
      colors: {
        // Surfaces
        bg: v("bg"),
        surface: v("surface"),
        "surface-2": v("surface-2"),
        line: v("line"),
        // Text
        ink: v("ink"),
        muted: v("muted"),
        faint: v("faint"),
        // Brand + tennis accents
        brand: { DEFAULT: v("brand"), ink: v("brand-ink"), soft: v("brand-soft") },
        mark: v("mark"),
        danger: v("danger"),
        ok: v("ok"),
        grass: { DEFAULT: v("grass"), soft: v("grass-soft") },
        ball: { DEFAULT: v("ball"), ink: v("ball-ink"), muted: v("ball-muted"), deep: v("ball-deep"), light: v("ball-light") },
        sun: { DEFAULT: v("sun"), muted: v("sun-muted") },
        navy: { DEFAULT: v("navy"), muted: v("navy-muted"), line: v("navy-line") },
        panel: { DEFAULT: v("panel"), ink: v("panel-ink"), muted: v("panel-muted") },
        clay: { DEFAULT: v("clay"), soft: v("clay-soft") },
        hard: { DEFAULT: v("hard"), soft: v("hard-soft") },
        // Command centre scoreboard slab
        board: { DEFAULT: v("board"), 2: v("board-2"), ink: v("board-ink"), muted: v("board-muted"), line: v("board-line") },
        // shadcn-compatible aliases used by the few Radix primitives we keep
        border: v("line"),
        background: v("bg"),
        foreground: v("ink"),
      },
      // Red as text needs a lighter shade at night than red buttons do.
      textColor: { brand: { DEFAULT: v("brand-text"), ink: v("brand-ink"), soft: v("brand-soft") } },
      // The phone's own typeface (San Francisco on Apple devices), Inter everywhere else.
      fontFamily: {
        sans: SANS,
        display: SANS,
        mono: SANS,
      },
      fontSize: {
        "2xs": ["0.6875rem", { lineHeight: "1rem", letterSpacing: "0.02em" }],
      },
      borderRadius: {
        xl: "0.875rem",
        "2xl": "1.125rem",
        "3xl": "1.375rem",
      },
      boxShadow: {
        // Cards are flat: white on court white does the separating.
        card: "0 0 #0000",
        lift: "0 2px 0 rgb(var(--shadow) / 0.04), 0 18px 40px -18px rgb(var(--shadow) / 0.35)",
        glow: "0 0 0 4px rgb(var(--ink) / 0.12)",
      },
      transitionTimingFunction: {
        spring: "cubic-bezier(0.22, 1, 0.36, 1)",
        ios: "cubic-bezier(0.32, 0.72, 0, 1)",
      },
      keyframes: {
        "fade-up": { from: { opacity: "0", transform: "translateY(8px)" }, to: { opacity: "1", transform: "none" } },
        shimmer: { from: { backgroundPosition: "-400px 0" }, to: { backgroundPosition: "400px 0" } },
        bounce: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-14px)" },
        },
      },
      animation: {
        "ring-sweep": "ring-sweep 1.5s linear infinite",
        "wait-dot": "wait-dot 1.1s ease-in-out infinite",
        "fade-up": "fade-up 0.5s cubic-bezier(0.22, 1, 0.36, 1) both",
        shimmer: "shimmer 1.4s linear infinite",
        "ball-bounce": "bounce 0.9s cubic-bezier(0.5, 0, 0.5, 1) infinite",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
};
