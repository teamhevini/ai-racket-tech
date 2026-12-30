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
import { useQuery } from "@tanstack/react-query";
import { Avatar, TYPE_SHORT, place, shortDate, sourceLabel, type CustomerRow } from "./Customers";

interface Detail {
  profile: CustomerRow & { tier: string; tierLabel: string; reminderEnabled: boolean; unsubscribedAt: string | null; lastSeenAt: string | null; mrrCents: number };
  shop: { id: number; name: string; slug: string; plan: string; planLabel: string; city: string | null; state: string | null; zip: string | null; bookings: number; acceptingBookings: boolean; demo: boolean; createdAt: string } | null;
  brand: { id: number; name: string; kind: string; plan: string; planLabel: string; claimed: boolean; demo: boolean; createdAt: string } | null;
  usage: { recommendations: number; rackets: number; stringJobs: number; bookingsMade: number; bookingsReceived: number; searches: number; logins: number; emailsSent: number };
  planHistory: Array<{ at: string; subject: string; from: string; fromLabel: string; to: string; toLabel: string; mrrCents: number; interval: string | null; kind: string }>;
  timeline: Array<{ at: string; kind: string; title: string; detail?: string }>;
  timelineTruncated: boolean;
}

const KIND: Record<string, LucideIcon> = {
  signup: UserPlus,
  recommendation: Sparkles,
  racket: CircleDot,
  string_job: Wrench,
  booking: CalendarCheck,
  booking_received: Inbox,
  login: LogIn,
  stringer_search: Search,
  location_set: MapPin,
  password_reset: KeyRound,
  password_reset_requested: KeyRound,
  unsubscribe: MailX,
  email_unsubscribe: MailX,
  email_sent: Mail,
  email: Mail,
  plan_upgrade: ArrowUpRight,
  plan_cancel: ArrowDownRight,
  plan_change: Store,
};
const FALLBACK = CircleDot;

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
    <Link href={href(`${CC}/customers`)} className="-mt-3 inline-flex min-h-11 items-center gap-1.5 text-[0.9375rem] font-medium">
      <ArrowLeft className="size-4" aria-hidden /> Customers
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
          {p.homeZip && <span className="tabular"> {p.homeZip}</span>}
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
          <h1 className="display truncate text-[2.125rem] leading-[1.15]">{p.name}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.9375rem] text-muted">
            <span>{TYPE_SHORT[p.accountType] ?? p.accountType}</span>
            <span className={p.paid ? "font-semibold text-ink" : undefined}>{p.planLabel}</span>
            <span className="tabular">#{p.id}</span>
            {p.demo && <Pill>Demo</Pill>}
            {p.isAdmin && <Pill tone="board">Admin</Pill>}
            {p.unsubscribed && <Pill tone="brand">Unsubscribed</Pill>}
          </div>
        </div>
      </header>

      <Panel title="Account" bodyClassName="p-0 sm:p-0">
        <dl className="-mt-2 grid grid-cols-1 divide-y divide-line sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4">
          {facts.map((x) => (
            <div key={x.label} className="min-w-0 px-4 py-3 max-sm:flex max-sm:justify-between max-sm:gap-6 sm:px-5 sm:pb-4">
              <dt className="shrink-0 text-sm text-muted">{x.label}</dt>
              <dd className="min-w-0 text-[0.9375rem] leading-snug max-sm:text-right">{x.value}</dd>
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
            <ol className="space-y-7">
              {days.map((day) => (
                <li key={day.key}>
                  <p className="mb-3 text-sm text-muted">{day.label}</p>
                  <ol className="space-y-4">
                    {day.items.map((it, i) => {
                      const Icon = KIND[it.kind] ?? FALLBACK;
                      return (
                        <li key={`${it.at}-${i}`} className="relative pl-8">
                          <Icon className="absolute left-0 top-0.5 size-[1.125rem] text-muted" strokeWidth={1.75} aria-hidden />
                          <div className="flex items-baseline justify-between gap-3">
                            <p className="min-w-0 text-[0.9375rem] font-medium leading-snug">{it.title}</p>
                            <time dateTime={it.at} className="tabular shrink-0 text-xs text-muted">
                              {timeFmt.format(new Date(it.at))}
                            </time>
                          </div>
                          {it.detail && <p className="truncate text-sm text-muted">{it.detail}</p>}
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
            <ul className="space-y-4">
              {planHistory.map((e, i) => (
                <li key={`${e.at}-${i}`} className="flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {e.kind === "start" ? e.toLabel : `${e.fromLabel} → ${e.toLabel}`}
                      {e.kind === "cancel" && <Pill tone="brand" className="ml-1.5">Cancel</Pill>}
                      {e.kind === "upgrade" && <Pill tone="grass" className="ml-1.5">Upgrade</Pill>}
                    </p>
                    <p className="text-[0.8125rem] text-muted">
                      {shortDate(e.at)} · {e.subject}
                      {e.interval ? ` · ${e.interval}` : ""}
                    </p>
                  </div>
                  <span className="tabular shrink-0 text-sm">{e.mrrCents ? `${fmt(e.mrrCents, "cents")}/mo` : "—"}</span>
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
