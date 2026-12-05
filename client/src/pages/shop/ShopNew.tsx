import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, Redirect, useLocation, useSearch } from "wouter";
import { toast } from "sonner";
import { ArrowRight, CalendarCheck, Check, ChevronDown, ClipboardList, History, MapPin, Store, UserRoundCheck } from "lucide-react";
import { FREE_SHOP_MONTHLY_BOOKINGS } from "@shared/tiers";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Field, Input, UnitInput } from "@/components/ui/field";
import { Card, Chip, Skeleton } from "@/components/ui/surface";
import { api, ApiError } from "@/lib/api";
import type { Me } from "@/lib/types";
import { useMe, useRefreshMe } from "@/hooks/use-me";
import { PasswordInput } from "@/pages/Login";
import { signupSourceForRequest } from "@/lib/signup-source";

const TURNAROUNDS = [
  { hours: 24, label: "Next day" },
  { hours: 48, label: "2 days" },
  { hours: 72, label: "3 days" },
  { hours: 168, label: "1 week" },
];

/** Most US shops charge $15–30 labour; one tap for the usual, a box for anything else. */
const PRICES = ["15", "20", "25", "30"];

const PERKS = [
  { icon: CalendarCheck, title: "A booking page players find", body: "Your shop shows up when 10IS players nearby look for a stringer, with your prices and turnaround." },
  { icon: ClipboardList, title: "A queue for one hand", body: "Huge tensions, one tap to move a job on. Players see status live, so the phone stops ringing." },
  { icon: History, title: "Every racket's story", body: "Your notes and past jobs on each customer's racket, ready the next time it's on your bench." },
];

interface InviteInfo {
  /** The player who sent it is the one looking. */
  mine?: boolean;
  inviterFirstName: string | null;
  stringerName: string;
  address: string | null;
  city: string | null;
  zip: string | null;
  phone: string | null;
  accepted: boolean;
}

