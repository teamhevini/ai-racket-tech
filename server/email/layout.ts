/**
 * The 10IS email look: chalk court, deep grass ink, Hevini red.
 *
 * Plain tables and inline styles only, because that's what every mail app
 * (Gmail, Apple Mail, Outlook) renders the same way. One column, built for a
 * phone first. No images, so nothing breaks when a mail app blocks them.
 */

export const C = {
  bg: "#F6F4EE",
  card: "#FFFFFF",
  soft: "#EFECE4",
  line: "#E2DED3",
  ink: "#101814",
  muted: "#5C665F",
  faint: "#8A918A",
  red: "#C8102E",
  redSoft: "#FCE8EB",
  grass: "#1F5E3D",
  grassSoft: "#DFEEE4",
  ball: "#D6F04A",
  clay: "#C45C34",
  claySoft: "#FAE8DE",
};

const SANS = `-apple-system, BlinkMacSystemFont, 'Inter Tight', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;
const SERIF = `'Instrument Serif', Georgia, 'Times New Roman', serif`;
const MONO = `'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace`;

export function esc(s: string | number | null | undefined): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

// ─── Blocks ─────────────────────────────────────────────────────────────────

export function eyebrow(text: string, color = C.grass) {
  return `<p style="margin:0 0 10px;font:600 12px/16px ${SANS};letter-spacing:0.08em;text-transform:uppercase;color:${color}">${esc(text)}</p>`;
}

export function headline(text: string) {
  return `<h1 style="margin:0 0 14px;font:400 34px/38px ${SERIF};letter-spacing:-0.01em;color:${C.ink}">${esc(text)}</h1>`;
}

export function h2(text: string) {
  return `<h2 style="margin:28px 0 10px;font:400 24px/28px ${SERIF};color:${C.ink}">${esc(text)}</h2>`;
}

/** A paragraph. Pass already-safe HTML with `raw`, otherwise text is escaped. */
export function p(text: string, opts: { raw?: boolean; muted?: boolean; small?: boolean } = {}) {
  const size = opts.small ? "14px/21px" : "16px/25px";
  return `<p style="margin:0 0 16px;font:400 ${size} ${SANS};color:${opts.muted ? C.muted : C.ink}">${opts.raw ? text : esc(text)}</p>`;
}

export function link(href: string, text: string, color = C.red) {
  return `<a href="${esc(href)}" style="color:${color};font-weight:600;text-decoration:underline">${esc(text)}</a>`;
}

/** A big tappable button (48px tall, full width on phones). */
export function button(href: string, label: string, opts: { color?: string; textColor?: string; outline?: boolean } = {}) {
  const bg = opts.outline ? C.card : (opts.color ?? C.red);
  const fg = opts.outline ? C.ink : (opts.textColor ?? "#FFFFFF");
  const border = opts.outline ? C.ink : bg;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:8px 0 20px"><tr><td align="center" bgcolor="${bg}" style="border-radius:999px;border:2px solid ${border};background:${bg}">
<a href="${esc(href)}" style="display:block;padding:13px 24px;font:600 16px/20px ${SANS};color:${fg};text-decoration:none;border-radius:999px">${esc(label)}</a>
</td></tr></table>`;
}

/** Numbered steps, e.g. "1 Add your racket". */
export function steps(items: Array<{ title: string; body: string; done?: boolean }>) {
  const rows = items
    .map((it, i) => {
      const badge = it.done
        ? `<td width="32" valign="top" style="padding:2px 12px 0 0"><div style="width:28px;height:28px;border-radius:14px;background:${C.grass};color:#fff;font:700 14px/28px ${SANS};text-align:center">&#10003;</div></td>`
        : `<td width="32" valign="top" style="padding:2px 12px 0 0"><div style="width:28px;height:28px;border-radius:14px;background:${C.ball};color:${C.ink};font:700 14px/28px ${SANS};text-align:center">${i + 1}</div></td>`;
      return `<tr>${badge}<td valign="top" style="padding:0 0 16px">
<p style="margin:0 0 2px;font:600 16px/22px ${SANS};color:${C.ink}${it.done ? `;color:${C.muted}` : ""}">${esc(it.title)}</p>
<p style="margin:0;font:400 14px/21px ${SANS};color:${C.muted}">${esc(it.body)}</p></td></tr>`;
    })
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:4px 0 12px">${rows}</table>`;
}

