/**
 * A public website link. Bare domains get https:// added; anything that isn't an
 * http(s) address with a real host name (e.g. a javascript: link) is rejected,
 * because these are rendered as clickable links on public pages.
 */
export function normaliseWebsite(v: string | null | undefined): string | null {
  if (!v) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    if ((u.protocol !== "https:" && u.protocol !== "http:") || !u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}
