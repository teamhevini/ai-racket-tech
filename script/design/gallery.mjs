/** Builds docs/design/redesign/index.html from the pictures and script/design/screens.mjs. Run: node script/design/gallery.mjs */
import fs from "node:fs";
import path from "node:path";
import { GROUPS, PR36, SCREENS } from "./screens.mjs";
import { PALETTES, table } from "./contrast.mjs";

const DIR = path.resolve("docs/design/redesign");
const has = (f) => fs.existsSync(path.join(DIR, f));
const size = (f) => { const b = fs.readFileSync(path.join(DIR, f)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const hex = (c) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
const shots = SCREENS.filter((s) => has(`screens/${s.id}-light.png`)).map((s, i) => ({ ...s, n: i + 1 }));
const missing = SCREENS.filter((s) => !s.optional && !has(`screens/${s.id}-light.png`)).map((s) => s.id);
if (missing.length) console.warn("No picture for:", missing.join(", "));

const WHO = { guest: "Not signed in", player: "Signed in, Pro plan", free: "Signed in, free plan", fresh: "Brand-new account", freshshop: "New account, no shop", stringer: "Stringer", brand: "String company", retailer: "Retailer", admin: "You (admin)" };
const img = (id, mode, alt, cls = "", dir = "screens") => {
  const f = `${dir}/${id}-${mode}.png`;
  if (!has(f)) return "";
  const [w, h] = size(f);
  return `<img loading="lazy" class="${cls}" src="${f}" width="${w / 2}" height="${h / 2}" alt="${esc(alt)}">`;
};
const phone = (inner, label, href) => `<div class="phone" tabindex="0" role="region" aria-label="${esc(label)}">${href ? `<a href="${href}" target="_blank" rel="noopener">${inner}</a>` : inner}</div>`;

const both = (s, dir, what) => `<span class="l">${img(s.id, "light", `${s.title}, ${what}, day`, "", dir)}</span><span class="d">${img(s.id, "dark", `${s.title}, ${what}, night`, "", dir) || img(s.id, "light", `${s.title}, ${what}, day`, "", dir)}</span>`;
const card = (s) => {
  const old = PR36.has(s.id) && has(`live/${s.id}-light.png`);
  const votes = old ? ["New look", "Live look", "Change"] : ["Keep", "Change", "Remove"];
  const now = phone(both(s, "screens", "new"), `${s.title}, new look. Scroll to see the whole screen.`);
  return `<article class="card${old ? " pair" : ""}" id="s${s.n}" data-id="${s.id}">
  ${old ? `<div class="two"><figure><figcaption>Live now, from #36</figcaption>${phone(both(s, "live", "live now"), `${s.title}, live now. Scroll to see the whole screen.`)}</figure><figure><figcaption>New look</figcaption>${now}</figure></div>` : now}
  <h3><b>${s.n}</b>${esc(s.title)}</h3>
  <p>${esc(s.note)}</p>
  <p class="who"><span class="tag${old ? " on" : ""}">${old ? "Redone in #36, changed again here" : "Not redone in #36, changed here"}</span>${WHO[s.who]}</p>
  <div class="vote" role="group" aria-label="Your verdict on ${esc(s.title)}">${votes.map((v) => `<button data-v="${v}">${v}</button>`).join("")}</div>
  <textarea rows="2" aria-label="Your note on ${esc(s.title)}" placeholder="What should change?"></textarea>
</article>`;
};

const P = [
  ["red", "A", "Hevini red", "You picked this one. It is already your brand, it stays readable on white and on black, and none of the ten tennis apps we looked at leads with red."],
  ["optic", "B", "Tennis-ball yellow", "Most obviously tennis, and best at night. On white it is too pale for words or thin lines, so by day it can only fill buttons. PlayYourCourt already uses tennis-ball yellow with black, and the logo has to turn black here too."],
  ["clay", "C", "Clay orange", "Warm and easy to read. But Strava is already known for orange, and the red Hevini logo has to turn black, because red next to clay looks like a mistake."],
];
const KEY = [["home", "Home"], ["racket-page", "A racket"], ["booking", "Booking a stringer"]];
const pal = P.map(([k, letter, title, why]) => {
  // B and C were turned down and left the app, so their pictures stay but their colors are written here.
  const t = { light: { ...PALETTES.red.light, ...({ optic: { brand: [218, 242, 64] }, clay: { brand: [190, 74, 24] } })[k] } };
  const sfx = (m) => (k === "red" ? m : `${m}-${k}`);
  const sw = (c, n) => `<span class="sw"><i style="background:rgb(${c.join(" ")})"></i>${n}<small>${hex(c)}</small></span>`;
  return `<section class="pal" aria-labelledby="p-${k}"><header><h3 id="p-${k}"><b>${letter}</b>${title}${k === "red" ? "<em>Chosen</em>" : ""}</h3><p>${why}</p>
  <div class="sws">${sw(t.light.bg, "Court white")}${sw(t.light.ink, "Ink")}${sw(t.light.brand, "Accent")}</div></header>
  <div class="trio">${KEY.map(([id, name]) => `<figure>${phone(`<span class="l">${img(id, sfx("light"), `${name} in ${title}, day`)}</span><span class="d">${img(id, sfx("dark"), `${name} in ${title}, night`)}</span>`, `${name} in ${title}`)}<figcaption>${name}</figcaption></figure>`).join("")}</div></section>`;
}).join("");

const liveRow = has("live/home-light.png") ? `<section class="pal" aria-labelledby="p-live"><header><h3 id="p-live"><b>0</b>What is live today<em>From #36</em></h3><p>Lime marks the next restring, orange string life, navy courts, and red the logo. Lively, but four colors ask for attention on one screen.</p>
  <div class="sws">${[["214 240 74", "Lime", "#D6F04A"], ["255 122 69", "Orange", "#FF7A45"], ["28 51 130", "Navy", "#1C3382"], ["200 16 46", "Red", "#C8102E"]].map(([c, n, h]) => `<span class="sw"><i style="background:rgb(${c})"></i>${n}<small>${h}</small></span>`).join("")}</div></header>
  <div class="trio">${KEY.map(([id, name]) => `<figure>${phone(`<span class="l">${img(id, "light", `${name}, live today`, "", "live")}</span><span class="d">${img(id, "dark", `${name}, live today, night`, "", "live")}</span>`, `${name}, live today`)}<figcaption>${name}</figcaption></figure>`).join("")}</div></section>` : "";

const CLIPS = [
  ["number", "Number arrives digit by digit", "Home. Also: the ring fills dot by dot while it loads."],
  ["setup", "Answer turns black, next question slides in", "String setup."],
  ["shake", "Wrong password", "The form shakes, and the last shake is the smallest."],
  ["clear", "Clearing a search", "The old words dissolve before they go."],
  ["sheet", "Booking rises from the bottom", "The page behind goes dim."],
  ["tilt", "Racket cards tilt toward the mouse", "Computer only."],
].filter(([id]) => has(`motion/${id}.mp4`));
const clips = CLIPS.length ? `<section id="motion"><h2>How it moves</h2><p class="lead">Real recordings. Everything stops if a phone is set to reduce motion.</p><div class="clips">${CLIPS.map(([id, t, n]) => `<figure><video src="motion/${id}.mp4" muted loop playsinline preload="metadata" controls aria-label="${esc(t)}"></video><figcaption><strong>${t}</strong>${n}</figcaption></figure>`).join("")}</div></section>` : "";

const redone = shots.filter((s) => PR36.has(s.id) && has(`live/${s.id}-light.png`));
const before = [["shop", "A stringer's page"], ["pricing", "Plans"], ["shop-queue", "Stringer's queue"], ["admin", "Command center"]].filter(([id]) => has(`live/${id}-light.png`));
const ba = `<section id="before"><h2>What was already new</h2><div class="cols"><div><p class="lead">A redesign went live on December 15 (#36). It gave ${redone.length} of these screens a new layout. This version is built on top of it, and nothing in it is thrown away without asking you.</p>
<p class="jump">${redone.map((s) => `<a href="#s${s.n}"><b>${s.n}</b>${esc(s.title)}</a>`).join("")}</p></div><div><h3>Kept from #36</h3><ul><li>The order of things on each page and the words, except on the new front page. Spelling is now American everywhere.</li><li>The five tabs at the bottom and the menu.</li><li>The ring of dots, the big number and the 3D racket.</li><li>Flat cards with no shadows, and lists with thin lines.</li></ul><h3>Where the two disagree</h3><ul><li><strong>Color.</strong> #36 gives lime to the next restring, orange to string life and navy to courts. You picked white, black and red, so this one is settled.</li><li><strong>Headlines.</strong> #36 uses a book-style typeface. Your brief asks for the iPhone's own.</li><li><strong>Corners.</strong> Slightly less round here.</li><li><strong>Night-mode button.</strong> #36 keeps it in the top bar. Here it is in the menu, and still in Account, so the top bar has fewer buttons.</li></ul><p class="lead" style="margin-top:1rem">The others are still your call. On each of these screens press <strong>New look</strong> or <strong>Live look</strong>.</p></div></div>
<h3 style="margin-top:3rem">Screens #36 had not redone, live and new</h3><div class="ba">${before.map(([id, t]) => `<figure><div>${phone(`<span class="l">${img(id, "light", `${t}, live now`, "", "live")}</span><span class="d">${img(id, "dark", `${t}, live now`, "", "live")}</span>`, `${t}, live now`)}${phone(`<span class="l">${img(id, "light", `${t}, new`)}</span><span class="d">${img(id, "dark", `${t}, new`)}</span>`, `${t}, new`)}</div><figcaption>${t}</figcaption></figure>`).join("")}</div></section>`;

const rows = table();
const bad = rows.filter((r) => r.ratio < r.min).length;
const contrast = `<table><caption>Every pair in the app. AA needs 4.5 for normal words and 3 for very large ones.</caption><thead><tr><th scope="col">Pair</th><th scope="col">Day</th><th scope="col">Night</th></tr></thead><tbody>${rows.filter((r) => r.palette === "red" && r.mode === "light").map((r) => { const d = rows.find((x) => x.palette === "red" && x.mode === "dark" && x.a === r.a && x.b === r.b); return `<tr><th scope="row">${r.what}</th><td>${r.ratio.toFixed(1)}</td><td>${d.ratio.toFixed(1)}</td></tr>`; }).join("")}</tbody></table>`;

const section = ([g, t, d]) => { const list = shots.filter((s) => s.group === g); return list.length ? `<section id="${g}"><h2>${t}</h2><p class="lead">${d}</p><div class="grid">${list.map(card).join("")}</div></section>` : ""; };
const groups = GROUPS.filter(([g]) => g !== "path").map(section).join("");
const nav = [["path", "Start here: the new front page"], ["palettes", "Colors"], ["before", "What was already new"], ...(clips ? [["motion", "Movement"]] : []), ...GROUPS.filter(([g]) => g !== "path" && shots.some((s) => s.group === g)).map(([g, t]) => [g, t]), ["why", "Why it looks like this"]];

fs.writeFileSync(path.join(DIR, "index.html"), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>10IS redesign: every screen</title>
<style>
:root{--bg:#f6f6f4;--s:#fff;--s2:#eeeeeb;--line:#e2e2de;--ink:#111312;--mute:#5a5e5b;--red:#c8102e;color-scheme:light}
html.night{--bg:#0a0b0a;--s:#1b1c1b;--s2:#2a2c2a;--line:#323432;--ink:#f5f5f2;--mute:#acb0ad;--red:#d61836;color-scheme:dark}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:8.5rem}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.45 -apple-system,BlinkMacSystemFont,Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
main,.bar>div,.top{max-width:1440px;margin:auto;padding:0 clamp(16px,4vw,48px)}
h1{font-size:clamp(2.2rem,6vw,4rem);line-height:1.04;letter-spacing:-.035em;margin:0 0 .4em;max-width:14ch}h2{font-size:clamp(1.6rem,3.4vw,2.25rem);letter-spacing:-.028em;line-height:1.1;margin:0 0 .3em}h3{font-size:1.0625rem;margin:.9rem 0 .15rem;letter-spacing:-.01em}
.top{padding-top:clamp(40px,8vw,96px);padding-bottom:28px}.top p,.lead{color:var(--mute);max-width:60ch;margin:0 0 1.5rem}.top p{font-size:1.1875rem}
.bar{position:sticky;top:0;z-index:5;background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(18px);border-bottom:1px solid var(--line)}.bar>div{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;padding-top:8px;padding-bottom:8px}
.bar nav{display:flex;gap:2px;overflow-x:auto;scrollbar-width:none;flex:1 1 320px;min-width:0}.bar nav a{white-space:nowrap;color:var(--ink);text-decoration:none;font-size:.9375rem;padding:11px 10px;border-radius:99px}.bar nav a:hover{background:var(--s2)}
button{font:inherit;color:inherit;border:0;background:var(--s2);border-radius:99px;min-height:44px;padding:0 18px;font-weight:600;font-size:.9375rem;cursor:pointer}button.go{background:var(--red);color:#fff}:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
section{margin:clamp(56px,8vw,104px) 0}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:48px 28px}
.phone{height:min(632px,160vw);overflow:auto;border-radius:34px;border:1px solid var(--line);background:var(--s);scrollbar-width:none;overscroll-behavior:contain;box-shadow:0 24px 50px -34px rgb(0 0 0/.4)}.phone::-webkit-scrollbar{display:none}.phone img{display:block;width:100%;height:auto}
.d{display:none}.night .d{display:block}.night .l{display:none}.l{display:block}
h3 b,.jump b{display:inline-grid;place-items:center;min-width:26px;height:26px;padding:0 6px;margin-right:9px;border-radius:7px;background:var(--ink);color:var(--bg);font-size:.8125rem;font-variant-numeric:tabular-nums}
.card.pair{grid-column:span 2}.two{display:grid;grid-template-columns:1fr 1fr;gap:16px}.two figcaption{margin:0 0 8px;font-weight:600}.two figure+figure figcaption{color:var(--ink)}.tag{display:inline-block;padding:3px 9px;border-radius:7px;background:var(--s2);color:var(--ink);margin-right:8px;font-weight:600}.tag.on{background:var(--ink);color:var(--bg)}.jump{display:flex;flex-wrap:wrap;gap:4px 14px}.jump a{color:inherit;font-size:.9375rem;display:inline-flex;align-items:center;min-height:32px}.jump b{margin-right:6px}
@media(max-width:700px){.card.pair{grid-column:auto}.two{gap:8px}.two .phone{height:min(632px,88vw);border-radius:22px}}
.card p{margin:0;color:var(--mute);font-size:.9375rem}.card .who{font-size:.8125rem;margin-top:2px}
.vote{display:flex;gap:6px;margin-top:12px}.vote button{flex:1;padding:0 8px;font-weight:500}.vote button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
textarea{display:none;width:100%;margin-top:8px;border:0;border-radius:14px;background:var(--s);color:inherit;font:inherit;font-size:1rem;padding:10px 14px;resize:vertical}.card[data-vote=Change] textarea,.card.noted textarea{display:block}
.pal{margin:40px 0 64px;display:grid;grid-template-columns:minmax(220px,300px) 1fr;gap:32px}.pal header p{color:var(--mute);font-size:.9375rem;margin:.3rem 0 1rem}.pal h3{font-size:1.375rem;margin-top:0}.pal em{font-style:normal;font-size:.8125rem;font-weight:600;margin-left:10px;color:var(--mute)}
.trio{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;max-width:960px}figure{margin:0}figcaption{font-size:.9375rem;color:var(--mute);margin-top:10px}figcaption strong{display:block;color:var(--ink)}.trio .phone{height:min(632px,62vw)}
.sws{display:flex;flex-wrap:wrap;gap:14px}.sw{font-size:.8125rem}.sw i{display:block;width:68px;height:44px;border-radius:12px;border:1px solid var(--line);margin-bottom:5px}.sw small{display:block;color:var(--mute)}
.ba{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,420px),1fr));gap:40px 32px}.ba figure>div{display:grid;grid-template-columns:1fr 1fr;gap:12px}.ba .phone{border-radius:26px;height:min(430px,96vw)}
.clips{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr));gap:28px}.clips video{width:100%;aspect-ratio:390/700;object-fit:cover;object-position:top;border-radius:26px;border:1px solid var(--line);background:var(--s)}
table{border-collapse:collapse;width:100%;max-width:640px;font-size:.9375rem}caption{text-align:left;color:var(--mute);margin-bottom:10px}th,td{text-align:left;padding:8px 12px 8px 0;border-bottom:1px solid var(--line);font-weight:400;font-variant-numeric:tabular-nums}thead th{font-weight:600}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:40px}.cols li{margin:.5em 0}.cols ul{padding-left:1.1em}details summary{cursor:pointer;font-weight:600;padding:10px 0}
@media(max-width:860px){.pal{grid-template-columns:1fr;gap:16px}.trio{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;margin:0 -16px;padding:0 16px}.trio figure{flex:0 0 72%;scroll-snap-align:center}.trio .phone{height:120vw;max-height:632px}}
</style></head><body>
<header class="top"><h1>Every 10IS screen, in the new look</h1>
<p>${shots.length} screens from the real app running on this branch with made-up data, at iPhone width. Nothing here is live. Scroll inside a phone to see the rest of its screen.</p>
<p>Mark each one, then press <strong>Copy my notes</strong> and paste them back to Claude. Or just say the numbers: “12, make the button smaller”.</p></header>
<div class="bar"><div><nav aria-label="Sections">${nav.map(([id, t]) => `<a href="#${id}">${t}</a>`).join("")}</nav><button id="mode" aria-pressed="false">Show night</button><button id="copy" class="go">Copy my notes</button></div></div>
<main>
${section(GROUPS[0])}
<section id="palettes"><h2>The colors: Hevini red, chosen December 16</h2><p class="lead">In A, B and C, two quiet colors do the work. One loud color appears only on the main button, or on the one number that needs you. Every screen further down uses A. The others stay here only to compare.</p>${liveRow}${pal}</section>
${ba}${clips}${groups}
<section id="why"><h2>Why it looks like this</h2><div class="cols"><div><ul>
<li><strong>Apple's guidelines.</strong> Tap areas of at least 44 points, normal text at 15 to 17, one filled button for the likeliest action, and the phone's own typeface.</li>
<li><strong>Strava and Nike Run Club.</strong> Both keep the app black, white and gray and spend one color. Their page titles are large, bold and on the left.</li>
<li><strong>Ten tennis apps, including SwingVision and PlayYourCourt.</strong> Most use green, lime or tennis-ball yellow, and a few use blue. That is why the lime had to go: it made 10IS look like the others.</li>
<li><strong>Apple Fitness.</strong> One large number per card and very few words around it.</li>
<li><strong>Airport signs.</strong> Ranks, steps and court numbers sit in small solid squares, and links that go somewhere end in an arrow.</li>
<li><strong>1970s sports stamps.</strong> The double ring on empty screens and the success check. Nowhere else.</li>
<li><strong>Braun.</strong> Gray, white and black controls with a single colored one.</li>
</ul></div><div><details><summary>Contrast: ${rows.length} text and background pairs checked, ${bad || "none"} below the AA standard</summary>${contrast}</details></div></div></section>
</main>
<script>
const root=document.documentElement,K="10is-redesign-notes";let notes={};try{notes=JSON.parse(localStorage.getItem(K))||{}}catch{}
const save=()=>{try{localStorage.setItem(K,JSON.stringify(notes))}catch{}};
mode.onclick=()=>{const n=root.classList.toggle("night");mode.textContent=n?"Show day":"Show night";mode.setAttribute("aria-pressed",n)};
document.querySelectorAll(".card").forEach(c=>{const id=c.dataset.id,t=c.querySelector("textarea"),b=[...c.querySelectorAll(".vote button")];
const draw=()=>{const n=notes[id]||{};c.dataset.vote=n.v||"";c.classList.toggle("noted",!!n.t);b.forEach(x=>x.setAttribute("aria-pressed",x.dataset.v===n.v))};
t.value=(notes[id]||{}).t||"";draw();b.forEach(x=>x.onclick=()=>{const n=notes[id]=notes[id]||{};n.v=n.v===x.dataset.v?"":x.dataset.v;save();draw();if(n.v==="Change")t.focus()});
t.oninput=()=>{(notes[id]=notes[id]||{}).t=t.value;save()}});
if(!matchMedia("(prefers-reduced-motion:reduce)").matches){const io=new IntersectionObserver(es=>es.forEach(e=>e.isIntersecting?e.target.play().catch(()=>{}):e.target.pause()),{threshold:.6});document.querySelectorAll("video").forEach(v=>io.observe(v))}
copy.onclick=async()=>{const out=[...document.querySelectorAll(".card")].map(c=>{const n=notes[c.dataset.id];return n&&(n.v||n.t)?c.querySelector("h3").innerText.replace(/^(\\d+)\\s*/,"$1. ")+": "+[n.v,n.t].filter(Boolean).join(", "):null}).filter(Boolean).join("\\n");
let ok=!!out;if(out)try{await navigator.clipboard.writeText(out)}catch{const a=document.createElement("textarea");a.value=out;a.style.cssText="display:block;position:fixed;opacity:0";document.body.append(a);a.select();ok=document.execCommand("copy");a.remove()}
copy.textContent=!out?"No notes yet":ok?"Copied":"Couldn't copy";setTimeout(()=>copy.textContent="Copy my notes",1800)};
</script></body></html>
`);
console.log(`${shots.length} screens in the gallery`);