/** A hevini.com code, big enough to read off a phone in a shop queue. */
export function discountBlock(opts: { eyebrow: string; title: string; code: string; href: string; lead: string; fine: string; button?: string }) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:8px 0 24px;background:${C.ink};border-radius:20px">
<tr><td style="padding:24px 22px 8px">
<p style="margin:0 0 6px;font:600 12px/16px ${SANS};letter-spacing:0.08em;text-transform:uppercase;color:${C.ball}">${esc(opts.eyebrow)}</p>
<p style="margin:0 0 8px;font:400 30px/34px ${SERIF};color:#FFFFFF">${esc(opts.title)}</p>
<p style="margin:0 0 18px;font:400 14px/21px ${SANS};color:#C9CEC9">${esc(opts.lead)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" style="border:2px dashed ${C.ball};border-radius:14px;padding:14px 8px">
<span style="font:700 ${opts.code.length > 12 ? "18px/26px" : "24px/28px"} ${MONO};letter-spacing:${opts.code.length > 12 ? "0.02em" : "0.12em"};color:#FFFFFF;word-break:break-all">${esc(opts.code)}</span>
</td></tr></table>
</td></tr>
<tr><td style="padding:8px 22px 22px">${button(opts.href, opts.button ?? "Shop with my code", { color: C.ball, textColor: C.ink })}
<p style="margin:-8px 0 0;font:400 12px/18px ${SANS};color:#9AA19B;text-align:center">${esc(opts.fine)}</p>
</td></tr></table>`;
}

export type Health = "fresh" | "due-soon" | "overdue" | "never";

/** One racket with a string-life bar. */
export function racketRow(opts: { name: string; detail?: string | null; freshness: number; status: Health; label: string }) {
  const color = opts.status === "overdue" ? C.red : opts.status === "due-soon" ? C.clay : opts.status === "never" ? C.faint : C.grass;
  const pillBg = opts.status === "overdue" ? C.redSoft : opts.status === "due-soon" ? C.claySoft : opts.status === "never" ? C.soft : C.grassSoft;
  const pct = Math.max(0, Math.min(100, Math.round(opts.freshness * 100)));
  const bar =
    opts.status === "never"
      ? ""
      : `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:10px 0 0;border-radius:4px;background:${C.soft}"><tr>
${pct > 0 ? `<td width="${pct}%" height="8" style="height:8px;font-size:0;line-height:0;background:${color};border-radius:4px">&nbsp;</td>` : ""}
${pct < 100 ? `<td height="8" style="height:8px;font-size:0;line-height:0">&nbsp;</td>` : ""}
</tr></table>`;
  return `<tr><td style="padding:14px 0;border-top:1px solid ${C.line}">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
<td valign="top"><p style="margin:0;font:600 16px/22px ${SANS};color:${C.ink}">${esc(opts.name)}</p>
${opts.detail ? `<p style="margin:2px 0 0;font:400 13px/18px ${SANS};color:${C.muted}">${esc(opts.detail)}</p>` : ""}</td>
<td valign="top" align="right" style="white-space:nowrap;padding-left:10px"><span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${pillBg};font:600 12px/16px ${SANS};color:${color}">${esc(opts.label)}</span></td>
</tr></table>${bar}</td></tr>`;
}

export function racketTable(rows: string[]) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 16px;border-bottom:1px solid ${C.line}">${rows.join("")}</table>`;
}

/** Two-up number tiles for a shop's week. */
export function stats(items: Array<{ value: string; label: string }>) {
  const cells = items.map(
    (s) => `<td width="50%" valign="top" style="padding:4px">
<div style="background:${C.soft};border-radius:16px;padding:16px">
<p style="margin:0;font:400 32px/36px ${SERIF};color:${C.ink}">${esc(s.value)}</p>
<p style="margin:4px 0 0;font:500 13px/18px ${SANS};color:${C.muted}">${esc(s.label)}</p></div></td>`,
  );
  const rows: string[] = [];
  for (let i = 0; i < cells.length; i += 2) rows.push(`<tr>${cells[i]}${cells[i + 1] ?? '<td width="50%"></td>'}</tr>`);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 12px">${rows.join("")}</table>`;
}

/** A tinted note box, e.g. a tip. */
export function note(html: string, tone: "grass" | "red" | "soft" = "soft") {
  const bg = tone === "grass" ? C.grassSoft : tone === "red" ? C.redSoft : C.soft;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:4px 0 20px"><tr><td style="background:${bg};border-radius:16px;padding:16px 18px;font:400 14px/21px ${SANS};color:${C.ink}">${html}</td></tr></table>`;
}

export function divider() {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:8px 0 20px"><tr><td style="border-top:1px solid ${C.line};font-size:0;line-height:0">&nbsp;</td></tr></table>`;
}

