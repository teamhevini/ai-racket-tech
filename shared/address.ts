/**
 * Split a one-line US address from Google ("1 Court Rd, Portland, OR 97214, USA")
 * into the parts the shop form asks for. Anything it can't place is left out,
 * never guessed.
 */
export function parseUsAddress(raw: string | null | undefined): { street: string | null; city: string | null; state: string | null; zip: string | null } {
  const empty = { street: null, city: null, state: null, zip: null };
  if (!raw) return empty;
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((p) => !/^(usa|us|united states)$/i.test(p));
  if (!parts.length) return empty;
  // "OR 97214" / "OR" / "97214"
  const last = parts[parts.length - 1];
  const m = last.match(/^([A-Za-z]{2})?\s*(\d{5})?(?:-\d{4})?$/);
  if (m && (m[1] || m[2])) {
    parts.pop();
    const city = parts.length ? parts.pop()! : null;
    return { street: parts.length ? parts.join(", ") : null, city, state: m[1]?.toUpperCase() ?? null, zip: m[2] ?? null };
  }
  // No state/ZIP at the end: treat a two-part address as "street, city".
  if (parts.length >= 2) {
    const city = parts.pop()!;
    return { street: parts.join(", "), city, state: null, zip: null };
  }
  return { ...empty, city: parts[0] };
}