export default function ShopNew() {
  const { me, signedIn, loading } = useMe();
  const refreshMe = useRefreshMe();
  const [, navigate] = useLocation();
  const inviteCode = new URLSearchParams(useSearch()).get("invite")?.slice(0, 40) || null;
  const invite = useQuery<InviteInfo>({ queryKey: [`/api/invites/${inviteCode}`], enabled: !!inviteCode, staleTime: Infinity, retry: false });
  const validInvite = invite.data && !invite.data.accepted ? invite.data : null;
  const back = inviteCode ? `/shop/new?invite=${encodeURIComponent(inviteCode)}` : "/shop/new";
  const [name, setName] = React.useState("");
  const [city, setCity] = React.useState("");
  const [zip, setZip] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [phone, setPhone] = React.useState("");
  // Prefill from the player's invite (the shop's name and address from their search), once.
  const prefilled = React.useRef(false);
  React.useEffect(() => {
    if (!validInvite || prefilled.current) return;
    prefilled.current = true;
    setName((n) => n || validInvite.stringerName);
    setCity((c) => c || validInvite.city || "");
    setZip((z) => z || validInvite.zip || "");
    setAddress((a) => a || validInvite.address || "");
    setPhone((p) => p || validInvite.phone || "");
  }, [validInvite]);
  const [labour, setLabour] = React.useState("20");
  const [turnaround, setTurnaround] = React.useState(48);
  const [more, setMore] = React.useState(false);
  const [certifications, setCertifications] = React.useState("");
  const [machine, setMachine] = React.useState("");
  const [error, setError] = React.useState<ApiError | Error | null>(null);

  const create = useMutation({
    mutationFn: () => {
      const l = parseFloat(labour);
      return api("POST", "/api/shop", {
        name: name.trim(),
        city: city.trim() || undefined,
        zip: zip.trim() || undefined,
        address: address.trim() || undefined,
        phone: phone.trim() || undefined,
        labourCents: Number.isFinite(l) ? Math.round(l * 100) : undefined,
        turnaroundHours: turnaround,
        certifications: certifications.trim() || undefined,
        machine: machine.trim() || undefined,
        acceptingBookings: true,
        inviteCode: validInvite ? inviteCode ?? undefined : undefined,
      });
    },
    onSuccess: async () => {
      await refreshMe();
      toast.success(`${name.trim()} is open`, {
        description: validInvite?.inviterFirstName
          ? `${validInvite.inviterFirstName} can now book you straight from their reminder.`
          : "Add your first walk-in or share your page to start taking bookings.",
      });
      navigate("/shop");
    },
    onError: (e) => {
      // Someone who already has a shop just goes to it.
      if (e instanceof ApiError && e.status === 409 && !e.field) {
        refreshMe();
        navigate("/shop");
        return;
      }
      setError(e as Error);
    },
  });

  if (me.shop && validInvite && !validInvite.mine) return <LinkExistingShop code={inviteCode!} invite={validInvite} shopName={me.shop.name} />;
  if (me.shop) return <Redirect to="/shop" />;

  const fieldError = (f: string) => (error instanceof ApiError && error.field === f ? error.message : null);
  const inviter = validInvite?.inviterFirstName ?? null;

  return (
    <Page>
      <div className="grid gap-6 sm:gap-10 lg:grid-cols-[1fr_minmax(0,30rem)] lg:gap-16">
        <section className="animate-fade-up lg:pt-6">
          {validInvite?.mine && (
            <p className="mb-5 max-w-lg rounded-2xl bg-surface-2 px-4 py-3 text-sm leading-relaxed text-muted">
              <span className="font-semibold text-ink">This is the invite you sent.</span> It's what {validInvite.stringerName || "your stringer"} will see.
              Send the link to them; opening a shop here yourself won't link it.
            </p>
          )}
          {validInvite && !validInvite.mine && (
            <div className="mb-5 flex max-w-lg items-start gap-3 rounded-2xl bg-grass-soft px-4 py-3.5 text-grass">
              <UserRoundCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
              <p className="text-sm leading-relaxed">
                <span className="font-semibold">{inviter ? `${inviter} invited you.` : "A player near you invited you."}</span> They track their rackets in
                10IS. Open your shop (it's free) and they can book you in two taps, with live status so they know when it's ready.
                {validInvite.stringerName && " We've filled in your details from their search: check them below."}
              </p>
            </div>
          )}
          {invite.data?.accepted && (
            <p className="mb-5 max-w-lg rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">This invite has already been used, but you can still open your own shop below.</p>
          )}
          {invite.isError && (
            <p className="mb-5 max-w-lg rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">That invite link isn't valid any more, but you can still open your shop below.</p>
          )}
          <p className="eyebrow">10IS for Business</p>
          <h1 className="display mt-2 text-[2.5rem] leading-[1.02] sm:mt-3 sm:text-6xl">
            Open your <em className="text-brand">stringing</em> shop.
          </h1>
          <p className="mt-3 max-w-lg text-[0.9375rem] leading-relaxed text-muted">
            Two minutes from your phone. Free for your first {FREE_SHOP_MONTHLY_BOOKINGS} app bookings every month, with unlimited walk-ins.
          </p>
          <ul className="mt-8 hidden space-y-5 lg:block">
            {PERKS.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-surface text-ink shadow-card ring-1 ring-line">
                  <Icon className="size-5" />
                </span>
                <div>
                  <p className="font-semibold">{title}</p>
                  <p className="mt-0.5 max-w-md text-sm leading-relaxed text-muted">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <div className="animate-fade-up [animation-delay:80ms]">
          {loading ? (
            <Skeleton className="h-[34rem] rounded-3xl" />
          ) : !signedIn ? (
            <AccountStep back={back} preview={validInvite ? { name: validInvite.stringerName, where: [validInvite.address, validInvite.city].filter(Boolean).join(", ") } : null} />
          ) : (
            <Card className="p-5 sm:p-8">
              <form
                className="space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  setError(null);
                  create.mutate();
                }}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="display text-3xl">Your shop</h2>
                  <p className="text-xs font-medium text-muted">Step 2 of 2</p>
                </div>
                <Field label="Shop name" error={fieldError("name")}>
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Baseline Stringing" required minLength={2} maxLength={80} autoCapitalize="words" enterKeyHint="next" />
                </Field>
                <div className="grid grid-cols-[minmax(0,7rem)_1fr] gap-3">
                  <Field label="ZIP code" error={fieldError("zip")}>
                    <Input
                      value={zip}
                      onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
                      inputMode="numeric"
                      autoComplete="postal-code"
                      maxLength={5}
                      enterKeyHint="next"
                    />
                  </Field>
                  <Field label="City" optional={zip.length === 5} error={fieldError("city")}>
                    <Input value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" autoCapitalize="words" enterKeyHint="next" />
                  </Field>
                </div>
                <p className="-mt-3 flex items-start gap-1.5 text-xs text-muted">
                  <MapPin className="mt-px size-3.5 shrink-0" aria-hidden /> Players nearby find you by distance from your ZIP, nearest first. Nobody can pay to rank higher.
                </p>
                <Field label="Phone" optional>
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" enterKeyHint="next" />
                </Field>
                <Field label="Street address" optional hint="Where players drop off. Shown on your page.">
                  <Input value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" enterKeyHint="next" />
                </Field>

                <div className="space-y-2">
                  <p className="text-sm font-medium">Labour price per racket</p>
                  <div className="grid grid-cols-4 gap-2">
                    {PRICES.map((p) => (
                      <Chip key={p} selected={labour === p} onClick={() => setLabour(p)} className="min-h-12 px-0 font-mono tabular">
                        ${p}
                      </Chip>
                    ))}
                  </div>
                  <UnitInput
                    unit="USD"
                    aria-label="Labour price, another amount"
                    inputMode="decimal"
                    value={labour}
                    onChange={(e) => setLabour(e.target.value.replace(/[^\d.]/g, ""))}
                  />
                  <p className="text-xs text-muted">Before string. You can add a rush fee later.</p>
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-medium">Usual turnaround</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {TURNAROUNDS.map((t) => (
                      <Chip key={t.hours} selected={turnaround === t.hours} onClick={() => setTurnaround(t.hours)} className="min-h-12">
                        {t.label}
                      </Chip>
                    ))}
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setMore((m) => !m)}
                    aria-expanded={more}
                    className="flex min-h-11 w-full items-center justify-between text-sm font-semibold text-muted hover:text-ink"
                  >
                    Certifications and machine (optional)
                    <ChevronDown className={more ? "size-4 rotate-180 transition-transform" : "size-4 transition-transform"} />
                  </button>
                  {more && (
                    <div className="mt-3 grid gap-4 sm:grid-cols-2">
                      <Field label="Certifications" optional>
                        <Input value={certifications} onChange={(e) => setCertifications(e.target.value)} placeholder="USRSA MRT" />
                      </Field>
                      <Field label="Machine" optional>
                        <Input value={machine} onChange={(e) => setMachine(e.target.value)} placeholder="Babolat Sensor" />
                      </Field>
                    </div>
                  )}
                </div>

                {error && !(error instanceof ApiError && error.field) && (
                  <p className="rounded-xl bg-brand-soft px-4 py-3 text-sm text-brand" role="alert">
                    {error.message}
                  </p>
                )}

                {/* Stays under the thumb on a phone, above the tab bar. */}
                <div className="sticky bottom-[calc(4.3rem+env(safe-area-inset-bottom))] z-10 -mx-5 bg-surface px-5 pb-3 pt-3 backdrop-blur sm:-mx-8 sm:px-8 md:static md:mx-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
                  <Button type="submit" size="lg" className="w-full" loading={create.isPending} disabled={name.trim().length < 2}>
                    Open my shop <ArrowRight />
                  </Button>
                  <p className="mt-2 text-center text-xs text-muted">Free plan. No card needed. Change any of this later.</p>
                </div>
              </form>
            </Card>
          )}
        </div>
      </div>
    </Page>
  );
}

