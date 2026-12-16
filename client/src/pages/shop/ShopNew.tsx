import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, Redirect, useLocation, useSearch } from "wouter";
import { toast } from "sonner";
import { ArrowRight, CalendarCheck, Check, ChevronDown, ClipboardList, History, MapPin, Store, UserRoundCheck } from "lucide-react";
import { FREE_SHOP_MONTHLY_BOOKINGS } from "@shared/tiers";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Shake } from "@/components/motion";
import { Checkbox, Field, Input, UnitInput } from "@/components/ui/field";
import { Card, Chip, Skeleton } from "@/components/ui/surface";
import { api, ApiError } from "@/lib/api";
import type { Me } from "@/lib/types";
import { useMe, useRefreshMe } from "@/hooks/use-me";
import { PasswordInput } from "@/pages/Login";
import { signupSourceForRequest } from "@/lib/signup-source";
import { Trans, useTranslation } from "react-i18next";
import { SHOP_CURRENCIES, currencyFor, isCountry, isUS, normalisePostal, postalFor } from "@shared/countries";
import { CountrySelect } from "@/components/intl/CountrySelect";
import { Select } from "@/components/ui/field";
import { useCountry } from "@/hooks/use-country";
import { useMarketingConsent } from "@/hooks/use-marketing-consent";
import { currentLocale } from "@/i18n";
import { formatMoney } from "@/lib/intl";

const TURNAROUNDS = [24, 48, 72, 168] as const;

/**
 * One tap for the usual labour price, a box for anything else. Most US shops charge
 * $15–30; these are the usual ranges elsewhere, in each currency's own units.
 */
const PRICES: Record<string, string[]> = {
  USD: ["15", "20", "25", "30"],
  GBP: ["12", "15", "18", "20"],
  EUR: ["12", "15", "18", "20"],
  CAD: ["20", "25", "30", "35"],
  AUD: ["20", "25", "30", "35"],
  NZD: ["20", "25", "30", "35"],
  CHF: ["20", "25", "30", "35"],
  MXN: ["150", "200", "250", "300"],
};

const PERKS = [
  { icon: CalendarCheck, key: "page" },
  { icon: ClipboardList, key: "queue" },
  { icon: History, key: "history" },
] as const;

interface InviteInfo {
  /** The player who sent it is the one looking. */
  mine?: boolean;
  inviterFirstName: string | null;
  stringerName: string;
  address: string | null;
  city: string | null;
  zip: string | null;
  /** From the listing's address; null when it doesn't say. */
  country?: string | null;
  phone: string | null;
  accepted: boolean;
}

