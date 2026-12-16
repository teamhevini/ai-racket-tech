# Goal prompt: 10IS redesign, screenshots of every screen

Status: DRAFT, written 2026-12-16. Paste into a fresh session to start it.

Source reels (watched frames only, no audio):
- Niki Aroca: "two quiet colours do the work, one loud accent". Pairs shown: Sky Blue #0099FF + Cloudy White #FDFDFE + Amber Red; Red Orange #F42902 + Snowy White #FDFDFF + Yellow Punk; Sapphire Blue + Ocean Blue + Neon Jade. The hex labels on his accent cards don't match the colours shown (the "Amber Red" card says #E0F354, a yellow-green), so don't copy his codes.
- Joey Mulcahy: six niche brand looks. Useful for 10IS: 1980s product design (Braun "Built to last", Walkman), wayfinding signage and vintage sports stamps (Sapporo 1972, New Balance Run Club).
- Charles Liu: 20 small animations that make an app feel crafted (listed in the prompt).

```
I want you to redesign the look and feel of 10IS, my tennis app (React + Vite in client/src, about 40 routes in client/src/App.tsx), and show me a real screenshot of every screen before anything ships. I'll go through them, then tell you what to add, change or remove. Real players and stringers use this app, so it has to look like something Apple would ship: calm, minimal, lots of white space, one clear action per screen, SF-style type, and nothing decorative that doesn't earn its place.

Use these rules from design reels I've studied. Colour: two quiet colours do the work and one loud accent is used rarely, only for the main action or the one number that matters. It has to make sense for tennis, not be random. Build three palettes and pick one: (a) court white + deep ink + our current brand red (rgb 200 16 46) as the accent, (b) court white + ink + tennis-ball optic yellow, (c) clay orange as the accent. Check every text/background pair for WCAG AA contrast in light and dark mode. Look: borrow from Braun/Dieter Rams product design, airport wayfinding signs (big clear labels and arrows) and 1970s sports stamps for small touches, but keep the restraint. Motion: add the small details AI leaves out unless asked: number pop-in with staggered digits, text state swaps with a soft blur, success check, error shake (smaller last shake), input clear with dissolve, skeleton loader then reveal, shimmer text while loading, dropdown that grows from its button, toast that leaves faster than it arrives, like button particles, "learn more" arrow that opens up, checkbox check, card stack hover with spring overshoot, gentle 3D tilt on racket cards. All of them respect prefers-reduced-motion.

Before you start, list the tools you actually have. Use Apify (mcp__Apify__*) to scrape App Store and Google Play listings and screenshots for the best sports apps (Strava, Nike Run Club, SwingVision, PlayYourCourt, Apple Fitness) and Apple's Human Interface Guidelines, so the layouts follow real conventions instead of guesses. Search the web and fetch any fonts, icon sets or libraries you need. Every tool I name is only a suggestion, and you have full creative freedom to make the judgment calls yourself.

Rules: work on a new branch in your own worktree. Change visuals and motion only, not features, copy, prices or the database. No production, Railway, Stripe or email changes, and don't merge. Run the dev server (10is-dev in .claude/launch.json) with seeded test data and screenshot every route at iPhone width (390px) in light and dark, logged out and logged in as a player and as a stringer, plus the empty and error states. Show the three palettes side by side on Home, a racket page and the stringer booking screen. Do at least three review passes over every screenshot looking for misaligned spacing, weak contrast, clutter and anything that looks templated, and fix as you go. npm run check and npm test must pass.

Deliver: PNGs in docs/design/redesign/screens/, one gallery page docs/design/redesign/index.html that groups them by area with a one-line note per screen, a draft PR, and a docs/status.md entry. Serve me the gallery path and the PR link.

A screenshot of every 10IS screen in the new minimal design, on a draft PR with a gallery and three review passes, is your /goal. Use subagents to work through the screens in parallel. Work completely autonomously and do not ask me for anything until you are all done.
```

Assumptions:
- Screenshots come from the real app restyled on a branch, not drawn mock-ups. They're true screenshots, but nothing goes live until you approve.
- Three palettes are compared on three key screens. Every screen uses the one it recommends, and you can swap it later.
- Visual and motion changes only. Feature changes come after you review.
- Audio wasn't transcribed, so spoken tips that never appeared on screen were missed.
