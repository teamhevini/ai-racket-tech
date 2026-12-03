/**
 * Public URLs for things search engines index. Client links and the server's
 * canonical tags both come from here, so they can never disagree.
 */

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

/** /rackets/12-babolat-pure-aero: the id is what's looked up; the words are for people and search. */
export const racketPath = (r: { id: number; brand: string; model: string }) => `/rackets/${r.id}-${slugify(`${r.brand} ${r.model}`)}`;

export const stringPath = (s: { id: number }) => `/strings/${s.id}`;
export const shopPath = (s: { slug: string }) => `/shops/${s.slug}`;
export const brandPath = (b: { slug: string }) => `/brands/${b.slug}`;

/** /stringers/or/portland */
export const cityPath = (c: { city: string; state: string }) => `/stringers/${c.state.toLowerCase()}/${slugify(c.city)}`;

/** The id at the front of "12-babolat-pure-aero", or null. */
export function leadingId(param: string | undefined): number | null {
  const m = /^(\d{1,9})(?:-|$)/.exec(param ?? "");
  return m ? Number(m[1]) : null;
}
