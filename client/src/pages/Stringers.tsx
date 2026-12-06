import * as React from "react";
import { normaliseWebsite } from "@shared/urls";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  CalendarCheck,
  Check,
  Clock,
  Globe,
  Info,
  LocateFixed,
  Mail,
  MapPin,
  Navigation,
  Pencil,
  Phone,
  Plus,
  Search,
  Send,
  Star,
  Store,
  Trash2,
  Wrench,
} from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Badge, Card, EmptyState, Segmented, Skeleton } from "@/components/ui/surface";
import { ConfirmSheet } from "@/components/ui/sheet";
import { UpgradeCard } from "@/components/UpgradeCard";
import { StringerForm } from "@/features/StringerForm";
import { useMe } from "@/hooks/use-me";
import { InviteStringerButton, InviteStringerSheet, locallyInvited } from "@/features/market/InviteStringer";
import { JoinedStringers } from "@/features/market/JoinedStringers";
import { OpenYourShopCard } from "@/features/market/OpenYourShop";
import { DemoBadge, RatingInline, RunBy10isBadge } from "@/features/market/bits";
import { ACTIVE_STATUSES, bookingQuery, cents, prefillFromSearch, turnaroundLabel, type PlayerBooking } from "@/features/market/types";
import {
  DEFAULT_RADIUS,
  WIDE_RADIUS,
  geolocationPermission,
  milesLabel,
  nearbyUrl,
  storeSpot,
  storedSpot,
  useGeolocation,
  type NearbyPlaceResult,
  type NearbyResponse,
  type NearbyShopResult,
  type Spot,
} from "@/features/market/nearby";
import { useDeleteStringer, useMyStringers } from "@/hooks/use-bag";
import { api, ApiError, get } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MyStringer, SavedStringerJson } from "@/lib/types";

type Tab = "near" | "mine";

function directionsUrl(name: string, address?: string | null, placeId?: string | null) {
  const params = new URLSearchParams({ api: "1", query: [name, address].filter(Boolean).join(", ") });
  if (placeId) params.set("query_place_id", placeId);
  return `https://www.google.com/maps/search/?${params}`;
}

interface HomeArea {
  homeCity: string | null;
  homeState: string | null;
  homeZip: string | null;
  locationSource: string | null;
}

/**
 * One place to find and book a stringer: every stringer near the player,
 * 10IS shops and everyone else, nearest first. Shops on 10IS get "Book";
 * the rest get "Invite to 10IS". "My stringers" is the other tab.
 */
