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
import { ACTIVE_STATUSES, bookingQuery, cents, prefillFromSearch, type PlayerBooking } from "@/features/market/types";
import {
  DEFAULT_RADIUS,
  WIDE_RADIUS,
  geolocationPermission,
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
import { Trans, useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { countryName, distanceUnitFor, isUS, postalFor, type DistanceUnit } from "@shared/countries";
import { CountrySelect } from "@/components/intl/CountrySelect";
import { useCountry } from "@/hooks/use-country";
import { formatDistance, radiusLabel } from "@/lib/intl";

/** A town people recognise, for the search box's example. */
const EXAMPLE_TOWN: Record<string, string> = {
  GB: "Liverpool", IE: "Dublin", CA: "Toronto", AU: "Melbourne", NZ: "Auckland", DE: "München", AT: "Wien", CH: "Zürich",
  FR: "Lyon", BE: "Bruxelles", ES: "Valencia", MX: "Guadalajara", AR: "Córdoba", IT: "Milano", NL: "Utrecht", PT: "Porto", SE: "Göteborg",
};

function turnaroundText(t: TFunction, hours: number) {
  if (hours <= 24) return hours <= 4 ? t("turnaround.hours", { count: hours }) : t("turnaround.sameDay");
  return t("turnaround.days", { count: Math.round(hours / 24) });
}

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
  const { t } = useTranslation("stringers");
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
    <Page className="pt-2 sm:pt-6">
      <header className="mb-4 sm:mb-6">
        <h1 className="display text-[2.125rem] leading-[1.1] sm:text-5xl">
          <Trans t={t} i18nKey="title" components={{ em: <em className="text-brand" /> }} />
        </h1>
        <p className="mt-1.5 max-w-xl text-[0.9375rem] leading-relaxed text-muted">{carry ? t("subCarry") : t("sub")}</p>
      </header>

      {past.length > 0 && (
        <Link href="/bookings" className="group mb-5 block">
          <div className="flex items-center justify-between gap-4 rounded-2xl bg-panel px-5 py-4 text-panel-ink transition-transform duration-300 ease-spring group-active:scale-[0.99]">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ball">{t("yourRestrings")}</p>
              <p className="mt-0.5 truncate font-medium">
                {active.length ? t("inProgress", { count: active.length, shop: active[0].shop.name }) : t("pastBookings", { count: past.length })}
              </p>
            </div>
            <ArrowRight className="size-5 shrink-0 transition-transform group-hover:translate-x-0.5" />
          </div>
        </Link>
      )}

      <JoinedStringers className="mb-5" />

      <Segmented
        label={t("view")}
        value={tab}
        onChange={setTab}
        className="mb-5 w-full sm:w-auto"
        options={[
          { value: "near", label: t("tabNear") },
          {
            value: "mine",
            label: (
              <span className="inline-flex items-center gap-1.5">
                {t("tabMine")}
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
              <p className="font-semibold">{t("everyShop")}</p>
              <p className="text-sm text-muted">{t("everyShopBody")}</p>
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
  const { t, i18n } = useTranslation("stringers");
  const cities = useQuery<Array<{ city: string; state: string; country?: string; path: string; shops: number }>>({ queryKey: ["/api/stringers/cities"], staleTime: 10 * 60_000 });
  if (!cities.data?.length) return null;
  return (
    <section className="mt-12">
      <h2 className="eyebrow mb-3">{t("byCity")}</h2>
      <div className="flex flex-wrap gap-2">
        {cities.data.map((c) => (
          <Link key={c.path} href={c.path} className="rounded-full bg-surface px-4 py-2 text-sm font-medium hover:ring-ink/20">
            {c.city}, {c.country && !isUS(c.country) ? countryName(c.country, i18n.language) : c.state}
          </Link>
        ))}
      </div>
    </section>
  );
}

// ─── Near me ────────────────────────────────────────────────────────────────

function NearMe({ carry }: { carry: string }) {
  const { signedIn, loading: meLoading } = useMe();
  const { t } = useTranslation("stringers");
  const { country: myCountry } = useCountry();
  // Which country a typed place is in. Starts at the person's own; the box can change it for one search.
  const [country, setCountry] = React.useState(myCountry);
  React.useEffect(() => setCountry(myCountry), [myCountry]);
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
    const params = new URLSearchParams(window.location.search);
    const near = params.get("near")?.trim();
    const inCountry = params.get("country")?.trim().toUpperCase();
    if (inCountry && /^[A-Z]{2}$/.test(inCountry)) setCountry(inCountry);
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

  const url = spot ? nearbyUrl(spot, radius, country) : null;
  const search = useQuery<NearbyResponse>({
    queryKey: [url],
    queryFn: () => get<NearbyResponse>(url!),
    enabled: !!url,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const data = search.data;
  const err = search.error;
  const searchCountry = data?.origin.country ?? country;
  const unit: DistanceUnit = data?.origin.unit ?? distanceUnitFor(searchCountry);
  const r = (miles: number) => radiusLabel(miles, unit);

  const saveHome = useMutation({
    mutationFn: (text: string) => api<HomeArea>("PATCH", "/api/account/location", { text, country: searchCountry }),
    onSuccess: (d) => {
      qc.setQueryData(["/api/account/location"], d);
      toast.success(t("saveHome.saved"), { description: t("saveHome.savedBody") });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("saveHome.failed")),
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
        country={country}
        onCountry={setCountry}
      />
    );
  }

  const shops = (data?.results ?? []).filter((r): r is NearbyShopResult => r.kind === "shop");

  return (
    <div className="space-y-4">
      <OriginBar
        label={data?.origin.label ?? (spot.kind === "gps" ? t("origin.yourLocation") : spot.kind === "text" ? spot.q : t("origin.yourHome"))}
        source={spot.kind === "gps" ? "gps" : spot.kind === "home" ? "home" : "search"}
        radius={r(radius)}
        onChange={() => setEditing(true)}
      />

      {offerHome && data?.origin.saveAs && (
        <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <MapPin className="hidden size-5 shrink-0 text-grass sm:block" aria-hidden />
          <p className="flex-1 text-sm leading-relaxed">
            <span className="font-semibold">{t("saveHome.q", { place: data.origin.saveAs })}</span> <span className="text-muted">{t("saveHome.body")}</span>
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setDismissedSave(data.origin.saveAs)}>
              {t("saveHome.notNow")}
            </Button>
            <Button size="sm" variant="ink" loading={saveHome.isPending} onClick={() => saveHome.mutate(data.origin.saveAs!)}>
              <Check /> {t("saveHome.save")}
            </Button>
          </div>
        </Card>
      )}

      {nudge && !signedIn && (
        <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <div className="flex-1">
            <p className="font-semibold">{t("nudge.title")}</p>
            <p className="mt-0.5 text-sm text-muted">{t("nudge.body")}</p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href="/login?next=/stringers">{t("nudge.logIn")}</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/signup?next=/stringers">{t("nudge.join")}</Link>
            </Button>
          </div>
        </Card>
      )}

      {search.isLoading && <ListSkeleton />}

      {err && (
        <EmptyState
          icon={<MapPin />}
          title={err instanceof ApiError && err.status === 404 ? t("error.notFound") : t("error.resting")}
          body={err instanceof ApiError && err.message ? err.message : t("error.restingBody")}
          action={
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="ink" onClick={() => setEditing(true)}>
                <Search /> {t("error.another")}
              </Button>
              {!(err instanceof ApiError && err.status === 404) && (
                <Button variant="secondary" onClick={() => search.refetch()}>
                  {t("error.again")}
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
            {t("onlyShops")} {data.places === "error" ? t("placesDown") : t("placesOff")}
          </span>
        </p>
      )}

      {data && data.results.length === 0 && (
        <EmptyState
          icon={<Search />}
          title={t("empty.title", { radius: r(data.radiusMiles) })}
          body={
            <Trans
              t={t}
              i18nKey="empty.body"
              values={{ place: data.origin.label, onlyShops: data.places !== "ok" ? t("empty.onlyShops") : "" }}
              components={{ b: <span className="font-medium text-ink" /> }}
            />
          }
          action={
            <div className="flex flex-col gap-2 sm:flex-row">
              {radius < WIDE_RADIUS && (
                <Button variant="ink" onClick={() => setRadius(WIDE_RADIUS)}>
                  {t("empty.wider", { radius: r(WIDE_RADIUS) })}
                </Button>
              )}
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Search /> {t("empty.another")}
              </Button>
              {signedIn && (
                <Button variant="ghost" onClick={() => setAddingOwn(true)}>
                  <Plus /> {t("empty.addOwn")}
                </Button>
              )}
            </div>
          }
        />
      )}

      {data && shops.length === 0 && !isUS(searchCountry) && <InviteYourStringer country={searchCountry} />}

      {data && data.results.length > 0 && (
        <>
          <p className="text-sm text-muted">
            <Trans t={t} i18nKey="summary" count={data.total} values={{ radius: r(data.radiusMiles) }} components={{ b: <span className="font-semibold text-ink tabular" /> }} />
            {shops.length > 0 && (
              <>
                {" "}
                · <span className="font-semibold text-grass">{t("onTenis", { count: shops.length })}</span>
              </>
            )}
            .{" "}
            <Link href="/how-we-rank" className="underline underline-offset-2">
              {t("howWeRank")}
            </Link>
          </p>
          <ul className="grid gap-3 md:grid-cols-2">
            {data.results.map((r, i) => (
              <li key={r.key} className="min-w-0 animate-fade-up" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                {r.kind === "shop" ? (
                  <ShopResultCard n={i + 1} result={r} carry={carry} unit={unit} />
                ) : (
                  <PlaceResultCard
                    n={i + 1}
                    unit={unit}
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
              title={t("seeAll", { count: data.total })}
              body={t("seeAllBody", { count: data.results.filter((x) => x.kind === "place").length })}
            />
          )}
          {radius < WIDE_RADIUS && data.results.length < 4 && (
            <button type="button" onClick={() => setRadius(WIDE_RADIUS)} className="text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
              {t("widerLink", { radius: r(WIDE_RADIUS) })}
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
  country,
  onCountry,
}: {
  state: ReturnType<typeof useGeolocation>["state"];
  onLocate: () => void;
  onSearch: (q: string) => void;
  onCancel?: () => void;
  initial: string;
  country: string;
  onCountry: (c: string) => void;
}) {
  const { t } = useTranslation("stringers");
  const us = isUS(country);
  // Short enough for a phone-width box: a town people know, else a postcode.
  const example = EXAMPLE_TOWN[country] ?? postalFor(country).example ?? countryName(country);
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
      <h2 className="display mt-4 text-3xl leading-tight">{t("primer.title")}</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">{t("primer.body")}</p>

      {!blocked && (
        <Button size="lg" className="mt-5 w-full sm:w-auto" onClick={onLocate} loading={state === "locating"}>
          {state !== "locating" && <LocateFixed />} {t("primer.locate")}
        </Button>
      )}

      {blocked && (
        <p role="alert" className="mt-5 rounded-2xl bg-clay/10 px-4 py-3 text-sm leading-relaxed text-ink">
          {state === "denied" ? t(us ? "primer.deniedUS" : "primer.denied") : t(us ? "primer.unavailableUS" : "primer.unavailable")}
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
          {blocked ? t(us ? "primer.labelBlockedUS" : "primer.labelBlocked") : t(us ? "primer.labelUS" : "primer.label")}
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input
              id="near-q"
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={us ? t("primer.placeholderUS") : t("primer.placeholder", { example })}
              className="pl-11"
              enterKeyHint="search"
              autoComplete="postal-code"
              maxLength={120}
            />
          </div>
          <Button type="submit" variant="ink" disabled={q.trim().length < 2} className="shrink-0">
            {t("primer.search")}
          </Button>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <label htmlFor="near-country" className="shrink-0 text-sm text-muted">
            {t("primer.country")}
          </label>
          <CountrySelect id="near-country" value={country} onChange={onCountry} className="h-10 max-w-[16rem] text-sm" />
        </div>
      </form>

      {onCancel && (
        <Button variant="ghost" size="sm" className="-ml-3 mt-3" onClick={onCancel}>
          {t("primer.cancel")}
        </Button>
      )}
    </Card>
  );
}

function OriginBar({ label, source, radius, onChange }: { label: string; source: "gps" | "search" | "home"; radius: string; onChange: () => void }) {
  const { t } = useTranslation("stringers");
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-2.5">
      {source === "gps" ? <Navigation className="size-4 shrink-0 text-grass" aria-hidden /> : <MapPin className="size-4 shrink-0 text-grass" aria-hidden />}
      <p className="min-w-0 flex-1 truncate text-sm">
        <span className="text-muted">{source === "home" ? t("origin.nearHome") : t("origin.near")}</span>
        <span className="font-semibold">{label}</span>
        <span className="hidden text-muted sm:inline">{t("origin.within", { radius })}</span>
      </p>
      <Button variant="ghost" size="sm" className="-mr-2 shrink-0" onClick={onChange}>
        {t("origin.change")}
      </Button>
    </div>
  );
}

function Distance({ d, unit = "mi" }: { d: number | null; unit?: DistanceUnit }) {
  const { t } = useTranslation("stringers");
  // Shops are placed by postcode or town, so very short distances are only roughly right.
  const label = d == null ? null : (unit === "km" ? d * 1.609344 : d) < 1 ? t("card.underOne", { unit }) : formatDistance(d, unit);
  if (!label) return null;
  return <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 font-mono text-xs font-semibold tabular text-ink">{label}</span>;
}

/** Its place in the list. Nearest first is the only order; nobody can pay to move up. */
function Rank({ n, shop }: { n?: number; shop?: boolean }) {
  if (!n) return null;
  return <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-full text-[0.9375rem] font-medium tabular", shop ? "bg-ball text-ball-ink" : "bg-surface-2")}>{n}</span>;
}

export function ShopResultCard({ n, result, carry, unit = "mi" }: { n?: number; result: NearbyShopResult; carry: string; unit?: DistanceUnit }) {
  const { t } = useTranslation("stringers");
  const s = result.shop;
  const profile = `/shops/${s.slug}`;
  const book = `${profile}?${carry || "book=1"}`;
  return (
    <Card className="flex h-full flex-col p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <Rank n={n} shop />
        <Link href={profile} className="min-w-0 flex-1 pt-1.5 hover:underline">
          <h3 className="text-lg font-medium leading-tight">{s.name}</h3>
        </Link>
        <Distance d={result.distanceMiles} unit={unit} />
      </div>
      <p className="mt-1 truncate text-sm text-muted">{[s.address, s.city].filter(Boolean).join(", ") || s.tagline || t("card.shop")}</p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Badge tone="grass">
          <CalendarCheck className="size-3" /> {t("card.onTenis")}
        </Badge>
        {!s.acceptingBookings && <Badge>{t("card.notTaking")}</Badge>}
        {result.saved && (
          <Badge>
            <BookmarkCheck className="size-3" /> {t("card.yours")}
          </Badge>
        )}
        {s.isDemo && <DemoBadge />}
        {s.affiliatedWith10is && <RunBy10isBadge />}
        <RatingInline rating={s.rating} />
      </div>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        <span className="inline-flex items-center gap-1">
          <Wrench className="size-3.5" aria-hidden /> {t("card.from")} <span className="font-mono font-semibold tabular text-ink">{cents(s.labourCents, s.currency)}</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3.5" aria-hidden /> {turnaroundText(t, s.turnaroundHours)}
        </span>
      </p>
      <div className="mt-auto flex gap-2 pt-4">
        {s.acceptingBookings ? (
          <Button asChild size="md" variant="ball" className="flex-1">
            <Link href={book}>
              <CalendarCheck /> {t("card.book")}
            </Link>
          </Button>
        ) : (
          <Button asChild size="md" variant="secondary" className="flex-1">
            <Link href={profile}>{t("card.viewShop")}</Link>
          </Button>
        )}
        <Button asChild size="md" variant="outline" aria-label={t("card.directions", { name: s.name })}>
          <a href={directionsUrl(s.name, [s.address, s.city].filter(Boolean).join(", "))} target="_blank" rel="noopener noreferrer">
            <Navigation />
          </a>
        </Button>
      </div>
    </Card>
  );
}

function PlaceResultCard({
  n,
  result,
  saved,
  invited,
  onInvite,
  onSave,
  unit = "mi",
}: {
  n: number;
  unit?: DistanceUnit;
  result: NearbyPlaceResult;
  saved: boolean;
  invited: boolean;
  onInvite: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslation("stringers");
  const p = result.place;
  return (
    <Card className="flex h-full flex-col p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <Rank n={n} />
        <h3 className="min-w-0 flex-1 pt-1.5 text-lg font-medium leading-tight">{p.name}</h3>
        <Distance d={result.distanceMiles} unit={unit} />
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
        {p.openNow === true && <Badge tone="grass">{t("card.openNow")}</Badge>}
        {p.openNow === false && <Badge>{t("card.closedNow")}</Badge>}
        {saved && (
          <Badge>
            <BookmarkCheck className="size-3" /> {t("card.saved")}
          </Badge>
        )}
        <span className="text-xs text-muted">{t("card.notYet")}</span>
      </div>
      <div className="mt-auto flex gap-2 pt-4">
        {invited ? (
          <Button size="md" variant="secondary" className="flex-1 text-grass" onClick={onInvite} aria-label={t("card.invitedAgain", { name: p.name })}>
            <Check /> {t("card.invited")}
          </Button>
        ) : (
          <Button size="md" variant="secondary" className="flex-1" onClick={onInvite}>
            <Send /> {t("card.invite")}
          </Button>
        )}
        <Button asChild size="md" variant="outline" aria-label={t("card.directions", { name: p.name })}>
          <a href={directionsUrl(p.name, p.address, p.placeId)} target="_blank" rel="noopener noreferrer">
            <Navigation />
          </a>
        </Button>
        {!saved && (
          <Button size="md" variant="outline" onClick={onSave} aria-label={t("card.save", { name: p.name })}>
            <Bookmark />
          </Button>
        )}
      </div>
    </Card>
  );
}

/**
 * Where 10IS has no shops yet, the player still gets a next step: send their own stringer
 * a sign-up link that opens in their country. The rest of 10IS (bag, setups, reminders)
 * doesn't need a shop at all.
 */
function InviteYourStringer({ country }: { country: string }) {
  const { t } = useTranslation("stringers");
  const link = `${window.location.origin}/shop/new?country=${country}`;
  async function share() {
    const text = t("invite.shareText");
    try {
      if (navigator.share) return await navigator.share({ text, url: link });
    } catch {
      return; // they closed the share sheet
    }
    try {
      await navigator.clipboard.writeText(`${text} ${link}`);
      toast.success(t("invite.copied"), { description: t("invite.copiedBody") });
    } catch {
      window.prompt(t("invite.copiedBody"), link);
    }
  }
  return (
    <Card className="p-5 sm:p-6">
      <span className="grid size-10 place-items-center rounded-full bg-ball text-ball-ink">
        <Send className="size-4" />
      </span>
      <h3 className="display mt-3 text-2xl leading-tight">{t("invite.title")}</h3>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">{t("invite.body")}</p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Button variant="ink" onClick={share}>
          <Send /> {t("invite.share")}
        </Button>
        <Button asChild variant="ghost">
          <Link href={`/shop/new?country=${country}`}>
            <Wrench /> {t("invite.own")}
          </Link>
        </Button>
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
  const { t } = useTranslation("market");

  if (list.isLoading) return <ListSkeleton />;
  if (list.error) {
    return <EmptyState title={t("mine.loadError")} body={(list.error as Error).message} action={<Button variant="secondary" onClick={() => list.refetch()}>{t("common.tryAgain")}</Button>} />;
  }

  const stringers = list.data ?? [];

  return (
    <div className="space-y-5">
      {stringers.length === 0 ? (
        <EmptyState
          icon={<Wrench />}
          title={t("mine.emptyTitle")}
          body={t("mine.emptyBody")}
          action={
            <Button onClick={() => setAdding(true)}>
              <Plus /> {t("mine.add")}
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
            <Plus /> {t("mine.addManually")}
          </Button>
        </>
      )}

      <StringerForm open={adding || !!editing} onOpenChange={(v) => { if (!v) { setAdding(false); setEditing(null); } }} stringer={editing} />

      <ConfirmSheet
        open={!!removing}
        onOpenChange={(v) => !v && setRemoving(null)}
        title={t("mine.removeTitle")}
        body={
          <>
            <Trans t={t} i18nKey="mine.removeBody" values={{ name: removing?.stringerName ?? "" }} components={{ b: <strong className="text-ink" /> }} />
            {removing && removing.jobCount > 0 && ` ${t("mine.removeHistory")}`}
          </>
        }
        confirmLabel={t("mine.remove")}
        loading={del.isPending}
        onConfirm={() =>
          removing &&
          del.mutate(removing.id, {
            onSuccess: () => {
              toast.success(t("mine.removed"));
              setRemoving(null);
            },
          })
        }
      />
    </div>
  );
}

function MyStringerCard({ stringer: s, onEdit, onDelete }: { stringer: MyStringer; onEdit: () => void; onDelete: () => void }) {
  const { t } = useTranslation("market");
  const first = s.stringerName.split(/\s+/)[0];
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
          <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label={t("mine.edit", { name: s.stringerName })}>
            <Pencil />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={onDelete} aria-label={t("mine.removeName", { name: s.stringerName })} className="hover:text-brand">
            <Trash2 />
          </Button>
        </div>
      </div>

      <p className="mt-3 text-xs text-muted">
        {s.jobCount > 0 ? (
          <>
            <Trans t={t} i18nKey="mine.jobs" count={s.jobCount} values={{ count: s.jobCount }} components={{ b: <span className="font-semibold text-ink tabular" /> }} />
            {s.lastJobAt && <> · {t("mine.last", { date: formatDate(s.lastJobAt) })}</>}
          </>
        ) : (
          t("mine.noJobs")
        )}
      </p>

      {s.notes && <p className="mt-3 whitespace-pre-line rounded-xl bg-surface-2/70 px-3.5 py-2.5 text-sm leading-relaxed">{s.notes}</p>}

      {s.shopSlug ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-grass-soft px-4 py-3">
          <p className="text-sm font-medium text-grass">{t("mine.takesBookings")}</p>
          <Button asChild size="sm">
            <Link href={`/shops/${s.shopSlug}?book=1`}>
              <CalendarCheck /> {t("mine.book")}
            </Link>
          </Button>
        </div>
      ) : (
        <div className="mt-4 rounded-2xl border border-dashed border-line px-4 py-3">
          {s.invited ? (
            <p className="flex items-start gap-2 text-sm text-muted">
              <Check className="mt-0.5 size-4 shrink-0 text-grass" aria-hidden />
              <span>
                <Trans t={t} i18nKey="mine.invited" values={{ name: first }} components={{ b: <span className="font-semibold text-grass" /> }} />
              </span>
            </p>
          ) : (
            <p className="text-sm text-muted">{t("mine.inviteNudge", { name: first })}</p>
          )}
          <InviteStringerButton savedStringerId={s.id} name={s.stringerName} size="sm" variant="secondary" className="mt-3">
            {s.invited ? (
              <>
                <Send /> {t("mine.shareAgain")}
              </>
            ) : undefined}
          </InviteStringerButton>
        </div>
      )}

      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        {s.phone && (
          <Button asChild size="sm" variant="ink">
            <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`}>
              <Phone /> {t("mine.call")}
            </a>
          </Button>
        )}
        {s.email && (
          <Button asChild size="sm" variant="outline">
            <a href={`mailto:${s.email}`}>
              <Mail /> {t("common.email")}
            </a>
          </Button>
        )}
        {s.website && (
          <Button asChild size="sm" variant="outline">
            <a href={normaliseWebsite(s.website) ?? undefined} target="_blank" rel="noopener noreferrer">
              <Globe /> {t("common.website")}
            </a>
          </Button>
        )}
        {(s.stringerAddress || s.stringerPlaceId) && (
          <Button asChild size="sm" variant="outline">
            <a href={directionsUrl(s.stringerName, s.stringerAddress, s.stringerPlaceId)} target="_blank" rel="noopener noreferrer">
              <Navigation /> {t("common.directions")}
            </a>
          </Button>
        )}
      </div>
    </Card>
  );
}

function SignedOutMine() {
  const { t } = useTranslation("market");
  return (
    <EmptyState
      icon={<Bookmark />}
      title={t("mine.signedOutTitle")}
      body={t("mine.signedOutBody")}
      action={
        <div className="flex gap-2">
          <Button asChild variant="ghost">
            <Link href="/login">{t("mine.logIn")}</Link>
          </Button>
          <Button asChild>
            <Link href="/signup">{t("mine.join")}</Link>
          </Button>
        </div>
      }
    />
  );
}

function ListSkeleton() {
  const { t } = useTranslation("market");
  return (
    <div className="grid gap-3 md:grid-cols-2" aria-busy="true" aria-label={t("common.loading")}>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-40 rounded-2xl" />
      ))}
    </div>
  );
}