export function signoff(text = "See you on court,", team = "The 10IS team", reply = "just hit reply, it comes straight to us") {
  return `<p style="margin:24px 0 0;font:400 16px/25px ${SANS};color:${C.ink}">${esc(text)}<br><span style="font:400 22px/30px ${SERIF}">${esc(team)}</span><br><span style="font:400 13px/20px ${SANS};color:${C.muted}">Hevini Sporting &middot; ${esc(reply)}</span></p>`;
}

// ─── Page ───────────────────────────────────────────────────────────────────

export interface LayoutOpts {
  /** Shown in the inbox list under the subject. */
  preheader: string;
  /** Small label top right, e.g. "Weekly · Thu 3 Dec". */
  tag?: string;
  body: string;
  /** Why they're getting it, e.g. "You joined 10IS on 2 December." */
  reason: string;
  unsubscribe?: { url: string; label: string };
  settingsUrl: string;
  postalAddress?: string;
  appUrl: string;
  /** The reader's language, for `<html lang>`. Default English. */
  lang?: string;
  /** Footer words in the reader's language. Default English. */
  emailSettings?: string;
  madeBy?: string;
}

export function layout(o: LayoutOpts): string {
  const pad = "&nbsp;&zwnj;".repeat(40);
  const footerLinks = [
    o.unsubscribe ? `<a href="${esc(o.unsubscribe.url)}" style="color:${C.muted};text-decoration:underline">${esc(o.unsubscribe.label)}</a>` : "",
    `<a href="${esc(o.settingsUrl)}" style="color:${C.muted};text-decoration:underline">${esc(o.emailSettings ?? "Email settings")}</a>`,
  ]
    .filter(Boolean)
    .join(" &nbsp;&middot;&nbsp; ");
  return `<!doctype html>
<html lang="${esc(o.lang ?? "en")}" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>10IS</title>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&display=swap" rel="stylesheet">
<style>
  body { margin:0; padding:0; background:${C.bg}; -webkit-text-size-adjust:100%; }
  a { color:${C.red}; }
  @media (max-width: 600px) {
    .shell { padding:12px 8px 28px !important; }
    .card { padding:26px 20px 24px !important; border-radius:22px !important; }
    h1 { font-size:30px !important; line-height:34px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${C.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(o.preheader)}${pad}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${C.bg}">
<tr><td align="center" class="shell" style="padding:24px 16px 40px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px">
<tr><td style="padding:4px 8px 16px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
<td valign="middle"><a href="${esc(o.appUrl)}" style="text-decoration:none;color:${C.ink}"><span style="font:800 22px/24px ${SANS};letter-spacing:-0.02em;color:${C.ink}">10IS</span><span style="display:inline-block;width:8px;height:8px;border-radius:4px;background:${C.ball};margin-left:3px;border:1px solid #B9D13A"></span><span style="font:500 12px/24px ${SANS};color:${C.muted};padding-left:8px">by Hevini</span></a></td>
${o.tag ? `<td valign="middle" align="right" style="font:600 12px/16px ${SANS};color:${C.muted}">${esc(o.tag)}</td>` : ""}
</tr></table></td></tr>
<tr><td class="card" style="background:${C.card};border-radius:24px;padding:36px 32px 32px;border:1px solid ${C.line}">
${o.body}
</td></tr>
<tr><td style="padding:22px 12px 0;font:400 12px/19px ${SANS};color:${C.muted};text-align:center">
<p style="margin:0 0 8px">${esc(o.reason)}</p>
<p style="margin:0 0 8px">${footerLinks}</p>
<p style="margin:0">${esc(o.madeBy ?? "10IS is made by Hevini Sporting")}${o.postalAddress ? ` &middot; ${esc(o.postalAddress)}` : ""} &middot; <a href="https://hevini.com" style="color:${C.muted};text-decoration:underline">hevini.com</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

/** Plain-text footer for the text version, which spam filters and some watches read. */
export function textFooter(o: Pick<LayoutOpts, "reason" | "unsubscribe" | "settingsUrl" | "postalAddress" | "emailSettings" | "madeBy">) {
  return [
    "\n—",
    o.reason,
    o.unsubscribe ? `${o.unsubscribe.label}: ${o.unsubscribe.url}` : "",
    `${o.emailSettings ?? "Email settings"}: ${o.settingsUrl}`,
    `${o.madeBy ?? "10IS is made by Hevini Sporting"}${o.postalAddress ? `, ${o.postalAddress}` : ""} · hevini.com`,
  ]
    .filter((l) => l !== "")
    .join("\n");
}