export default function Stringers() {
  const { signedIn } = useMe();
  const mine = useMyStringers(signedIn);
  const [tab, setTab] = React.useState<Tab>(() => (new URLSearchParams(window.location.search).get("tab") === "mine" ? "mine" : "near"));
  const bookings = useQuery<PlayerBooking[]>({ queryKey: ["/api/bookings"], enabled: signedIn });

  // A pending booking (from a reminder, setup or string page) rides along to the shop page.
  const carry = React.useMemo(() => {
    const p = prefillFromSearch(window.location.search);
    return p ? bookingQuery(p) : "";
  }, []);

  const past = bookings.data ?? [];
  const active = past.filter((b) => ACTIVE_STATUSES.includes(b.status));
  const savedCount = signedIn ? mine.data?.length ?? 0 : 0;

  return (
    <Page>
      <header className="mb-5 sm:mb-8">
        <p className="eyebrow mb-2">Stringers</p>
        <h1 className="display text-[2.5rem] leading-[1] sm:text-6xl">
          Book a stringer <em className="text-brand">near you</em>
        </h1>
        <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-muted">
          {carry
            ? "Pick a shop and your racket, strings and tension come with you."
            : "Every stringer nearby, nearest first. Book the ones on 10IS in two taps, and invite the rest."}
        </p>
      </header>

      {past.length > 0 && (
        <Link href="/bookings" className="group mb-5 block">
          <div className="flex items-center justify-between gap-4 rounded-2xl bg-ink px-5 py-4 text-bg transition-transform duration-300 ease-spring group-active:scale-[0.99]">
            <div className="min-w-0">
              <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-ball">Your restrings</p>
              <p className="mt-0.5 truncate font-medium">
                {active.length ? `${active.length} in progress · ${active[0].shop.name}` : `${past.length} past booking${past.length === 1 ? "" : "s"}`}
              </p>
            </div>
            <ArrowRight className="size-5 shrink-0 transition-transform group-hover:translate-x-0.5" />
          </div>
        </Link>
      )}

      <JoinedStringers className="mb-5" />

      <Segmented
        label="Stringers view"
        value={tab}
        onChange={setTab}
        className="mb-5 w-full sm:w-auto"
        options={[
          { value: "near", label: "Near me" },
          {
            value: "mine",
            label: (
              <span className="inline-flex items-center gap-1.5">
                My stringers
                {savedCount > 0 && <span className="rounded-full bg-surface-2 px-1.5 text-2xs tabular text-muted">{savedCount}</span>}
              </span>
            ),
          },
        ]}
      />

      {tab === "near" ? <NearMe carry={carry} /> : signedIn ? <MyStringers /> : <SignedOutMine />}

      <CityLinks />

      <div className="mt-12 grid gap-3 sm:grid-cols-2">
        <Link href="/stringers/all" className="group">
          <Card className="flex h-full items-center gap-4 p-4 transition-all duration-300 ease-spring group-hover:shadow-lift">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
              <Store className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Every shop on 10IS</p>
              <p className="text-sm text-muted">Browse them all, A to Z.</p>
            </div>
            <ArrowRight className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
          </Card>
        </Link>
        <OpenYourShopCard />
      </div>
    </Page>
  );
}

/** "Stringers by city": every city with a 10IS shop, so each city page is one tap (and one link) away. */
function CityLinks() {
  const cities = useQuery<Array<{ city: string; state: string; path: string; shops: number }>>({ queryKey: ["/api/stringers/cities"], staleTime: 10 * 60_000 });
  if (!cities.data?.length) return null;
  return (
    <section className="mt-12">
      <h2 className="eyebrow mb-3">Stringers by city</h2>
      <div className="flex flex-wrap gap-2">
        {cities.data.map((c) => (
          <Link key={c.path} href={c.path} className="rounded-full bg-surface px-4 py-2 text-sm font-medium shadow-card ring-1 ring-line hover:ring-ink/20">
            {c.city}, {c.state}
          </Link>
        ))}
      </div>
    </section>
  );
}

// ─── Near me ────────────────────────────────────────────────────────────────