export default function ShopNew() {
  const { me, signedIn, loading } = useMe();
  const refreshMe = useRefreshMe();
  const [, navigate] = useLocation();
  const params = new URLSearchParams(useSearch());
  const inviteCode = params.get("invite")?.slice(0, 40) || null;
  // A player's "invite your stringer" link from a country with no shops yet carries that country.
  const linkCountry = isCountry(params.get("country")) ? params.get("country")!.toUpperCase() : null;
  const invite = useQuery<InviteInfo>({ queryKey: [`/api/invites/${inviteCode}`], enabled: !!inviteCode, staleTime: Infinity, retry: false });
  const validInvite = invite.data && !invite.data.accepted ? invite.data : null;
  const back = inviteCode ? `/shop/new?invite=${encodeURIComponent(inviteCode)}` : "/shop/new";
  const [name, setName] = React.useState("");
  const [city, setCity] = React.useState("");
  const [zip, setZip] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const { t } = useTranslation("shop");
  const { country: guessed } = useCountry();
  // The browser's country to start with. A stringer in Liverpool, England on an en-GB phone starts in the UK.
  const [country, setCountry] = React.useState(linkCountry ?? guessed);
  const [currency, setCurrency] = React.useState(() => currencyFor(linkCountry ?? guessed));
  const us = isUS(country);
  const postal = postalFor(country);
  const changeCountry = (c: string) => {
    setCountry(c);
    setCurrency(currencyFor(c));
    setZip("");
    setLabour((PRICES[currencyFor(c)] ?? PRICES.USD)[1]);
  };
  // The country picked on the account step (step 1) carries into the shop's details.
  const accountCountry = React.useRef(guessed);
  React.useEffect(() => {
    if (accountCountry.current === guessed) return;
    accountCountry.current = guessed;
    if (!validInvite?.country) changeCountry(guessed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guessed]);
  // Prefill from the player's invite (the shop's name and address from their search), once.
  const prefilled = React.useRef(false);
  React.useEffect(() => {
    if (!validInvite || prefilled.current) return;
    prefilled.current = true;
    if (validInvite.country) changeCountry(validInvite.country);
    setName((n) => n || validInvite.stringerName);
    setCity((c) => c || validInvite.city || "");
    setZip((z) => z || validInvite.zip || "");
    setAddress((a) => a || validInvite.address || "");
    setPhone((p) => p || validInvite.phone || "");
  }, [validInvite]);
  const [labour, setLabour] = React.useState(() => (PRICES[currencyFor(linkCountry ?? guessed)] ?? PRICES.USD)[1]);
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
        country,
        currency,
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
      toast.success(t("new.openToast", { name: name.trim() }), {
        description: validInvite?.inviterFirstName ? t("new.openInvited", { name: validInvite.inviterFirstName }) : t("new.openBody"),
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
            <p className="mb-5 max-w-lg rounded-3xl bg-surface px-5 py-4 text-[0.9375rem] leading-relaxed text-muted">
              <Trans t={t} i18nKey="new.mine" values={{ name: validInvite.stringerName || t("new.yourStringer") }} components={{ b: <span className="font-semibold text-ink" /> }} />
            </p>
          )}
          {validInvite && !validInvite.mine && (
            <div className="mb-5 flex max-w-lg items-start gap-3 rounded-3xl bg-surface px-5 py-4">
              <UserRoundCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
              <p className="text-[0.9375rem] leading-relaxed">
                <span className="font-semibold">{inviter ? t("new.invited", { name: inviter }) : t("new.invitedAnon")}</span> {t("new.invitedBody")}
                {validInvite.stringerName && ` ${t("new.prefilled")}`}
              </p>
            </div>
          )}
          {invite.data?.accepted && (
            <p className="mb-5 max-w-lg rounded-3xl bg-surface px-5 py-4 text-[0.9375rem] text-muted">{t("new.used")}</p>
          )}
          {invite.isError && (
            <p className="mb-5 max-w-lg rounded-3xl bg-surface px-5 py-4 text-[0.9375rem] text-muted">{t("new.invalid")}</p>
          )}
          <p className="eyebrow">{t("new.eyebrow")}</p>
          <h1 className="display mt-2 text-[2.125rem] leading-[1.1] sm:text-6xl sm:leading-[1.03]">
            <Trans t={t} i18nKey="new.title" components={{ em: <em /> }} />
          </h1>
          <p className="mt-3 max-w-lg text-[1.0625rem] leading-snug text-muted">{t("new.lead", { count: FREE_SHOP_MONTHLY_BOOKINGS })}</p>
          <ul className="mt-12 hidden max-w-lg divide-y divide-line lg:block">
            {PERKS.map(({ icon: Icon, key }) => (
              <li key={key} className="flex gap-4 py-5">
                <Icon className="mt-px size-6 shrink-0" strokeWidth={1.75} aria-hidden />
                <div>
                  <p className="text-[1.0625rem] font-semibold leading-snug">{t(`perks.${key}.title`)}</p>
                  <p className="mt-0.5 text-[0.9375rem] leading-relaxed text-muted">{t(`perks.${key}.body`)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <div className="animate-fade-up [animation-delay:80ms]">
          {loading ? (
            <Skeleton className="h-[34rem] rounded-3xl" />
          ) : !signedIn ? (
            <AccountStep back={back} startCountry={validInvite?.country ?? linkCountry ?? undefined} preview={validInvite ? { name: validInvite.stringerName, where: [validInvite.address, validInvite.city].filter(Boolean).join(", ") } : null} />
          ) : (
            <Shake when={error}>
              <Card className="p-5 sm:p-8">
                <form
                  className="space-y-6"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setError(null);
                    create.mutate();
                  }}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="display text-[1.375rem] leading-tight sm:text-3xl">{t("new.yourShop")}</h2>
                    <p className="text-sm text-muted">{t("new.step2")}</p>
                  </div>
                  <Field label={t("new.name")} error={fieldError("name")}>
                    <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("new.namePlaceholder")} required minLength={2} maxLength={80} autoCapitalize="words" enterKeyHint="next" />
                  </Field>
                  <Field label={t("new.country")} error={fieldError("country")}>
                    <CountrySelect value={country} onChange={changeCountry} />
                  </Field>
                  <div className={us ? "grid grid-cols-[minmax(0,7rem)_1fr] gap-3" : "grid grid-cols-[minmax(0,8.5rem)_1fr] gap-3"}>
                    <Field label={us ? t("new.zip") : t("new.postcode")} optional={!us} error={fieldError("zip")}>
                      {us ? (
                        <Input
                          value={zip}
                          onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
                          inputMode="numeric"
                          autoComplete="postal-code"
                          maxLength={5}
                          enterKeyHint="next"
                        />
                      ) : (
                        <Input
                          value={zip}
                          onChange={(e) => setZip(e.target.value.slice(0, 12))}
                          onBlur={() => {
                            const tidy = normalisePostal(country, zip);
                            if (tidy) setZip(tidy);
                          }}
                          placeholder={postal.example ?? undefined}
                          autoCapitalize="characters"
                          autoComplete="postal-code"
                          maxLength={12}
                          enterKeyHint="next"
                        />
                      )}
                    </Field>
                    <Field label={us ? t("new.city") : t("new.town")} optional={us && zip.length === 5} error={fieldError("city")}>
                      <Input value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" autoCapitalize="words" enterKeyHint="next" required={!us} />
                    </Field>
                  </div>
                  <p className="!mt-2 flex items-start gap-1.5 text-xs text-muted">
                    <MapPin className="mt-px size-3.5 shrink-0" aria-hidden /> {us ? t("new.findYouUS") : t("new.findYou")}
                  </p>
                  <Field label={t("new.phone")} optional>
                    <Input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" enterKeyHint="next" />
                  </Field>
                  <Field label={t("new.address")} optional hint={t("new.addressHint")}>
                    <Input value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" enterKeyHint="next" />
                  </Field>

                  <div className="space-y-2">
                    <div className="flex items-end justify-between gap-3">
                      <p className="text-sm font-medium">{t("new.labour")}</p>
                      {!us && (
                        <label className="w-28">
                          <span className="sr-only">{t("new.currency")}</span>
                          <Select value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-11 text-[0.9375rem]" aria-label={t("new.currency")}>
                            {SHOP_CURRENCIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </Select>
                        </label>
                      )}
                    </div>
                    {PRICES[currency] && (
                      <div className="grid grid-cols-4 gap-2">
                        {PRICES[currency].map((p) => (
                          <Chip key={p} selected={labour === p} onClick={() => setLabour(p)} className="min-h-12 px-0 tabular">
                            {formatMoney(Number(p) * 100, currency, currentLocale(), country)}
                          </Chip>
                        ))}
                      </div>
                    )}
                    <UnitInput
                      unit={currency}
                      aria-label={t("new.otherAmount")}
                      inputMode="decimal"
                      value={labour}
                      onChange={(e) => setLabour(e.target.value.replace(/[^\d.]/g, ""))}
                    />
                    <p className="text-xs text-muted">{t("new.beforeString")}</p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-sm font-medium">{t("new.turnaround")}</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {TURNAROUNDS.map((h) => (
                        <Chip key={h} selected={turnaround === h} onClick={() => setTurnaround(h)} className="min-h-12">
                          {t(`turnaround.${h}`)}
                        </Chip>
                      ))}
                    </div>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => setMore((m) => !m)}
                      aria-expanded={more}
                      className="flex min-h-11 w-full items-center justify-between text-[0.9375rem] font-medium"
                    >
                      {t("new.more")}
                      <ChevronDown className={more ? "size-4 rotate-180 transition-transform" : "size-4 transition-transform"} />
                    </button>
                    {more && (
                      <div className="mt-3 grid gap-4 sm:grid-cols-2">
                        <Field label={t("new.certs")} optional>
                          <Input value={certifications} onChange={(e) => setCertifications(e.target.value)} placeholder={t("new.certsPlaceholder")} />
                        </Field>
                        <Field label={t("new.machine")} optional>
                          <Input value={machine} onChange={(e) => setMachine(e.target.value)} placeholder={t("new.machinePlaceholder")} />
                        </Field>
                      </div>
                    )}
                  </div>

                  {error && !(error instanceof ApiError && error.field) && (
                    <p className="reveal text-[0.9375rem] text-danger" role="alert">
                      {error.message}
                    </p>
                  )}

                  {/* Stays under the thumb on a phone, above the tab bar. */}
                  <div className="sticky bottom-[calc(4.3rem+env(safe-area-inset-bottom))] z-[35] -mx-5 bg-surface px-5 pb-3 pt-3 backdrop-blur sm:-mx-8 sm:px-8 md:static md:mx-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
                    <Button type="submit" size="lg" className="w-full" loading={create.isPending} disabled={name.trim().length < 2 || (!us && !city.trim())}>
                      {t("new.submit")} <ArrowRight />
                    </Button>
                    <p className="mt-2 text-center text-xs text-muted">{t("new.free")}</p>
                  </div>
                </form>
              </Card>
            </Shake>
          )}
        </div>
      </div>
    </Page>
  );
}

