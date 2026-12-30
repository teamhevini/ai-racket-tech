import { InstallApp } from "@/components/InstallApp";
import { CountryAndLanguage, HomeLocation } from "@/features/account/HomeLocation";
import { OpenYourShopCard } from "@/features/market/OpenYourShop";
import * as React from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowUpRight, Bell, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, CreditCard, Database, Download, LockKeyhole, LogOut, Mail, MapPin, Moon,
  ShieldCheck, Sparkles, Sun, Trash2, UserRound, type LucideIcon,
} from "lucide-react";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { WaitDots } from "@/components/DotRing";
import { useBag } from "@/hooks/use-bag";
import { ACTIVE_STATUSES, type PlayerBooking } from "@/features/market/types";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Switch } from "@/components/ui/field";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/surface";
import { ConfirmSheet } from "@/components/ui/sheet";
import { api } from "@/lib/api";
import type { HistoryRun, Me, Profile } from "@/lib/types";
import { useClearSession, useMe, useRefreshMe } from "@/hooks/use-me";
import { useTheme } from "@/hooks/use-theme";
import { formatDate, formatMonth } from "@/lib/format";
import { PLANS, FREE_RACKET_LIMIT } from "@shared/tiers";
import { PasswordInput } from "./Login";
import { HeviniCard } from "@/components/HeviniCard";
import { cn } from "@/lib/utils";
import { PopNumber } from "@/components/motion";

const TABS = ["profile", "plan", "notifications", "history", "password", "data"] as const;
type TabId = (typeof TABS)[number];

const profileKey = ["/api/account/profile"];
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

function Section({ title, description, children }: { title: string; description?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-[1.1875rem] font-semibold leading-snug tracking-[-0.015em]">{title}</h2>
      {description && <p className="mt-1 text-[0.9375rem] leading-snug text-muted">{description}</p>}
      <div className="mt-5">{children}</div>
    </Card>
  );
}

// ─── Profile ────────────────────────────────────────────────────────────────

function ProfileTab({ profile }: { profile: Profile }) {
  const refreshMe = useRefreshMe();
  const [v, setV] = React.useState({ firstName: profile.firstName ?? "", lastName: profile.lastName ?? "", email: profile.email ?? "" });
  const save = useMutation({
    mutationFn: () => api<Me>("PATCH", "/api/account/profile", v),
    onSuccess: async (me) => {
      toast.success("Profile saved");
      await refreshMe(me);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));

  return (
    <Section title="Your details" description={`Member since ${formatMonth(profile.createdAt)}.`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name">
            <Input autoComplete="given-name" value={v.firstName} onChange={set("firstName")} />
          </Field>
          <Field label="Last name">
            <Input autoComplete="family-name" value={v.lastName} onChange={set("lastName")} />
          </Field>
        </div>
        <Field label="Email">
          <Input type="email" inputMode="email" autoComplete="email" value={v.email} onChange={set("email")} />
        </Field>
        <Button type="submit" loading={save.isPending}>
          Save changes
        </Button>
      </form>
    </Section>
  );
}

// ─── Password ───────────────────────────────────────────────────────────────

function PasswordTab({ profile }: { profile: Profile }) {
  const qc = useQueryClient();
  const [cur, setCur] = React.useState("");
  const [next, setNext] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api("POST", "/api/account/change-password", { currentPassword: cur, newPassword: next }),
    onSuccess: () => {
      toast.success(profile.hasPassword ? "Password updated" : "Password set. You can now log in anywhere.");
      setCur("");
      setNext("");
      setConfirm("");
      qc.invalidateQueries({ queryKey: profileKey });
    },
    onError: (e) => setError(errMsg(e)),
  });

  return (
    <Section
      title={profile.hasPassword ? "Change password" : "Set a password"}
      description={profile.hasPassword ? undefined : "Your account was created at checkout and doesn't have a password yet. Set one so you can log in on any device."}
    >
      <form
        className="max-w-sm space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          if (next.length < 8) return setError("Use at least 8 characters.");
          if (next !== confirm) return setError("The new passwords don't match.");
          save.mutate();
        }}
      >
        {profile.hasPassword && (
          <Field label="Current password">
            <PasswordInput autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required />
          </Field>
        )}
        <Field label="New password" hint="At least 8 characters.">
          <PasswordInput autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
        </Field>
        <Field label="Confirm new password">
          <PasswordInput autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </Field>
        {error && <p className="reveal text-sm text-danger" role="alert">{error}</p>}
        <Button type="submit" loading={save.isPending}>
          {profile.hasPassword ? "Update password" : "Set password"}
        </Button>
      </form>
    </Section>
  );
}