/** Step 1, right here: no trip to another page and back. */
function AccountStep({ back, preview }: { back: string; preview: { name: string; where: string } | null }) {
  const refreshMe = useRefreshMe();
  const [v, setV] = React.useState({ firstName: "", lastName: "", email: "", password: "" });
  const [emailMarketing, setEmailMarketing] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const longEnough = v.password.length >= 8;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!v.firstName.trim() || !v.lastName.trim()) return setError("Add your first and last name.");
    if (!longEnough) return setError("Use at least 8 characters for your password.");
    setBusy(true);
    try {
      const me = await api<Me>("POST", "/api/auth/signup", { ...v, emailMarketing, intent: "stringer", signupSource: signupSourceForRequest() });
      await refreshMe(me);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create your account.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5 sm:p-8">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="display text-3xl">Your account</h2>
        <p className="text-xs font-medium text-muted">Step 1 of 2</p>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-muted">Your shop lives on a 10IS account, the same one you'd use as a player. Your shop's details come next.</p>
      {preview && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-surface-2/70 px-4 py-3">
          <Store className="size-5 shrink-0 text-muted" aria-hidden />
          <p className="min-w-0 text-sm">
            <span className="font-semibold">{preview.name}</span>
            {preview.where && <span className="block truncate text-muted">{preview.where}</span>}
          </p>
          <Check className="ml-auto size-4 shrink-0 text-grass" aria-label="Filled in" />
        </div>
      )}
      <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name">
            <Input autoComplete="given-name" value={v.firstName} onChange={set("firstName")} required enterKeyHint="next" />
          </Field>
          <Field label="Last name">
            <Input autoComplete="family-name" value={v.lastName} onChange={set("lastName")} required enterKeyHint="next" />
          </Field>
        </div>
        <Field label="Email">
          <Input type="email" inputMode="email" autoComplete="email" value={v.email} onChange={set("email")} placeholder="you@example.com" required enterKeyHint="next" />
        </Field>
        <Field label="Password" hint={<span className={longEnough ? "text-grass" : undefined}>At least 8 characters</span>}>
          <PasswordInput autoComplete="new-password" value={v.password} onChange={set("password")} required minLength={8} enterKeyHint="go" />
        </Field>
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" checked={emailMarketing} onChange={(e) => setEmailMarketing(e.target.checked)} className="mt-0.5 size-4 shrink-0 rounded accent-grass" />
          <span className="text-muted">Email me tips for getting bookings and a weekly summary of my shop. Unsubscribe in one tap.</span>
        </label>
        {error && (
          <p className="rounded-xl bg-brand-soft px-4 py-3 text-sm text-brand" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Next: your shop <ArrowRight />
        </Button>
        <p className="text-center text-xs text-muted">
          By joining you agree to our <Link href="/terms" className="underline">Terms</Link> and{" "}
          <Link href="/privacy" className="underline">Privacy Policy</Link>.
        </p>
      </form>
      <Button asChild variant="ghost" size="lg" className="mt-2 w-full">
        <Link href={`/login?next=${encodeURIComponent(back)}`}>I already have an account</Link>
      </Button>
    </Card>
  );
}

