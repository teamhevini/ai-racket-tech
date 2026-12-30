/**
 * The 10IS email look. It follows the app (docs/design/redesign/DESIGN.md): a light gray page,
 * white cards, black type in the phone's own font, and one red button.
 *
 * Plain tables and inline styles, because that's what every mail app renders the same way.
 * Three rules keep it safe in all of them:
 *  - Nothing depends on an image. The only one is the red bird next to the live-text "10IS".
 *  - Nothing depends on a web font. Apple devices show San Francisco, like the app; others a clean sans.
 *  - Dark mode is a <style> block for apps that read it (Apple Mail, some Outlooks). Gmail recolors
 *    the inline light version itself, so every color also has to survive being flipped.
 */

export const C = {
  bg: "#F6F6F4",
  card: "#FFFFFF",
  soft: "#EEEEEB",
  line: "#E2E2DE",
  ink: "#111312",
  muted: "#5A5E5B",
  red: "#C8102E",
};

const SANS = `-apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`;
const TABLE = `role="presentation" cellpadding="0" cellspacing="0" border="0"`;

export function esc(s: string | number | null | undefined): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

// ─── Blocks ─────────────────────────────────────────────────────────────────
// Class names (t-ink, t-muted, b-card …) only matter in dark mode; see the <style> block below.

export function eyebrow(text: string) {
  return `<p class="t-muted" style="margin:0 0 8px;font:500 15px/20px ${SANS};color:${C.muted}">${esc(text)}</p>`;
}

export function headline(text: string) {
  return `<h1 class="t-ink" style="margin:0 0 16px;font:700 34px/38px ${SANS};letter-spacing:-0.026em;text-wrap:balance;color:${C.ink}">${esc(text)}</h1>`;
}

export function h2(text: string) {
  return `<h2 class="t-ink" style="margin:0 0 8px;font:700 22px/27px ${SANS};letter-spacing:-0.02em;color:${C.ink}">${esc(text)}</h2>`;
}

/** A paragraph. Pass already-safe HTML with `raw`, otherwise text is escaped. */
export function p(text: string, opts: { raw?: boolean; muted?: boolean; small?: boolean } = {}) {
  const size = opts.small ? "15px/22px" : "17px/25px";
  return `<p class="${opts.muted ? "t-muted" : "t-ink"}" style="margin:0 0 16px;font:400 ${size} ${SANS};color:${opts.muted ? C.muted : C.ink}">${opts.raw ? text : esc(text)}</p>`;
}

/** Links are underlined ink, as in the app. Red is kept for the button. */
export function link(href: string, text: string) {
  return `<a class="t-ink" href="${esc(href)}" style="color:${C.ink};font-weight:600;text-decoration:underline;text-underline-offset:3px">${esc(text)}</a>`;
}

/** An aside: a bold label (if any) and quieter words. */
export function note(text: string, label?: string) {
  return p(`${label ? `<strong class="t-ink" style="font-weight:600;color:${C.ink}">${esc(label)}</strong> ` : ""}${esc(text)}`, { raw: true, small: true, muted: true });
}

export type ButtonKind = "primary" | "ink" | "secondary";

/** A round button at least 50px tall: full width on phones, as wide as its words on a computer. One primary per email. */
export function button(href: string, label: string, kind: ButtonKind = "primary") {
  const bg = kind === "primary" ? C.red : kind === "ink" ? C.ink : C.soft;
  const fg = kind === "secondary" ? C.ink : "#FFFFFF";
  return `<table ${TABLE} class="btn" style="margin:12px 0 0"><tr><td align="center" bgcolor="${bg}" class="k-${kind}" style="border-radius:999px;background:${bg};mso-padding-alt:14px 28px">
<a href="${esc(href)}" class="k-${kind}" style="display:block;padding:14px 28px;font:600 17px/22px ${SANS};color:${fg};text-decoration:none;border-radius:999px;background:${bg}">${esc(label)}</a>
</td></tr></table>`;
}

/** Air between a button and the words under it. */
export const gap = () => `<div style="height:20px;line-height:20px;font-size:0">&nbsp;</div>`;