// ─── Plan & billing ─────────────────────────────────────────────────────────

function PlanTab({ profile }: { profile: Profile }) {
  const [confirmCancel, setConfirmCancel] = React.useState(false);
  const [cancelAt, setCancelAt] = React.useState<string | null>(null);
  const cancel = useMutation({
    mutationFn: () => api<{ cancelAt: string | null }>("POST", "/api/account/cancel-subscription"),
    onSuccess: (r) => {
      setCancelAt(r.cancelAt);
      setConfirmCancel(false);
      toast.success("Subscription canceled", { description: "You keep Club until the end of this billing period." });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const portal = useMutation({
    mutationFn: () => api<{ url: string }>("POST", "/api/account/billing-portal"),
    onSuccess: (r) => (window.location.href = r.url),
    onError: (e) => toast.error(errMsg(e)),
  });

  const tier = profile.tier;
  const paid = tier !== "free";
  const plan = paid ? PLANS[tier as "pro" | "club"] : null;

  return (
    <div className="space-y-4">
      <Card className="p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <p className="text-[0.9375rem] text-muted">Current plan</p>
          {profile.isAdmin && <Badge>Admin</Badge>}
        </div>
        <p className="display mt-1 text-5xl leading-tight">{plan ? plan.name : "Free"}</p>
        <p className="text-[0.9375rem] text-muted">
          {plan ? `${plan.price} ${plan.cadence}` : `Up to ${FREE_RACKET_LIMIT} rackets, reminders included.`}
        </p>
        {plan && (
          <ul className="mt-5 space-y-1.5 border-t border-line pt-5 text-[0.9375rem]">
            {plan.features.map((f) => (
              <li key={f}>· {f}</li>
            ))}
          </ul>
        )}
        <div className="mt-6 flex flex-wrap gap-2">
          {tier !== "club" && (
            <Button asChild variant={paid ? "secondary" : "primary"}>
              <Link href="/pricing">
                {tier === "pro" ? "Add Club" : "Upgrade"}
              </Link>
            </Button>
          )}
          {profile.hasSubscription && (
            <Button variant="secondary" loading={portal.isPending} onClick={() => portal.mutate()}>
              Manage billing <ArrowUpRight />
            </Button>
          )}
        </div>
      </Card>

      <HeviniCard perk={profile.perk} />

      {tier === "club" && profile.hasSubscription && (
        <Section title="Cancel Club" description="You'll keep Club features until the end of the period you've paid for.">
          {cancelAt ? (
            <p className="text-sm">
              Club stays active until <strong>{formatDate(cancelAt)}</strong>.
            </p>
          ) : (
            <Button variant="danger" onClick={() => setConfirmCancel(true)}>
              Cancel subscription
            </Button>
          )}
        </Section>
      )}

      <ConfirmSheet
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Cancel Club?"
        body="Your subscription won't renew. Live AI chat and your Hevini member code end when the current period does; your rackets, history and reminders stay."
        confirmLabel="Cancel subscription"
        loading={cancel.isPending}
        onConfirm={() => cancel.mutate()}
      />
    </div>
  );
}

// ─── Reminders ──────────────────────────────────────────────────────────────

function NotificationsTab({ profile }: { profile: Profile }) {
  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: (reminderEnabled: boolean) => api("PATCH", "/api/account/notifications", { reminderEnabled }),
    onMutate: (v) => qc.setQueryData<Profile>(profileKey, (p) => (p ? { ...p, reminderEnabled: v } : p)),
    onSuccess: (_d, v) => {
      toast.success(v ? "Reminder emails on" : "Reminder emails off");
      qc.invalidateQueries({ queryKey: ["/api/bag"] });
    },
    onError: (e) => {
      toast.error(errMsg(e));
      qc.invalidateQueries({ queryKey: profileKey });
    },
  });
  type WithNews = Profile & { emailMarketing?: boolean };
  const news = useMutation({
    mutationFn: (emailMarketing: boolean) => api("PATCH", "/api/account/notifications", { emailMarketing }),
    onMutate: (v) => qc.setQueryData<WithNews>(profileKey, (p) => (p ? { ...p, emailMarketing: v } : p)),
    onSuccess: (_d, v) => toast.success(v ? "Tips and weekly emails on" : "Tips and weekly emails off"),
    onError: (e) => {
      toast.error(errMsg(e));
      qc.invalidateQueries({ queryKey: profileKey });
    },
  });

  return (
    <div className="space-y-4">
      <Section title="Restring reminders" description="Every racket in your bag has its own schedule, based on how much you play and what you strung it with.">
        <Switch
          checked={profile.reminderEnabled}
          onCheckedChange={(v) => toggle.mutate(v)}
          label="Email me when strings are due"
          description={`Sent to ${profile.email}. One email per set of strings.`}
        />
      </Section>
      <Section title="Tips and weekly string check" description="From hello@10is.app. Every email has a one-tap unsubscribe at the bottom.">
        <Switch
          checked={!!(profile as WithNews).emailMarketing}
          onCheckedChange={(v) => news.mutate(v)}
          label="Email me tips and a weekly string check"
          description="A few setup tips in your first two weeks, then a weekly email only when a racket is due. Plus the odd member offer."
        />
      </Section>
      <Card className="divide-y divide-line overflow-hidden">
        {[
          { icon: <Bell />, title: "In-app reminders", body: "Due rackets show on your home screen and in your bag." },
          { icon: <CalendarPlus />, title: "Add to your calendar", body: "Open a racket and tap “Add to calendar” for a reminder on the exact day." },
        ].map((r) => (
          <div key={r.title} className="flex gap-3.5 px-5 py-4">
            <span className="mt-0.5 shrink-0 [&_svg]:size-[1.375rem] [&_svg]:stroke-[1.75]" aria-hidden>{r.icon}</span>
            <div>
              <p className="text-[1.0625rem] font-medium leading-snug">{r.title}</p>
              <p className="text-[0.9375rem] leading-snug text-muted">{r.body}</p>
            </div>
          </div>
        ))}
        <Link href="/bag" className="flex min-h-14 items-center justify-between px-5 py-3 text-[1.0625rem] font-medium hover:bg-surface-2/60">
          Adjust schedules in your bag <ChevronRight className="size-5 text-muted" aria-hidden />
        </Link>
      </Card>
    </div>
  );
}

// ─── Setup history ──────────────────────────────────────────────────────────

function HistoryTab() {
  const qc = useQueryClient();
  const runs = useQuery<HistoryRun[]>({ queryKey: ["/api/account/recommendations"] });
  const del = useMutation({
    mutationFn: (id: number) => api("DELETE", `/api/account/recommendations/${id}`),
    onSuccess: () => {
      toast.success("Removed from history");
      qc.invalidateQueries({ queryKey: ["/api/account/recommendations"] });
      qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/bag") });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (runs.isLoading) return <Skeleton className="h-48" />;
  if (runs.isError) return <p className="text-sm text-danger">{errMsg(runs.error)}</p>;
  if (!runs.data?.length) {
    return (
      <EmptyState
        icon={<Sparkles />}
        title="No setups yet"
        body="Every string recommendation you run is saved here."
        action={<Button asChild><Link href="/setup">Get my setup</Link></Button>}
      />
    );
  }

  return (
    <ul className="space-y-3">
      {runs.data.map((r) => {
        const mains = r.output?.setup?.mains;
        return (
          <li key={r.id}>
            <Card className="flex items-center gap-1 py-4 pl-4 pr-1.5 sm:pl-5">
              <Link href={`/recommendation/${r.id}`} className="min-w-0 flex-1">
                <p className="truncate text-[1.0625rem] font-semibold leading-snug">{mains?.exampleStrings?.[0] ?? mains?.stringFamily ?? "Setup"}</p>
                <p className="mt-0.5 truncate text-[0.9375rem] leading-snug text-muted">
                  {mains?.tension && <span className="font-medium tabular text-ink">{mains.tension} lbs · </span>}
                  {r.racketLabel ?? "Racket not specified"} · {formatDate(r.createdAt)}
                </p>
              </Link>
              <span className="shrink-0 pl-3 text-[0.9375rem] capitalize text-muted">{r.confidence}</span>
              <Button variant="ghost" size="icon" className="text-muted hover:text-danger" aria-label="Remove from history" onClick={() => del.mutate(r.id)}>
                <Trash2 />
              </Button>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}

// ─── Data ───────────────────────────────────────────────────────────────────

function DataTab() {
  const [, navigate] = useLocation();
  const clearSession = useClearSession();
  const [open, setOpen] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const del = useMutation({
    mutationFn: () => api<{ exportData: unknown }>("DELETE", "/api/account/delete", { confirm: typed }),
    onSuccess: async ({ exportData }) => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "10is-data-export.json";
      // Attached and revoked later so Safari doesn't cancel the user's only copy.
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast.success("Your account has been deleted", { description: "A copy of your data was downloaded." });
      navigate("/", { replace: true });
      clearSession();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <div className="space-y-4">
      <Section title="Download your data" description="Rackets, full restring history, stringers and every setup, in one JSON file.">
        <Button asChild variant="secondary">
          <a href="/api/account/export" download="10is-export.json">
            <Download /> Download export
          </a>
        </Button>
      </Section>
      <Section title="Delete account" description="Permanently removes your account and everything in it. We'll download a copy for you first.">
        <Button variant="danger" onClick={() => setOpen(true)}>
          <Trash2 /> Delete my account
        </Button>
      </Section>
      <ConfirmSheet
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) setTyped("");
        }}
        title="Delete your account?"
        confirmLabel="Delete forever"
        loading={del.isPending}
        onConfirm={() => (typed === "DELETE" ? del.mutate() : toast.error('Type "DELETE" to confirm'))}
        body={
          <div className="space-y-4">
            <p>This can't be undone. Your rackets, restring history, stringers and subscription link will be erased.</p>
            <Field label='Type "DELETE" to confirm'>
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" />
            </Field>
          </div>
        }
      />
    </div>
  );
}

// ─── Overview ───────────────────────────────────────────────────────────────

const rows = "divide-y divide-line overflow-hidden rounded-3xl bg-surface";

function Row({ href, icon: Icon, label, value }: { href: string; icon: LucideIcon; label: string; value?: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex min-h-14 items-center gap-3.5 px-4 text-[1.0625rem] transition-colors hover:bg-surface-2/60 active:bg-surface-2 sm:px-5">
        <Icon className="size-[1.375rem] shrink-0" strokeWidth={1.75} aria-hidden />
        <span className="flex-1 py-2">{label}</span>
        {value != null && <span className="max-w-[45%] truncate text-muted">{value}</span>}
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}

function Overview({ p, me }: { p: Profile; me: Me }) {
  const { t } = useTranslation("account");
  const clearSession = useClearSession();
  const [, navigate] = useLocation();
  const { theme, toggle } = useTheme();
  const bag = useBag();
  const bookings = useQuery<PlayerBooking[]>({ queryKey: ["/api/bookings"] });
  const area = useQuery<{ homeCity: string | null; homeZip: string | null }>({ queryKey: ["/api/account/location"] });
  const rackets = bag.data?.rackets;
  const restrings = rackets?.reduce((n, r) => n + r.jobCount, 0);
  const active = (bookings.data ?? []).filter((b) => ACTIVE_STATUSES.includes(b.status)).length;
  const onOff = (v: boolean) => (v ? t("on") : t("off"));
  const emails = !!(p as Profile & { emailMarketing?: boolean }).emailMarketing;

  async function signOut() {
    await api("POST", "/api/auth/logout").catch(() => undefined);
    // Leave the page first so the signed-out redirect to /login never fires.
    navigate("/", { replace: true });
    clearSession();
    toast.success(t("signedOut"));
  }

  return (
    <>
      <h1 className="display text-[2.125rem] leading-[1.1] sm:text-5xl">{t("title")}</h1>
      <section className="mt-4 flex items-center gap-3.5 rounded-3xl bg-surface p-4">
        <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full bg-ink text-2xl font-semibold text-bg">
          {(p.firstName?.[0] ?? p.email?.[0] ?? "?").toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[1.1875rem] font-semibold leading-snug tracking-[-0.015em]">{[p.firstName, p.lastName].filter(Boolean).join(" ") || p.email}</h2>
          <p className="truncate text-[0.9375rem] text-muted">
            {p.tier === "free" ? t("free") : t("plan", { plan: PLANS[p.tier as "pro" | "club"].name })}
            {p.isAdmin && " · Admin"}
          </p>
        </div>
        <Button asChild variant="secondary" className="shrink-0 px-4">
          <Link href={p.tier === "free" ? "/pricing" : "/account?tab=plan"}>{p.tier === "free" ? t("seePro") : t("seePlan")}</Link>
        </Button>
      </section>

      <div className="mt-3 grid grid-cols-2 gap-3">
        {[
          { n: restrings, label: t("restrings", { count: restrings ?? 0 }), soft: "text-muted" },
          { n: rackets?.length, label: t("rackets", { count: rackets?.length ?? 0 }), soft: "text-muted" },
        ].map((x, i) => (
          <Link key={i} href="/bag" className="lift flex min-h-[7.25rem] flex-col justify-between rounded-3xl bg-surface p-4">
            <span className="display text-5xl leading-none">{x.n != null ? <PopNumber value={x.n} /> : <WaitDots />}</span>
            <span className={cn("text-[0.9375rem]", x.soft)}>{x.label}</span>
          </Link>
        ))}
      </div>

      <ul className={cn("mt-3", rows)}>
        <Row href="/account?tab=notifications" icon={Bell} label={t("reminders")} value={onOff(p.reminderEnabled)} />
        <Row href="/account?tab=notifications" icon={Mail} label={t("emails")} value={onOff(emails)} />
        <Row href="/account?tab=profile" icon={MapPin} label={t("area")} value={area.data ? (area.data.homeCity ?? area.data.homeZip ?? t("notSet")) : null} />
      </ul>
      <ul className={cn("mt-3", rows)}>
        <Row href="/bookings" icon={CalendarDays} label={t("bookings")} value={active || null} />
        <Row href="/account?tab=history" icon={Sparkles} label={t("history")} />
        <Row href="/account?tab=plan" icon={CreditCard} label={t("billing")} />
      </ul>
      <ul className={cn("mt-3", rows)}>
        <Row href="/account?tab=profile" icon={UserRound} label={t("details")} />
        <Row href="/account?tab=password" icon={LockKeyhole} label={t("password")} />
        <Row href="/account?tab=data" icon={Database} label={t("data")} />
        {me.isAdmin && <Row href="/admin" icon={ShieldCheck} label="Admin dashboard" />}
      </ul>

      <InstallApp className="mt-3" />
      {!me.shop && <OpenYourShopCard className="mt-3" body={t("shopBody")} />}

      <div className={cn("mt-3", rows)}>
        <button type="button" onClick={toggle} className="flex min-h-14 w-full items-center gap-3.5 px-4 text-left text-[1.0625rem] hover:bg-surface-2/60">
          {theme === "dark" ? <Sun className="size-[1.375rem]" strokeWidth={1.75} aria-hidden /> : <Moon className="size-[1.375rem]" strokeWidth={1.75} aria-hidden />}
          {theme === "dark" ? t("day") : t("night")}
        </button>
        <button type="button" onClick={signOut} className="flex min-h-14 w-full items-center gap-3.5 px-4 text-left text-[1.0625rem] text-danger hover:bg-surface-2/60">
          <LogOut className="size-[1.375rem]" strokeWidth={1.75} aria-hidden /> {t("signOut")}
        </button>
      </div>

      <nav aria-label={t("about")} className="mt-5 flex flex-wrap justify-center gap-x-5 text-sm text-muted md:hidden">
        {(["about", "pricing", "privacy", "terms", "contact"] as const).map((k) => (
          <Link key={k} href={`/${k}`} className="inline-flex min-h-11 items-center hover:text-ink">
            {t(`footer.${k}`, { ns: "common" })}
          </Link>
        ))}
      </nav>
    </>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────────

const SECTION_TITLE: Record<TabId, string> = { profile: "details", plan: "billing", notifications: "reminders", history: "history", password: "password", data: "data" };

/** /account is the overview; /account?tab=… opens one section (emails and Stripe link straight to those). */
export default function Account() {
  const { t } = useTranslation("account");
  const { me, signedIn, loading } = useMe();
  const [, navigate] = useLocation();
  const search = useSearch();
  const tab = TABS.find((x) => x === new URLSearchParams(search).get("tab")) ?? null;
  const profile = useQuery<Profile>({ queryKey: profileKey, enabled: signedIn });

  React.useEffect(() => {
    if (!loading && !signedIn) navigate("/login?next=/account", { replace: true });
  }, [loading, signedIn, navigate]);
  React.useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  const p = profile.data;
  return (
    <Page narrow className="pt-2 sm:pt-6">
      {loading || !signedIn || profile.isLoading ? (
        <>
          <Skeleton className="mb-4 h-10 w-40" />
          <Skeleton className="h-[5.5rem] rounded-3xl" />
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Skeleton className="h-[7.25rem] rounded-3xl" />
            <Skeleton className="h-[7.25rem] rounded-3xl" />
          </div>
        </>
      ) : !p ? (
        <p className="text-danger">{errMsg(profile.error)}</p>
      ) : !tab ? (
        <Overview p={p} me={me} />
      ) : (
        <motion.div key={tab} initial={{ opacity: 0, x: 48 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.36, ease: [0.32, 0.72, 0, 1] }}>
          <Link href="/account" className="-ml-1.5 inline-flex min-h-11 items-center gap-0.5 pr-3 text-[1.0625rem] text-muted hover:text-ink">
            <ChevronLeft className="size-5" aria-hidden /> {t("title")}
          </Link>
          <h1 className="display mb-5 text-[2.125rem] leading-[1.1] sm:text-5xl">{t(SECTION_TITLE[tab])}</h1>
          {tab === "profile" && (
            <>
              <ProfileTab profile={p} />
              <CountryAndLanguage />
              <HomeLocation />
            </>
          )}
          {tab === "password" && <PasswordTab profile={p} />}
          {tab === "plan" && <PlanTab profile={p} />}
          {tab === "notifications" && <NotificationsTab profile={p} />}
          {tab === "history" && <HistoryTab />}
          {tab === "data" && <DataTab />}
        </motion.div>
      )}
    </Page>
  );
}