function NearMe({ carry }: { carry: string }) {
  const { signedIn, loading: meLoading } = useMe();
  const qc = useQueryClient();
  const saved = useMyStringers(signedIn);
  const home = useQuery<HomeArea>({ queryKey: ["/api/account/location"], enabled: signedIn, staleTime: 5 * 60_000 });
  const geo = useGeolocation();
  const [spot, setSpot] = React.useState<Spot | null>(null);
  const [radius, setRadius] = React.useState(DEFAULT_RADIUS);
  const [decided, setDecided] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [saving, setSaving] = React.useState<NearbyPlaceResult | null>(null);
  const [nudge, setNudge] = React.useState(false);
  const [inviting, setInviting] = React.useState<NearbyPlaceResult | null>(null);
  const [justInvited, setJustInvited] = React.useState<Set<string>>(() => locallyInvited());
  const [dismissedSave, setDismissedSave] = React.useState<string | null>(null);
  const [addingOwn, setAddingOwn] = React.useState(false);

  // Where to start, without ever popping the browser's location prompt unasked:
  // a place in the link → the saved home area → last time on this device → location already allowed.
  React.useEffect(() => {
    if (decided || meLoading || (signedIn && home.isLoading)) return;
    setDecided(true);
    const near = new URLSearchParams(window.location.search).get("near")?.trim();
    if (near && near.length >= 2) return setSpot({ kind: "text", q: near.slice(0, 120) });
    if (signedIn && (home.data?.homeZip || home.data?.homeCity)) return setSpot({ kind: "home" });
    const stored = storedSpot();
    if (stored?.kind === "text") return setSpot({ kind: "text", q: stored.q });
    geolocationPermission().then((p) => {
      if (p === "granted") locateMe();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decided, meLoading, signedIn, home.isLoading]);

  async function locateMe() {
    const pos = await geo.locate();
    if (!pos) return;
    setSpot({ kind: "gps", ...pos });
    setRadius(DEFAULT_RADIUS);
    setEditing(false);
    storeSpot({ kind: "gps" });
  }

  function searchText(q: string) {
    const t = q.trim();
    if (t.length < 2) return;
    setSpot({ kind: "text", q: t });
    setRadius(DEFAULT_RADIUS);
    setEditing(false);
    storeSpot({ kind: "text", q: t });
  }

  const url = spot ? nearbyUrl(spot, radius) : null;
  const search = useQuery<NearbyResponse>({
    queryKey: [url],
    queryFn: () => get<NearbyResponse>(url!),
    enabled: !!url,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const data = search.data;
  const err = search.error;

  const saveHome = useMutation({
    mutationFn: (text: string) => api<HomeArea>("PATCH", "/api/account/location", { text }),
    onSuccess: (d) => {
      qc.setQueryData(["/api/account/location"], d);
      toast.success("Home area saved", { description: "Stringers near it show straight away next time. Change it any time in Account." });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save that."),
  });

  const savedPlaceIds = new Set((saved.data ?? []).map((s) => s.stringerPlaceId).filter(Boolean));
  const hasHome = !!(home.data?.homeCity || home.data?.homeZip);
  const offerHome =
    signedIn && data?.origin.saveAs && data.origin.source !== "home" && dismissedSave !== data.origin.saveAs && !saveHome.isSuccess && (!hasHome || home.data?.locationSource !== "entered");

  // ── No place yet: ask once, with a typed fallback right there.
  if (!spot || editing) {
    return (
      <LocationPrimer
        state={geo.state}
        onLocate={locateMe}
        onSearch={searchText}
        onCancel={spot ? () => setEditing(false) : undefined}
        initial={spot?.kind === "text" ? spot.q : ""}
      />
    );
  }

  const shops = (data?.results ?? []).filter((r): r is NearbyShopResult => r.kind === "shop");

  return (
    <div className="space-y-4">
      <OriginBar
        label={data?.origin.label ?? (spot.kind === "gps" ? "your location" : spot.kind === "text" ? spot.q : "your home area")}
        source={spot.kind === "gps" ? "gps" : spot.kind === "home" ? "home" : "search"}
        radius={radius}
        onChange={() => setEditing(true)}
      />

      {offerHome && data?.origin.saveAs && (
        <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <MapPin className="hidden size-5 shrink-0 text-grass sm:block" aria-hidden />
          <p className="flex-1 text-sm leading-relaxed">
            <span className="font-semibold">Save {data.origin.saveAs} as your home area?</span>{" "}
            <span className="text-muted">You'll see stringers here straight away next time. City-level only, never your exact location.</span>
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setDismissedSave(data.origin.saveAs)}>
              Not now
            </Button>
            <Button size="sm" variant="ink" loading={saveHome.isPending} onClick={() => saveHome.mutate(data.origin.saveAs!)}>
              <Check /> Save
            </Button>
          </div>
        </Card>
      )}

      {nudge && !signedIn && (
        <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <div className="flex-1">
            <p className="font-semibold">Save stringers to your account</p>
            <p className="mt-0.5 text-sm text-muted">A free account keeps your stringers, rackets and restring history together.</p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href="/login?next=/stringers">Log in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/signup?next=/stringers">Join free</Link>
            </Button>
          </div>
        </Card>
      )}

      {search.isLoading && <ListSkeleton />}

      {err && (
        <EmptyState
          icon={<MapPin />}
          title={err instanceof ApiError && err.status === 404 ? "We couldn't find that place" : "Search is resting"}
          body={err instanceof ApiError && err.message ? err.message : "Stringer search is unavailable right now. Try again in a moment."}
          action={
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="ink" onClick={() => setEditing(true)}>
                <Search /> Try another place
              </Button>
              {!(err instanceof ApiError && err.status === 404) && (
                <Button variant="secondary" onClick={() => search.refetch()}>
                  Try again
                </Button>
              )}
            </div>
          }
        />
      )}

      {data && data.places !== "ok" && data.results.length > 0 && (
        <p className="flex items-start gap-2 rounded-2xl bg-surface-2/70 px-4 py-3 text-sm text-muted">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Showing shops on 10IS only.{" "}
            {data.places === "error" ? "Our search of every local stringer is down for a moment." : "Search of every local stringer isn't switched on here."}
          </span>
        </p>
      )}

      {data && data.results.length === 0 && (
        <EmptyState
          icon={<Search />}
          title={`No stringers within ${data.radiusMiles} mi`}
          body={
            <>
              We looked around <span className="font-medium text-ink">{data.origin.label}</span>
              {data.places !== "ok" ? " for shops on 10IS" : ""}. {radius < WIDE_RADIUS ? "Try a wider area, or" : "Try"} a nearby city. Club pro shops often
              string too: ask at the front desk, then add them and invite them to 10IS.
            </>
          }
          action={
            <div className="flex flex-col gap-2 sm:flex-row">
              {radius < WIDE_RADIUS && (
                <Button variant="ink" onClick={() => setRadius(WIDE_RADIUS)}>
                  Search within {WIDE_RADIUS} mi
                </Button>
              )}
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Search /> Another place
              </Button>
              {signedIn && (
                <Button variant="ghost" onClick={() => setAddingOwn(true)}>
                  <Plus /> Add a stringer you know
                </Button>
              )}
            </div>
          }
        />
      )}

      {data && data.results.length > 0 && (
        <>
          <p className="text-sm text-muted">
            <span className="font-semibold text-ink tabular">{data.total}</span> stringer{data.total === 1 ? "" : "s"} within {data.radiusMiles} mi
            {shops.length > 0 && (
              <>
                {" "}
                · <span className="font-semibold text-grass">{shops.length} on 10IS</span>
              </>
            )}
            . Nearest first; shops can't pay to rank higher.{" "}
            <Link href="/how-we-rank" className="underline underline-offset-2">
              How we rank
            </Link>
          </p>
          <ul className="grid gap-3 md:grid-cols-2">
            {data.results.map((r, i) => (
              <li key={r.key} className="min-w-0 animate-fade-up" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                {r.kind === "shop" ? (
                  <ShopResultCard result={r} carry={carry} />
                ) : (
                  <PlaceResultCard
                    result={r}
                    saved={r.saved || savedPlaceIds.has(r.place.placeId)}
                    invited={r.invited || justInvited.has(r.place.placeId)}
                    onInvite={() => setInviting(r)}
                    onSave={() => (signedIn ? setSaving(r) : setNudge(true))}
                  />
                )}
              </li>
            ))}
          </ul>
          {data.limited && (
            <UpgradeCard
              title={`See all ${data.total} stringers`}
              body={`Free shows every 10IS shop and the nearest ${data.results.filter((r) => r.kind === "place").length} others. Pro shows every stringer near you.`}
            />
          )}
          {radius < WIDE_RADIUS && data.results.length < 4 && (
            <button type="button" onClick={() => setRadius(WIDE_RADIUS)} className="text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
              Search a wider area ({WIDE_RADIUS} mi)
            </button>
          )}
        </>
      )}

      {inviting && (
        <InviteStringerSheet
          open={!!inviting}
          onOpenChange={(v) => !v && setInviting(null)}
          target={{ place: { placeId: inviting.place.placeId, name: inviting.place.name, address: inviting.place.address } }}
          name={inviting.place.name}
          onInvited={() => {
            const id = inviting.place.placeId;
            setJustInvited((s) => new Set(s).add(id));
            // Mark it in the cached list; refetching would cost another Google search.
            if (url)
              qc.setQueryData<NearbyResponse>([url], (d) =>
                d ? { ...d, results: d.results.map((r) => (r.kind === "place" && r.place.placeId === id ? { ...r, invited: true } : r)) } : d,
              );
          }}
        />
      )}

      <StringerForm open={addingOwn} onOpenChange={setAddingOwn} />

      <StringerForm
        open={!!saving}
        onOpenChange={(v) => !v && setSaving(null)}
        initial={
          saving
            ? { stringerName: saving.place.name, stringerAddress: saving.place.address, stringerPlaceId: saving.place.placeId || null }
            : undefined
        }
      />
    </div>
  );
}

/** Ask for location only when the player taps; the ZIP/city box works just as well. */
function LocationPrimer({
  state,
  onLocate,
  onSearch,
  onCancel,
  initial,
}: {
  state: ReturnType<typeof useGeolocation>["state"];
  onLocate: () => void;
  onSearch: (q: string) => void;
  onCancel?: () => void;
  initial: string;
}) {
  const [q, setQ] = React.useState(initial);
  const input = React.useRef<HTMLInputElement>(null);
  const blocked = state === "denied" || state === "unavailable";
  React.useEffect(() => {
    if (blocked) input.current?.focus();
  }, [blocked]);

  return (
    <Card className="p-5 sm:p-7">
      <span className="grid size-12 place-items-center rounded-full bg-ball text-ball-ink">
        <MapPin className="size-5" />
      </span>
      <h2 className="display mt-4 text-3xl leading-tight">Who strings near you?</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
        Share your location once and we'll list every stringer nearby, nearest first. We use it for this search only and never store where you are.
      </p>

      {!blocked && (
        <Button size="lg" className="mt-5 w-full sm:w-auto" onClick={onLocate} loading={state === "locating"}>
          {state !== "locating" && <LocateFixed />} Use my location
        </Button>
      )}

      {blocked && (
        <p role="alert" className="mt-5 rounded-2xl bg-clay/10 px-4 py-3 text-sm leading-relaxed text-ink">
          {state === "denied"
            ? "Location is turned off for 10IS. Type your ZIP code or city below, or allow location for this site in your browser settings."
            : "We couldn't get your location just now. Type your ZIP code or city below."}
        </p>
      )}

      <form
        className="mt-5"
        onSubmit={(e) => {
          e.preventDefault();
          onSearch(q);
        }}
      >
        <label htmlFor="near-q" className="mb-2 block text-sm font-medium">
          {blocked ? "Your ZIP code or city" : "Or type a ZIP code or city"}
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input
              id="near-q"
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="e.g. 97214 or Austin"
              className="pl-11"
              enterKeyHint="search"
              autoComplete="postal-code"
              maxLength={120}
            />
          </div>
          <Button type="submit" variant="ink" disabled={q.trim().length < 2} className="shrink-0">
            Search
          </Button>
        </div>
      </form>

      {onCancel && (
        <Button variant="ghost" size="sm" className="-ml-3 mt-3" onClick={onCancel}>
          Cancel
        </Button>
      )}
    </Card>
  );
}

function OriginBar({ label, source, radius, onChange }: { label: string; source: "gps" | "search" | "home"; radius: number; onChange: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-2.5 shadow-card ring-1 ring-line">
      {source === "gps" ? <Navigation className="size-4 shrink-0 text-grass" aria-hidden /> : <MapPin className="size-4 shrink-0 text-grass" aria-hidden />}
      <p className="min-w-0 flex-1 truncate text-sm">
        <span className="text-muted">{source === "home" ? "Near home · " : "Near "}</span>
        <span className="font-semibold">{label}</span>
        <span className="hidden text-muted sm:inline"> · within {radius} mi</span>
      </p>
      <Button variant="ghost" size="sm" className="-mr-2 shrink-0" onClick={onChange}>
        Change
      </Button>
    </div>
  );
}

function Distance({ d }: { d: number | null }) {
  const label = milesLabel(d);
  if (!label) return null;
  return <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 font-mono text-xs font-semibold tabular text-ink">{label}</span>;
}

export function ShopResultCard({ result, carry }: { result: NearbyShopResult; carry: string }) {
  const s = result.shop;
  const profile = `/shops/${s.slug}`;
  const book = `${profile}?${carry || "book=1"}`;
  return (
    <Card className="flex h-full flex-col p-5 ring-2 ring-grass/25">
      <div className="flex items-start justify-between gap-3">
        <Link href={profile} className="min-w-0 hover:underline">
          <h3 className="display text-2xl leading-tight">{s.name}</h3>
        </Link>
        <Distance d={result.distanceMiles} />
      </div>
      <p className="mt-1 truncate text-sm text-muted">{[s.address, s.city].filter(Boolean).join(", ") || s.tagline || "Stringing shop"}</p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Badge tone="grass">
          <CalendarCheck className="size-3" /> On 10IS
        </Badge>
        {!s.acceptingBookings && <Badge>Not taking bookings</Badge>}
        {result.saved && (
          <Badge>
            <BookmarkCheck className="size-3" /> Your stringer
          </Badge>
        )}
        {s.isDemo && <DemoBadge />}
        {s.affiliatedWith10is && <RunBy10isBadge />}
        <RatingInline rating={s.rating} />
      </div>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        <span className="inline-flex items-center gap-1">
          <Wrench className="size-3.5" aria-hidden /> From <span className="font-mono font-semibold tabular text-ink">{cents(s.labourCents, s.currency)}</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3.5" aria-hidden /> {turnaroundLabel(s.turnaroundHours)}
        </span>
      </p>
      <div className="mt-auto flex gap-2 pt-4">
        {s.acceptingBookings ? (
          <Button asChild size="md" className="flex-1">
            <Link href={book}>
              <CalendarCheck /> Book
            </Link>
          </Button>
        ) : (
          <Button asChild size="md" variant="secondary" className="flex-1">
            <Link href={profile}>View shop</Link>
          </Button>
        )}
        <Button asChild size="md" variant="outline" aria-label={`Directions to ${s.name}`}>
          <a href={directionsUrl(s.name, [s.address, s.city].filter(Boolean).join(", "))} target="_blank" rel="noopener noreferrer">
            <Navigation />
          </a>
        </Button>
      </div>
    </Card>
  );
}

function PlaceResultCard({
  result,
  saved,
  invited,
  onInvite,
  onSave,
}: {
  result: NearbyPlaceResult;
  saved: boolean;
  invited: boolean;
  onInvite: () => void;
  onSave: () => void;
}) {
  const p = result.place;
  return (
    <Card className="flex h-full flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 font-semibold leading-snug">{p.name}</h3>
        <Distance d={result.distanceMiles} />
      </div>
      <p className="mt-1 flex items-start gap-1.5 text-sm text-muted">
        <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span className="min-w-0 break-words">{p.address}</span>
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {p.rating != null && (
          <Badge tone="ball">
            <Star className="size-3 fill-current" /> {p.rating.toFixed(1)}
            {p.ratingCount != null && <span className="font-normal opacity-70">({p.ratingCount})</span>}
          </Badge>
        )}
        {p.openNow === true && <Badge tone="grass">Open now</Badge>}
        {p.openNow === false && <Badge>Closed now</Badge>}
        {saved && (
          <Badge>
            <BookmarkCheck className="size-3" /> Saved
          </Badge>
        )}
        <span className="text-xs text-muted">Not on 10IS yet</span>
      </div>
      <div className="mt-auto flex gap-2 pt-4">
        {invited ? (
          <Button size="md" variant="secondary" className="flex-1 text-grass" onClick={onInvite} aria-label={`Invited. Share the invite to ${p.name} again`}>
            <Check /> Invited
          </Button>
        ) : (
          <Button size="md" variant="ink" className="flex-1" onClick={onInvite}>
            <Send /> Invite to 10IS
          </Button>
        )}
        <Button asChild size="md" variant="outline" aria-label={`Directions to ${p.name}`}>
          <a href={directionsUrl(p.name, p.address, p.placeId)} target="_blank" rel="noopener noreferrer">
            <Navigation />
          </a>
        </Button>
        {!saved && (
          <Button size="md" variant="outline" onClick={onSave} aria-label={`Save ${p.name} to my stringers`}>
            <Bookmark />
          </Button>
        )}
      </div>
    </Card>
  );
}

// ─── My stringers ───────────────────────────────────────────────────────────

function MyStringers() {
  const list = useMyStringers();
  const del = useDeleteStringer();
  const [editing, setEditing] = React.useState<SavedStringerJson | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [removing, setRemoving] = React.useState<MyStringer | null>(null);

  if (list.isLoading) return <ListSkeleton />;
  if (list.error) {
    return <EmptyState title="Couldn't load your stringers" body={(list.error as Error).message} action={<Button variant="secondary" onClick={() => list.refetch()}>Try again</Button>} />;
  }

  const stringers = list.data ?? [];

  return (
    <div className="space-y-5">
      {stringers.length === 0 ? (
        <EmptyState
          icon={<Wrench />}
          title="No stringers saved yet"
          body="Save the shop or person who strings your rackets. You can link every restring to them and keep their number handy."
          action={
            <Button onClick={() => setAdding(true)}>
              <Plus /> Add a stringer
            </Button>
          }
        />
      ) : (
        <>
          <ul className="grid gap-3 md:grid-cols-2">
            {stringers.map((s, i) => (
              <li key={s.id} className="animate-fade-up" style={{ animationDelay: `${i * 40}ms` }}>
                <MyStringerCard stringer={s} onEdit={() => setEditing(s)} onDelete={() => setRemoving(s)} />
              </li>
            ))}
          </ul>
          <Button variant="secondary" onClick={() => setAdding(true)} className="w-full sm:w-auto">
            <Plus /> Add a stringer manually
          </Button>
        </>
      )}

      <StringerForm open={adding || !!editing} onOpenChange={(v) => { if (!v) { setAdding(false); setEditing(null); } }} stringer={editing} />

      <ConfirmSheet
        open={!!removing}
        onOpenChange={(v) => !v && setRemoving(null)}
        title="Remove stringer?"
        body={
          <>
            <strong className="text-ink">{removing?.stringerName}</strong> will be removed from your list.
            {removing && removing.jobCount > 0 && " Your restring history stays — those entries just won't show a stringer."}
          </>
        }
        confirmLabel="Remove"
        loading={del.isPending}
        onConfirm={() =>
          removing &&
          del.mutate(removing.id, {
            onSuccess: () => {
              toast.success("Stringer removed");
              setRemoving(null);
            },
          })
        }
      />
    </div>
  );
}

function MyStringerCard({ stringer: s, onEdit, onDelete }: { stringer: MyStringer; onEdit: () => void; onDelete: () => void }) {
  return (
    <Card className="flex h-full flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="display text-2xl leading-tight">{s.stringerName}</h3>
          {s.stringerAddress && (
            <p className="mt-1 flex items-start gap-1.5 text-sm text-muted">
              <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>{s.stringerAddress}</span>
            </p>
          )}
        </div>
        <div className="-mr-2 -mt-1 flex shrink-0">
          <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label={`Edit ${s.stringerName}`}>
            <Pencil />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={onDelete} aria-label={`Remove ${s.stringerName}`} className="hover:text-brand">
            <Trash2 />
          </Button>
        </div>
      </div>

      <p className="mt-3 text-xs text-muted">
        {s.jobCount > 0 ? (
          <>
            <span className="font-semibold text-ink tabular">{s.jobCount}</span> restring{s.jobCount === 1 ? "" : "s"}
            {s.lastJobAt && <> · last {formatDate(s.lastJobAt)}</>}
          </>
        ) : (
          "No restrings logged with them yet"
        )}
      </p>

      {s.notes && <p className="mt-3 whitespace-pre-line rounded-xl bg-surface-2/70 px-3.5 py-2.5 text-sm leading-relaxed">{s.notes}</p>}

      {s.shopSlug ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-grass-soft px-4 py-3">
          <p className="text-sm font-medium text-grass">Takes bookings on 10IS</p>
          <Button asChild size="sm">
            <Link href={`/shops/${s.shopSlug}?book=1`}>
              <CalendarCheck /> Book
            </Link>
          </Button>
        </div>
      ) : (
        <div className="mt-4 rounded-2xl border border-dashed border-line px-4 py-3">
          {s.invited ? (
            <p className="flex items-start gap-2 text-sm text-muted">
              <Check className="mt-0.5 size-4 shrink-0 text-grass" aria-hidden />
              <span>
                <span className="font-semibold text-grass">Invited.</span> We'll tell you when {s.stringerName.split(/\s+/)[0]} opens their shop on 10IS.
              </span>
            </p>
          ) : (
            <p className="text-sm text-muted">Book {s.stringerName.split(/\s+/)[0]} in two taps next time: invite them to take bookings on 10IS. It's free for them.</p>
          )}
          <InviteStringerButton savedStringerId={s.id} name={s.stringerName} size="sm" variant="secondary" className="mt-3">
            {s.invited ? (
              <>
                <Send /> Share the invite again
              </>
            ) : undefined}
          </InviteStringerButton>
        </div>
      )}

      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        {s.phone && (
          <Button asChild size="sm" variant="ink">
            <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`}>
              <Phone /> Call
            </a>
          </Button>
        )}
        {s.email && (
          <Button asChild size="sm" variant="outline">
            <a href={`mailto:${s.email}`}>
              <Mail /> Email
            </a>
          </Button>
        )}
        {s.website && (
          <Button asChild size="sm" variant="outline">
            <a href={normaliseWebsite(s.website) ?? undefined} target="_blank" rel="noopener noreferrer">
              <Globe /> Website
            </a>
          </Button>
        )}
        {(s.stringerAddress || s.stringerPlaceId) && (
          <Button asChild size="sm" variant="outline">
            <a href={directionsUrl(s.stringerName, s.stringerAddress, s.stringerPlaceId)} target="_blank" rel="noopener noreferrer">
              <Navigation /> Directions
            </a>
          </Button>
        )}
      </div>
    </Card>
  );
}

function SignedOutMine() {
  return (
    <EmptyState
      icon={<Bookmark />}
      title="Keep your stringers together"
      body="Save the people who string your rackets, link every restring to them, and get reminded when it's time to go back."
      action={
        <div className="flex gap-2">
          <Button asChild variant="ghost">
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild>
            <Link href="/signup">Join free</Link>
          </Button>
        </div>
      }
    />
  );
}

function ListSkeleton() {
  return (
    <div className="grid gap-3 md:grid-cols-2" aria-busy="true" aria-label="Loading">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-40 rounded-2xl" />
      ))}
    </div>
  );
}