/** Numbered steps. The number sits in a small ink square, like the signs in the app; a finished step is a quiet check. */
export function steps(items: Array<{ title: string; body: string; done?: boolean }>, numbered = true) {
  const rows = items
    .map((it, i) => {
      const last = i === items.length - 1;
      const [bg, fg, cls] = it.done ? [C.soft, C.muted, "k-done"] : [C.ink, "#FFFFFF", "k-ink"];
      const sign = !numbered
        ? ""
        : `<td width="28" valign="top" style="width:28px;padding:0 14px ${last ? 8 : 20}px 0"><table ${TABLE} width="28"><tr><td class="${cls}" align="center" width="28" height="28" bgcolor="${bg}" style="width:28px;height:28px;border-radius:8px;background:${bg};font:700 15px/28px ${SANS};color:${fg}">${it.done ? "&#10003;" : i + 1}</td></tr></table></td>`;
      return `<tr>${sign}
<td valign="top" style="padding:2px 0 ${last ? 8 : 20}px"><p class="${it.done ? "t-muted" : "t-ink"}" style="margin:0 0 2px;font:600 17px/23px ${SANS};color:${it.done ? C.muted : C.ink}">${esc(it.title)}</p>
<p class="t-muted" style="margin:0;font:400 15px/21px ${SANS};color:${C.muted}">${esc(it.body)}</p></td></tr>`;
    })
    .join("");
  return `<table ${TABLE} width="100%" style="margin:4px 0 8px">${rows}</table>`;
}

/** A hevini.com code, big enough to read off a phone. `main` when it's what the email is about. */
export function discountBlock(opts: { eyebrow: string; title: string; code: string; href: string; lead: string; fine: string; button?: string; main?: boolean }) {
  const long = opts.code.length > 12;
  return `${eyebrow(opts.eyebrow)}
${h2(opts.title)}
${p(opts.lead, { small: true, muted: true })}
<table ${TABLE} width="100%" style="margin:0 0 8px"><tr><td class="b-soft t-ink" align="center" bgcolor="${C.soft}" style="background:${C.soft};border-radius:14px;padding:16px 8px;font:700 ${long ? "19px/26px" : "24px/30px"} ${SANS};letter-spacing:${long ? "0.02em" : "0.06em"};color:${C.ink};word-break:break-all">${esc(opts.code)}</td></tr></table>
${button(opts.href, opts.button ?? "Shop with my code", opts.main ? "primary" : "ink")}
<p class="t-muted" style="margin:14px 0 0;font:400 13px/19px ${SANS};color:${C.muted}">${esc(opts.fine)}</p>`;
}

export type Health = "fresh" | "due-soon" | "overdue" | "never";

const DOTS = 30;

/**
 * One racket and how much life its strings have: the app's ring of 30 dots, laid out in a row.
 * The words under it say the same thing, so nothing is lost if the dots don't show
 * (classic Outlook can't draw round shapes, so it only gets the words).
 */
export function racketRow(opts: { name: string; detail?: string | null; freshness: number; status: Health; label: string }) {
  const share = Math.max(0, Math.min(1, opts.freshness));
  const lit = share > 0 ? Math.max(1, Math.round(share * DOTS)) : 0;
  const dot = (on: boolean) =>
    `<td align="left"><div class="${on ? "d1" : "d0"}" style="width:6px;height:6px;border-radius:6px;background:${on ? C.ink : C.line}"></div></td>`;
  const dots =
    opts.status === "never"
      ? ""
      : `<!--[if !mso]><!--><table ${TABLE} width="100%" aria-hidden="true" style="margin:12px 0 0;table-layout:fixed;font-size:0;line-height:0"><tr>${Array.from({ length: DOTS }, (_, i) => dot(i < lit)).join("")}</tr></table><!--<![endif]-->`;
  const [cls, color] = opts.status === "overdue" ? ["t-red", C.red] : opts.status === "never" ? ["t-muted", C.muted] : ["t-ink", C.ink];
  return `<tr><td class="line" style="padding:18px 0;border-top:1px solid ${C.line}">
<p class="t-ink" style="margin:0;font:600 17px/23px ${SANS};color:${C.ink}">${esc(opts.name)}</p>
${opts.detail ? `<p class="t-muted" style="margin:1px 0 0;font:400 15px/21px ${SANS};color:${C.muted}">${esc(opts.detail)}</p>` : ""}${dots}
<p class="${cls}" style="margin:10px 0 0;font:600 15px/20px ${SANS};color:${color}">${esc(opts.label)}</p></td></tr>`;
}

