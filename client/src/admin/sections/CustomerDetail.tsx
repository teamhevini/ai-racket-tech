import * as React from "react";
import { Link, useParams } from "wouter";
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  CalendarCheck,
  CircleDot,
  Inbox,
  KeyRound,
  LogIn,
  Mail,
  MailX,
  MapPin,
  Search,
  Sparkles,
  Store,
  UserPlus,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { CC, ago, fmt, useCcHref, type Metric } from "../lib";
import { ErrorNote, LoadingGrid, Panel, Pill, ScoreCard, ScoreGrid } from "../ui";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Avatar, TYPE_SHORT, TYPE_TONE, place, shortDate, sourceLabel, type CustomerRow } from "./Customers";

interface Detail {
  profile: CustomerRow & { tier: string; tierLabel: string; reminderEnabled: boolean; unsubscribedAt: string | null; lastSeenAt: string | null; mrrCents: number };
  shop: { id: number; name: string; slug: string; plan: string; planLabel: string; city: string | null; state: string | null; zip: string | null; bookings: number; acceptingBookings: boolean; demo: boolean; createdAt: string } | null;
  brand: { id: number; name: string; kind: string; plan: string; planLabel: string; claimed: boolean; demo: boolean; createdAt: string } | null;
  usage: { recommendations: number; rackets: number; stringJobs: number; bookingsMade: number; bookingsReceived: number; searches: number; logins: number; emailsSent: number };
  planHistory: Array<{ at: string; subject: string; from: string; fromLabel: string; to: string; toLabel: string; mrrCents: number; interval: string | null; kind: string }>;
  timeline: Array<{ at: string; kind: string; title: string; detail?: string }>;
  timelineTruncated: boolean;
}

const KIND: Record<string, { icon: LucideIcon; tone: string }> = {
  signup: { icon: UserPlus, tone: "bg-grass-soft text-grass" },
  recommendation: { icon: Sparkles, tone: "bg-ball text-ball-ink" },
  racket: { icon: CircleDot, tone: "bg-hard-soft text-hard" },
  string_job: { icon: Wrench, tone: "bg-clay-soft text-clay" },
  booking: { icon: CalendarCheck, tone: "bg-hard-soft text-hard" },
  booking_received: { icon: Inbox, tone: "bg-hard-soft text-hard" },
  login: { icon: LogIn, tone: "bg-surface-2 text-muted" },
  stringer_search: { icon: Search, tone: "bg-surface-2 text-muted" },
  location_set: { icon: MapPin, tone: "bg-surface-2 text-muted" },
  password_reset: { icon: KeyRound, tone: "bg-surface-2 text-muted" },
  password_reset_requested: { icon: KeyRound, tone: "bg-surface-2 text-muted" },
  unsubscribe: { icon: MailX, tone: "bg-brand-soft text-brand" },
  email_unsubscribe: { icon: MailX, tone: "bg-brand-soft text-brand" },
  email_sent: { icon: Mail, tone: "bg-surface-2 text-muted" },
  email: { icon: Mail, tone: "bg-surface-2 text-muted" },
  plan_upgrade: { icon: ArrowUpRight, tone: "bg-grass-soft text-grass" },
  plan_cancel: { icon: ArrowDownRight, tone: "bg-brand-soft text-brand" },
  plan_change: { icon: Store, tone: "bg-surface-2 text-muted" },
};
const FALLBACK = { icon: CircleDot, tone: "bg-surface-2 text-muted" };

const dayFmt = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};
const SOURCE: Record<string, string> = { entered: "entered by them", search: "from a stringer search", shop: "from their shop" };