/** Step 1, right here: no trip to another page and back. */
function AccountStep({ back, preview, startCountry }: { back: string; preview: { name: string; where: string } | null; startCountry?: string }) {
  const refreshMe = useRefreshMe();
  const [v, setV] = React.useState({ firstName: "", lastName: "", email: "", password: "" });
  const { t } = useTranslation("shop");
  const { t: ta } = useTranslation("auth");
  const { country: guessed } = useCountry();
  const [country, setCountry] = React.useState(startCountry ?? guessed);
  React.useEffect(() => {
    if (startCountry) setCountry(startCountry);
  }, [startCountry]);
  const [emailMarketing, setEmailMarketing] = useMarketingConsent(country);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const longEnough = v.password.length >= 8;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!v.firstName.trim() || !v.lastName.trim()) return setError(ta("signup.needName"));
    if (!longEnough) return setError(ta("signup.tooShort"));
    setBusy(true);
    try {
      const me = await api<Me>("POST", "/api/auth/signup", { ...v, emailMarketing, intent: "stringer", country, locale: currentLocale(), signupSource: signupSourceForRequest() });
      try {
        localStorage.setItem("10is-country", country);
      } catch {
        /* private mode */
      }
      await refreshMe(me);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : ta("signup.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5 sm:p-8">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="display text-[1.375rem] leading-tight sm:text-3xl">{t("new.accountTitle")}</h2>
        <p className="text-sm text-muted">{t("new.step1")}</p>
      </div>
      <p className="mt-1.5 text-[0.9375rem] leading-snug text-muted">{t("new.accountBody")}</p>
      {preview && (
        <div className="mt-4 flex items-center gap-3 border-y border-line py-3">
          <Store className="size-5 shrink-0 text-muted" aria-hidden />
          <p className="min-w-0 text-[0.9375rem]">
            <span className="font-semibold">{preview.name}</span>
            {preview.where && <span className="block truncate text-muted">{preview.where}</span>}
          </p>
          <Check className="ml-auto size-4 shrink-0 text-grass" aria-label={t("new.filledIn")} />
        </div>
      )}
      <Shake when={error}>
        <form onSubmit={submit} className="mt-5 space-y-5" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <Field label={ta("field.firstName")}>
              <Input autoComplete="given-name" value={v.firstName} onChange={set("firstName")} required enterKeyHint="next" />
            </Field>
            <Field label={ta("field.lastName")}>
              <Input autoComplete="family-name" value={v.lastName} onChange={set("lastName")} required enterKeyHint="next" />
            </Field>
          </div>
          <Field label={ta("field.email")}>
            <Input type="email" inputMode="email" autoComplete="email" value={v.email} onChange={set("email")} placeholder={ta("field.emailPlaceholder")} required enterKeyHint="next" />
          </Field>
          <Field label={ta("field.password")} hint={<span className={longEnough ? "text-grass" : undefined}>{ta("field.minLength")}</span>}>
            <PasswordInput autoComplete="new-password" value={v.password} onChange={set("password")} required minLength={8} enterKeyHint="go" />
          </Field>
          <Field label={ta("field.country")} hint={ta("signup.countryHint")}>
            <CountrySelect value={country} onChange={setCountry} />
          </Field>
          <Checkbox checked={emailMarketing} onCheckedChange={setEmailMarketing} className="text-muted">
            {ta("signup.marketingShop")}
          </Checkbox>
          {error && (
            <p className="reveal text-[0.9375rem] text-danger" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            {t("new.nextShop")} <ArrowRight />
          </Button>
          <p className="text-center text-xs text-muted">
            <Trans t={ta} i18nKey="signup.agree" components={{ terms: <Link href="/terms" className="underline" />, privacy: <Link href="/privacy" className="underline" /> }} />
          </p>
        </form>
      </Shake>
      <Button asChild variant="ghost" size="lg" className="mt-2 w-full">
        <Link href={`/login?next=${encodeURIComponent(back)}`}>{t("new.haveAccount")}</Link>
      </Button>
    </Card>
  );
}

/** Already on 10IS: one tap links the inviting customer to this shop. */
function LinkExistingShop({ code, invite, shopName }: { code: string; invite: InviteInfo; shopName: string }) {
  const [, navigate] = useLocation();
  const { t } = useTranslation("shop");
  const who = invite.inviterFirstName ?? t("link.thisPlayer");
  const link = useMutation({
    mutationFn: () => api("POST", `/api/shop/invites/${encodeURIComponent(code)}/accept`),
    onSuccess: () => {
      toast.success(t("link.toast", { name: who }), { description: t("link.toastBody") });
      navigate("/shop");
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("link.failed")),
  });
  return (
    <Page narrow>
      <Card className="mt-6 p-6 sm:p-8">
        <UserRoundCheck className="size-7" strokeWidth={1.75} aria-hidden />
        <h1 className="display mt-4 text-[2.125rem] leading-[1.1]">{invite.inviterFirstName ? t("link.title", { name: invite.inviterFirstName }) : t("link.titleAnon")}</h1>
        <p className="mt-3 text-[1.0625rem] leading-snug text-muted">
          <Trans t={t} i18nKey="link.body" values={{ shop: shopName }} components={{ b: <span className="font-semibold text-ink" /> }} />
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <Button size="lg" loading={link.isPending} onClick={() => link.mutate()}>
            {t("link.button", { shop: shopName })}
          </Button>
          <Button asChild variant="ghost" size="lg">
            <Link href="/shop">{t("link.notNow")}</Link>
          </Button>
        </div>
      </Card>
    </Page>
  );
}