/** `last`: the table ends its card, so it needs no closing line. */
export function racketTable(rows: string[], last = false) {
  return `<table ${TABLE} width="100%" class="line" style="${last ? "margin:4px 0 -16px" : `margin:4px 0 20px;border-bottom:1px solid ${C.line}`}">${rows.join("")}</table>`;
}

/** Two-up numbers for a shop's week, split by hairlines. */
export function stats(items: Array<{ value: string; label: string }>) {
  const cell = (s: { value: string; label: string } | undefined) =>
    s
      ? `<td class="line" width="50%" valign="top" style="padding:16px 8px 16px 0;border-top:1px solid ${C.line}">
<p class="t-ink" style="margin:0;font:700 30px/34px ${SANS};letter-spacing:-0.026em;color:${C.ink}">${esc(s.value)}</p>
<p class="t-muted" style="margin:3px 0 0;font:400 15px/20px ${SANS};color:${C.muted}">${esc(s.label)}</p></td>`
      : `<td class="line" width="50%" style="border-top:1px solid ${C.line}"></td>`;
  const rows: string[] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(`<tr>${cell(items[i])}${cell(items[i + 1])}</tr>`);
  return `<table ${TABLE} width="100%" class="line" style="margin:4px 0 20px;border-bottom:1px solid ${C.line}">${rows.join("")}</table>`;
}

/** The goodbye under the cards. */
export function signoff(text: string, team: string, reply: string) {
  return `<p class="t-ink" style="margin:0;font:400 17px/25px ${SANS};color:${C.ink}">${esc(text)}<br><span style="font-weight:600">${esc(team)}</span></p>
<p class="t-muted" style="margin:4px 0 0;font:400 14px/20px ${SANS};color:${C.muted}">Hevini Sporting &middot; ${esc(reply)}</p>`;
}

// ─── Page ───────────────────────────────────────────────────────────────────

export interface LayoutOpts {
  /** Shown in the inbox list under the subject. */
  preheader: string;
  /** Small label top right, e.g. "Weekly · Thu 3 Dec". */
  tag?: string;
  /** One white card each, top to bottom. */
  cards: string[];
  signoff?: string;
  /** Why they're getting it, e.g. "You joined 10IS on 2 December." */
  reason?: string;
  unsubscribe?: { url: string; label: string };
  /** Left out for someone who can't log in (password reset). */
  settingsUrl?: string;
  postalAddress?: string;
  appUrl: string;
  /** The reader's language, for `<html lang>`. Default English. */
  lang?: string;
  /** Footer words in the reader's language. Default English. */
  emailSettings?: string;
  madeBy?: string;
}

/** The app's dark colors, for one selector prefix. Each sits in its own <style>, because Gmail drops a whole block over one rule it dislikes. */
const dark = (pre = "") =>
  [
    [".b-page", "background:#0A0B0A"],
    [".b-card", "background:#1B1C1B"],
    [".b-soft", "background:#2B2B2A"],
    [".line", "border-color:#343433"],
    [".t-ink", "color:#F5F5F2"],
    [".t-muted", "color:#ACB0AD"],
    [".t-red", "color:#FF7A8A"],
    [".t-mark", "color:#EC304C"],
    [".k-primary", "background:#D61836;color:#FFFFFF"],
    [".k-ink", "background:#F5F5F2;color:#111312"],
    [".k-secondary", "background:#2B2B2A;color:#F5F5F2"],
    [".k-done", "background:#2B2B2A;color:#ACB0AD"],
    [".d1", "background:#F5F5F2"],
    [".d0", "background:#434341"],
  ]
    .map(([sel, css]) => `${pre}${sel}{${css.split(";").map((d) => `${d}!important`).join(";")}}`)
    .join("\n    ");

/** A card's padding is its bottom space, so a paragraph that ends the card drops its own margin. */
function trimEnd(html: string) {
  const at = html.lastIndexOf("<p ");
  const tail = html.slice(at);
  if (at < 0 || !tail.trimEnd().endsWith("</p>")) return html;
  return html.slice(0, at) + tail.replace("margin:0 0 16px", "margin:0");
}