export default function CustomerDetail() {
  const { id } = useParams<{ id: string }>();
  const href = useCcHref();
  const q = useQuery<Detail>({ queryKey: [`/api/admin/cc/customers/${id}`], retry: false });

  const back = (
    <Link href={href(`${CC}/customers`)} className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink">
      <ArrowLeft className="size-3.5" aria-hidden /> Customers
    </Link>
  );
  if (q.error)
    return (
      <div className="space-y-3">
        {back}
        <ErrorNote error={q.error} />
      </div>
    );
  if (!q.data) return <LoadingGrid cards={4} />;
  const { profile: p, shop, brand, usage, planHistory, timeline } = q.data;

  const usageCards: Metric[] = [
    { key: "recs", label: "AI setups", value: usage.recommendations, prev: null, change: null, format: "int" },
    { key: "rackets", label: "Rackets saved", value: usage.rackets, prev: null, change: null, format: "int" },
    { key: "jobs", label: "String jobs", value: usage.stringJobs, prev: null, change: null, format: "int" },
    shop
      ? { key: "recv", label: "Bookings received", value: usage.bookingsReceived, prev: null, change: null, format: "int" }
      : { key: "made", label: "Bookings made", value: usage.bookingsMade, prev: null, change: null, format: "int" },
    { key: "search", label: "Stringer searches", value: usage.searches, prev: null, change: null, format: "int" },
    { key: "logins", label: "Sign-ins", value: usage.logins, prev: null, change: null, format: "int" },
    { key: "emails", label: "Emails sent", value: usage.emailsSent, prev: null, change: null, format: "int" },
    { key: "mrr", label: "MRR", value: p.mrrCents, prev: null, change: null, format: "cents" },
  ];

  const facts: Array<{ label: string; value: React.ReactNode }> = [
    { label: "Joined", value: <span title={new Date(p.createdAt).toLocaleString()}>{shortDate(p.createdAt)} · {ago(p.createdAt)}</span> },
    { label: "Last active", value: ago(p.lastActiveAt) },
    {
      label: "Home area",
      value: place(p) ? (
        <>
          {place(p)}
          {p.homeZip && <span className="score"> {p.homeZip}</span>}
          {p.locationSource && <span className="block text-xs text-muted">{SOURCE[p.locationSource] ?? p.locationSource}</span>}
        </>
      ) : (
        <span className="text-muted">Not set</span>
      ),
    },
    {
      label: "Email",
      value: (
        <>
          <span className="block truncate">{p.email}</span>
          <span className="block text-xs text-muted">
            {p.unsubscribed ? `Unsubscribed ${ago(p.unsubscribedAt)}` : [p.emailMarketing ? "Tips & weekly on" : "Tips & weekly off", p.reminderEnabled ? "reminders on" : "reminders off"].join(" · ")}
          </span>
        </>
      ),
    },
    {
      label: "Signup source",
      value: sourceLabel(p) ? (
        <>
          {p.signupSource ?? "?"}
          <span className="block text-xs text-muted">{[p.signupMedium && `medium ${p.signupMedium}`, p.signupCampaign && `campaign ${p.signupCampaign}`].filter(Boolean).join(" · ") || "first-touch UTM"}</span>
        </>
      ) : (
        <span className="text-muted">Direct / unknown</span>
      ),
    },
    { label: "Activated", value: p.activated ? "Yes · racket + reminders on" : <span className="text-muted">Not yet</span> },
    { label: "Password", value: p.hasPassword ? "Set" : <span className="text-muted">None (magic link / invite)</span> },
    { label: "Player tier", value: p.tierLabel },
    {
      label: "Business",
      value: shop ? (
        <>
          {shop.name}
          <span className="block text-xs text-muted">
            {[shop.planLabel, [shop.city, shop.state].filter(Boolean).join(", "), `${fmt(shop.bookings)} bookings`, shop.acceptingBookings ? "accepting" : "paused"].filter(Boolean).join(" · ")}
          </span>
        </>
      ) : brand ? (
        <>
          {brand.name}
          <span className="block text-xs text-muted">{[brand.planLabel, brand.claimed ? "verified" : "unverified"].join(" · ")}</span>
        </>
      ) : (
        <span className="text-muted">None</span>
      ),
    },
  ];

  // Group the timeline by local day.
  const days: Array<{ key: string; label: string; items: Detail["timeline"] }> = [];
  for (const it of timeline) {
    const k = dayKey(it.at);
    const last = days[days.length - 1];
    if (last && last.key === k) last.items.push(it);
    else days.push({ key: k, label: dayFmt.format(new Date(it.at)), items: [it] });
  }

  return (
    <div className="space-y-3">
      {back}

      <header className="flex items-center gap-3 sm:gap-4">
        <Avatar name={p.name} size="lg" />
        <div className="min-w-0">
          <h1 className="display truncate text-3xl leading-none sm:text-4xl">{p.name}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <Pill tone={TYPE_TONE[p.accountType]}>{TYPE_SHORT[p.accountType] ?? p.accountType}</Pill>
            <Pill tone={p.paid ? "grass" : "neutral"}>{p.planLabel}</Pill>
            {p.demo && <Pill>Demo</Pill>}
            {p.isAdmin && <Pill tone="board">Admin</Pill>}
            {p.unsubscribed && <Pill tone="brand">Unsubscribed</Pill>}
            <span className="score ml-1 text-[0.6875rem] text-faint">#{p.id}</span>
          </div>
        </div>
      </header>

      <Panel title="Account" bodyClassName="p-0">
        <dl className="grid grid-cols-1 divide-y divide-line/60 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4">
          {facts.map((x) => (
            <div key={x.label} className="min-w-0 px-4 py-2.5 sm:border-b sm:border-line/60">
              <dt className="text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-muted">{x.label}</dt>
              <dd className="mt-0.5 min-w-0 text-sm">{x.value}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <ScoreGrid>
        {usageCards.map((m) => (
          <ScoreCard key={m.key} m={m} />
        ))}
      </ScoreGrid>

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="Activity" subtitle={`${timeline.length}${q.data.timelineTruncated ? "+" : ""} events, newest first`} className="lg:col-span-2">
          {days.length ? (
            <ol className="space-y-4">
              {days.map((day) => (
                <li key={day.key}>
                  <p className="score mb-2 text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-faint">{day.label}</p>
                  <ol className="relative space-y-2.5 border-l border-line pl-4">
                    {day.items.map((it, i) => {
                      const k = KIND[it.kind] ?? FALLBACK;
                      const Icon = k.icon;
                      return (
                        <li key={`${it.at}-${i}`} className="relative">
                          <span className={cn("absolute -left-[1.6rem] top-0 grid size-5 place-items-center rounded-full ring-2 ring-surface", k.tone)} aria-hidden>
                            <Icon className="size-3" />
                          </span>
                          <div className="flex items-baseline justify-between gap-3">
                            <p className="min-w-0 text-sm font-medium">{it.title}</p>
                            <time dateTime={it.at} className="score shrink-0 text-[0.6875rem] text-faint">
                              {timeFmt.format(new Date(it.at))}
                            </time>
                          </div>
                          {it.detail && <p className="truncate text-xs text-muted">{it.detail}</p>}
                        </li>
                      );
                    })}
                  </ol>
                </li>
              ))}
            </ol>
          ) : (
            <p className="py-6 text-center text-sm text-muted">No activity yet.</p>
          )}
        </Panel>

        <Panel title="Plan history" subtitle={p.mrrCents ? `${fmt(p.mrrCents, "cents")}/mo now` : "Not paying now"}>
          {planHistory.length ? (
            <ul className="space-y-2">
              {planHistory.map((e, i) => (
                <li key={`${e.at}-${i}`} className="flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {e.kind === "start" ? e.toLabel : `${e.fromLabel} → ${e.toLabel}`}
                      {e.kind === "cancel" && <Pill tone="brand" className="ml-1.5">Cancel</Pill>}
                      {e.kind === "upgrade" && <Pill tone="grass" className="ml-1.5">Upgrade</Pill>}
                    </p>
                    <p className="text-xs text-muted">
                      {shortDate(e.at)} · {e.subject}
                      {e.interval ? ` · ${e.interval}` : ""}
                    </p>
                  </div>
                  <span className="score shrink-0 text-sm">{e.mrrCents ? `${fmt(e.mrrCents, "cents")}/mo` : "—"}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-muted">Always on a free plan.</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