/** Already on 10IS: one tap links the inviting customer to this shop. */
function LinkExistingShop({ code, invite, shopName }: { code: string; invite: InviteInfo; shopName: string }) {
  const [, navigate] = useLocation();
  const who = invite.inviterFirstName ?? "This player";
  const link = useMutation({
    mutationFn: () => api("POST", `/api/shop/invites/${encodeURIComponent(code)}/accept`),
    onSuccess: () => {
      toast.success(`Linked with ${who}`, { description: "Their next restring can be booked with you in two taps." });
      navigate("/shop");
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Couldn't link. Try again."),
  });
  return (
    <Page narrow>
      <Card className="mt-6 p-6 sm:p-8">
        <span className="grid size-12 place-items-center rounded-full bg-grass-soft text-grass">
          <UserRoundCheck className="size-5" />
        </span>
        <h1 className="display mt-5 text-4xl leading-tight">{invite.inviterFirstName ? `${invite.inviterFirstName} invited you` : "A player invited you"}</h1>
        <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted">
          You're already on 10IS as <span className="font-semibold text-ink">{shopName}</span>. Link this invite to your shop and the player can book you
          directly.
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <Button size="lg" loading={link.isPending} onClick={() => link.mutate()}>
            Link to {shopName}
          </Button>
          <Button asChild variant="ghost" size="lg">
            <Link href="/shop">Not now</Link>
          </Button>
        </div>
      </Card>
    </Page>
  );
}