export function layout(o: LayoutOpts): string {
  const pad = "&nbsp;&zwnj;".repeat(40);
  const footLink = (href: string, label: string) => `<a class="t-muted" href="${esc(href)}" style="color:${C.muted};text-decoration:underline">${esc(label)}</a>`;
  const footerLinks = [
    o.unsubscribe ? footLink(o.unsubscribe.url, o.unsubscribe.label) : "",
    o.settingsUrl ? footLink(o.settingsUrl, o.emailSettings ?? "Email settings") : "",
  ]
    .filter(Boolean)
    .join(" &nbsp;&middot;&nbsp; ");
  const cards = o.cards
    .map((html, i) => `${i ? `<tr><td height="12" style="height:12px;font-size:0;line-height:0">&nbsp;</td></tr>\n` : ""}<tr><td class="b-card card" bgcolor="${C.card}" style="background:${C.card};border-radius:22px;padding:32px">
${trimEnd(html)}
</td></tr>`)
    .join("\n");
  return `<!doctype html>
<html lang="${esc(o.lang ?? "en")}" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>10IS</title>
<!--[if mso]><style>p,h1,h2,td,a,span{font-family:Arial,sans-serif!important}</style><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
<style>
  :root { color-scheme:light dark; supported-color-schemes:light dark; }
  body { margin:0; padding:0; -webkit-text-size-adjust:100%; }
  @media (max-width:600px) {
    .shell { padding:16px 12px 32px!important; }
    .card { padding:24px 20px!important; }
    .btn { width:100%!important; }
    h1 { font-size:30px!important; line-height:34px!important; }
  }
</style>
<style>
  @media (prefers-color-scheme:dark) {
    ${dark()}
  }
</style>
<style>
    ${dark("[data-ogsc] ")}
</style>
</head>
<body class="b-page" bgcolor="${C.bg}" style="margin:0;padding:0;background:${C.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(o.preheader)}${pad}</div>
<table ${TABLE} width="100%" class="b-page" bgcolor="${C.bg}" style="background:${C.bg}">
<tr><td align="center" class="shell" style="padding:32px 16px 48px">
<!--[if mso]><table ${TABLE} width="560"><tr><td><![endif]-->
<table ${TABLE} width="100%" style="max-width:560px">
<tr><td style="padding:0 8px 16px">
<table ${TABLE} width="100%"><tr>
<td valign="middle"><a class="t-ink" href="${esc(o.appUrl)}" style="text-decoration:none;color:${C.ink};font:700 21px/28px ${SANS};letter-spacing:-0.045em;white-space:nowrap"><img src="${esc(o.appUrl)}/email/mark.png" width="28" height="28" alt="" style="display:inline-block;vertical-align:middle;border:0;margin-right:7px"><span style="vertical-align:middle">10<span class="t-mark" style="color:${C.red}">IS</span></span></a></td>
${o.tag ? `<td class="t-muted" valign="middle" align="right" style="font:400 13px/18px ${SANS};color:${C.muted}">${esc(o.tag)}</td>` : ""}
</tr></table></td></tr>
${cards}
${o.signoff ? `<tr><td class="foot" style="padding:28px 8px 0">${o.signoff}</td></tr>` : ""}
<tr><td class="t-muted" style="padding:28px 8px 0;font:400 13px/19px ${SANS};color:${C.muted}">
${o.reason ? `<p style="margin:0 0 8px">${esc(o.reason)}</p>` : ""}
${footerLinks ? `<p style="margin:0 0 8px">${footerLinks}</p>` : ""}
<p style="margin:0">${esc(o.madeBy ?? "10IS is made by Hevini Sporting")}${o.postalAddress ? ` &middot; ${esc(o.postalAddress)}` : ""} &middot; ${footLink("https://hevini.com", "hevini.com")}</p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}

/** Plain-text footer for the text version, which spam filters and some watches read. */
export function textFooter(o: Pick<LayoutOpts, "reason" | "unsubscribe" | "settingsUrl" | "postalAddress" | "emailSettings" | "madeBy">) {
  return [
    "\n—",
    o.reason ?? "",
    o.unsubscribe ? `${o.unsubscribe.label}: ${o.unsubscribe.url}` : "",
    o.settingsUrl ? `${o.emailSettings ?? "Email settings"}: ${o.settingsUrl}` : "",
    `${o.madeBy ?? "10IS is made by Hevini Sporting"}${o.postalAddress ? `, ${o.postalAddress}` : ""} · hevini.com`,
  ]
    .filter((l) => l !== "")
    .join("\n");
}
