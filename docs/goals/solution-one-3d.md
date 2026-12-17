# Goal prompt: Solution 1 3D model on the 10IS front page

Status: DRAFT, written 2026-12-16. Not started.

```
I want the first thing a new visitor sees on 10is.app to be our own Hevini Solution 1 racket as a real 3D model they can spin, zoom and play with, made from the Blender files I built. Right now the front page is organised but boring, and this turns it into something people remember. Solution 1 is our brand and our domain, so it is the only racket that gets a full 3D model until we sign contracts with other brands. Every other racket keeps its current drawing.

What I want:
- Front page hero: the interactive Solution 1 with two choices, "White overgrip" (shown first) and "Leather grip", that switch smoothly without reloading the page. Below it, one button that says "Pre-orders coming soon" (pick better wording if the Hevini site shows a real date) and opens the Hevini pre-order/sign-up page. Find the right URL on hevini.com.
- Restring tool: a short scroll down from the racket, the restring tool (our first tool) is right there, so playing with the racket leads straight into stringing it.
- Every page that currently shows a Solution 1 3D or drawn racket uses the new model. Look in `client/src/components/LiveRacket.tsx`, `RacketDrawing.tsx`, `holo/HoloRacket.tsx`, `features/RacketCard.tsx`, `features/home/RestringPanel.tsx`, and the `Landing`, `RacketPage`, `Rackets`, `RacketCompare` and `Setup` pages.
- Loading screen: today it shows a racket that looks AI-made. Replace it with a real, flat (not 3D) photo-style image of Solution 1 on a transparent background, kept small so it loads instantly.

The model files are in `/Users/brayal/Documents/01 Hevini Sporting/Product/Solution 1 3D/`: `Solution 1 - white overgrip.blend` and `Solution 1 - leather grip.blend`, about 72 MB each. The same folder has finished renders (`renders/white overgrip/hero.png` and others), decals and the build scripts in `source/`. Export each grip to a compressed `.glb` that a phone on 4G can load in a couple of seconds (aim under about 3 MB, with Draco or meshopt compression and baked textures). Show the still image first and load the 3D only when it's needed. Respect prefers-reduced-motion and keep it smooth on an older iPhone. You can use the Blender MCP if Blender is running, Blender on the command line, gltf-transform, `<model-viewer>` or three.js, or anything better you find. Before you start, take stock of what you have. You have full creative freedom on how it moves, but the look must stay inside the Apple-style design already live on 10is.app: the same colours, type, spacing, corner radius, buttons and components that are on main today (start from `client/src/index.css` and `client/src/components/ui/*`). Don't introduce a new visual style, fonts or colours. The racket should feel like an Apple product page: calm, lots of white space, the product as the hero, one clear action, and nothing decorative that doesn't earn its place.

Rules:
- Work on a new branch in your own worktree, starting from the latest main.
- Do not merge or turn on auto-merge.
- No production, Railway, Stripe, email or database changes.
- Integrity: this is a brand showcase only. It must never change how rackets are ranked or recommended.
- Draft PR #38 also redesigns the front page. Build on live main and list any places the two will clash.
- `npm run check` and `npm test` must pass.
- Follow CLAUDE.md, including the status log entry.

Do at least three review passes in the browser preview (`10is-dev`) at phone width (390px) and on a computer, in light and dark mode. Look for slow loading, jumpy layout, a grip switch that doesn't work, anything that looks cheap, and anything that doesn't match the current live design. Fix what you find. Measure the page weight and how long the first view takes to load.

Screenshots come first. Save phone and computer screenshots of the new front page (both grips, plus the scroll down to the restring tool), every other page that changed, and the new loading screen in `docs/design/solution-one-3d/`. Add a short screen recording of someone spinning the racket. Open a DRAFT PR and send me the screenshot folder and the PR link. I'll then decide whether to ship it straight away or ask for changes.

Solution 1 as an interactive 3D hero with two grip options, a coming-soon pre-order button, the restring tool right below, the new model on every Solution 1 page and a real-image loading screen, shown to me as screenshots on a draft PR after three review passes, is your /goal. Work completely autonomously and do not ask me for anything until you are all done.
```

Assumptions:
- The button says "Pre-orders coming soon" unless the Hevini site already shows an opening date, in which case using the date builds more trust.
- The 3D model is shown to everyone on the front page, not just new visitors, because signed-in players go to Home, not the front page.
- The session finds the Hevini page link itself. Give it the exact page if you have one in mind.
