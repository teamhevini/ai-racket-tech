import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { toast } from "sonner";
import { Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Switch, Textarea, UnitInput } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/surface";
import { api, ApiError } from "@/lib/api";
import { useRefreshMe } from "@/hooks/use-me";
import type { ShopRecord } from "./types";
import { errMsg, invalidateShop } from "./util";
import { SHOP_CURRENCIES, countryOf, currencyFor, isUS, postalFor } from "@shared/countries";
import { CountrySelect } from "@/components/intl/CountrySelect";
import { Select } from "@/components/ui/field";
import { useTranslation } from "react-i18next";

const dollars = (c: number) => (c / 100).toFixed(2);
const toCents = (s: string) => {
  const n = parseFloat(s);
  return Number.isFinite(n) ? Math.round(n * 100) : undefined;
};

type Form = {
  name: string;
  slug: string;
  tagline: string;
  bio: string;
  address: string;
  city: string;
  zip: string;
  country: string;
  currency: string;
  phone: string;
  email: string;
  website: string;
  certifications: string;
  machine: string;
  openingHours: string;
  labour: string;
  rush: string;
  turnaround: string;
};

const fromShop = (s: ShopRecord): Form => ({
  name: s.name,
  slug: s.slug,
  tagline: s.tagline ?? "",
  bio: s.bio ?? "",
  address: s.address ?? "",
  city: s.city ?? "",
  // State (US) and the map position are worked out on the server from the postcode and town.
  zip: s.zip ?? "",
  country: countryOf(s.country),
  currency: s.currency ?? currencyFor(s.country),
  phone: s.phone ?? "",
  email: s.email ?? "",
  website: s.website ?? "",
  certifications: s.certifications ?? "",
  machine: s.machine ?? "",
  openingHours: s.openingHours ?? "",
  labour: dollars(s.labourCents),
  rush: dollars(s.rushCents),
  turnaround: String(s.turnaroundHours),
});

/** A group of settings: the title, then one card with a hairline between rows. The value sits right under its label. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="display mb-3 text-[1.375rem] leading-tight">{title}</h2>
      <div
        className={cn(
          "divide-y divide-line rounded-3xl bg-surface [&>div]:space-y-0 [&>div]:px-4 [&>div]:py-3 sm:[&>div]:px-5",
          "[&_label]:text-sm [&_label]:font-normal [&_label]:text-muted [&_p]:pb-1 [&_p]:text-sm",
          "[&_:is(input,select,textarea)]:-mx-3 [&_:is(input,select,textarea)]:w-[calc(100%+1.5rem)] [&_:is(input,select,textarea)]:bg-transparent [&_:is(input,select,textarea)]:px-3 [&_:is(input,select,textarea)]:text-[1.0625rem]",
          "[&_:is(input,select)]:h-11",
        )}
      >
        {children}
      </div>
    </section>
  );
}

export function Settings({ shop }: { shop: ShopRecord }) {
  const qc = useQueryClient();
  const refreshMe = useRefreshMe();
  const { t } = useTranslation("console");
  const [f, setF] = React.useState<Form>(() => fromShop(shop));
  const [error, setError] = React.useState<ApiError | Error | null>(null);
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const publicUrl = `${window.location.origin}/shops/${shop.slug}`;
  const us = isUS(f.country);
  const postal = postalFor(f.country);

  const save = useMutation({
    mutationFn: () =>
      api<ShopRecord>("PATCH", "/api/shop", {
        name: f.name,
        slug: f.slug.trim().toLowerCase() || undefined,
        tagline: f.tagline,
        bio: f.bio,
        address: f.address,
        city: f.city,
        zip: f.zip.trim(),
        country: f.country,
        currency: f.currency,
        phone: f.phone,
        email: f.email,
        website: f.website,
        certifications: f.certifications,
        machine: f.machine,
        openingHours: f.openingHours,
        labourCents: toCents(f.labour),
        rushCents: toCents(f.rush),
        turnaroundHours: parseInt(f.turnaround, 10) || undefined,
      }),
    onSuccess: (s) => {
      setError(null);
      setF(fromShop(s));
      toast.success(t("settings.saved"));
      refreshMe();
    },
    onError: (e) => setError(e as Error),
  });

  const accepting = useMutation({
    mutationFn: (v: boolean) => api<ShopRecord>("PATCH", "/api/shop", { acceptingBookings: v }),
    onSuccess: (s) => {
      toast.success(s.acceptingBookings ? t("settings.resumed") : t("settings.pausedToast"));
      invalidateShop(qc);
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const fieldError = (k: string) => (error instanceof ApiError && error.field === k ? error.message : null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.success(t("settings.linkCopied"));
    } catch {
      toast.error(t("settings.copyError"));
    }
  };
  const acceptingNow = accepting.isPending ? !!accepting.variables : shop.acceptingBookings;

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_20rem] lg:items-start">
      <form
        className="space-y-10"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Group title={t("settings.profile")}>
          <Field label={t("settings.name")} error={fieldError("name")}>
            <Input value={f.name} onChange={set("name")} required />
          </Field>
          <Field label={t("settings.tagline")} optional hint={t("settings.taglineHint")}>
            <Input value={f.tagline} onChange={set("tagline")} placeholder={t("settings.taglinePlaceholder")} maxLength={120} />
          </Field>
          <Field label={t("settings.about")} optional>
            <Textarea value={f.bio} onChange={set("bio")} rows={4} maxLength={1200} placeholder={t("settings.aboutPlaceholder")} />
          </Field>
          <Field label={t("settings.certs")} optional>
            <Input value={f.certifications} onChange={set("certifications")} placeholder={t("settings.certsPlaceholder")} />
          </Field>
          <Field label={t("settings.machine")} optional>
            <Input value={f.machine} onChange={set("machine")} placeholder="Babolat Sensor Expert" />
          </Field>
        </Group>

        <Group title={t("settings.whereWhen")}>
          <Field label={t("settings.address")} optional>
            <Input value={f.address} onChange={set("address")} autoComplete="street-address" />
          </Field>
          <Field label={t("settings.country")} error={fieldError("country")}>
            <CountrySelect
              value={f.country}
              onChange={(c) =>
                setF((p) => ({ ...p, country: c, zip: c === p.country ? p.zip : "", currency: p.currency === currencyFor(p.country) ? currencyFor(c) : p.currency }))
              }
            />
          </Field>
          <Field label={us ? t("settings.city") : t("settings.town")} optional={us} error={fieldError("city")}>
            <Input value={f.city} onChange={set("city")} autoComplete="address-level2" required={!us} />
          </Field>
          <Field
            label={us ? t("settings.zip") : t("settings.postcode")}
            optional
            error={fieldError("zip")}
            hint={us ? (shop.state ? t("settings.state", { state: shop.state }) : t("settings.zipHint")) : postal.example ? t("settings.example", { example: postal.example }) : t("settings.zipHint")}
          >
            {us ? (
              <Input value={f.zip} onChange={set("zip")} inputMode="numeric" autoComplete="postal-code" maxLength={5} pattern="\d{5}" />
            ) : (
              <Input value={f.zip} onChange={set("zip")} autoComplete="postal-code" maxLength={12} autoCapitalize="characters" />
            )}
          </Field>
          <Field label={t("settings.hours")} optional>
            <Input value={f.openingHours} onChange={set("openingHours")} placeholder={t("settings.hoursPlaceholder")} />
          </Field>
          <Field label={t("settings.phone")} optional>
            <Input value={f.phone} onChange={set("phone")} type="tel" />
          </Field>
          <Field label={t("settings.email")} optional>
            <Input value={f.email} onChange={set("email")} type="email" />
          </Field>
          <Field label={t("settings.website")} optional>
            <Input value={f.website} onChange={set("website")} type="url" placeholder="https://" />
          </Field>
        </Group>

        <Group title={t("settings.prices")}>
          <Field label={t("settings.labour")} hint={t("settings.labourHint")}>
            <UnitInput unit={f.currency} value={f.labour} onChange={set("labour")} />
          </Field>
          <Field label={t("settings.rush")} hint={t("settings.rushHint")}>
            <UnitInput unit={f.currency} value={f.rush} onChange={set("rush")} />
          </Field>
          <Field label={t("settings.turnaround")} hint={t("settings.turnaroundHint")}>
            <UnitInput unit={t("settings.hrs")} inputMode="numeric" value={f.turnaround} onChange={set("turnaround")} />
          </Field>
          <Field label={t("settings.currency")} hint={t("settings.currencyHint")}>
            <Select value={f.currency} onChange={(e) => setF((p) => ({ ...p, currency: e.target.value }))}>
              {[...new Set([f.currency, ...SHOP_CURRENCIES])].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
        </Group>

        <Group title={t("settings.pageAddress")}>
          <Field label={t("settings.publicLink")} error={fieldError("slug")} hint={t("settings.publicLinkHint")}>
            <div className="-mx-3 flex items-center overflow-hidden rounded-xl focus-within:ring-2 focus-within:ring-ink">
              <span className="shrink-0 pl-3 text-[1.0625rem] text-muted">/shops/</span>
              <input value={f.slug} onChange={set("slug")} aria-label={t("settings.publicLink")} className="!mx-0 !px-0 min-w-0 flex-1 bg-transparent pr-3 text-ink !ring-0" />
            </div>
          </Field>
        </Group>

        {error && !(error instanceof ApiError && error.field) && (
          <p className="text-[0.9375rem] text-danger" role="alert">
            {errMsg(error)}
          </p>
        )}
        <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[35] md:bottom-4">
          <Button type="submit" size="lg" className="w-full sm:w-auto" loading={save.isPending}>
            {t("settings.save")}
          </Button>
        </div>
      </form>

      <aside className="order-first space-y-3 lg:order-none lg:sticky lg:top-24">
        <Card className="p-5">
          <Switch
            checked={acceptingNow}
            onCheckedChange={(v) => accepting.mutate(v)}
            disabled={accepting.isPending}
            label={t("settings.accepting")}
            description={t("settings.acceptingHint")}
          />
        </Card>
        <Card className="p-5">
          <p className="text-sm font-medium">{t("settings.publicPage")}</p>
          <p className="mt-0.5 break-all text-[0.9375rem] text-muted">{publicUrl.replace(/^https?:\/\//, "")}</p>
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" onClick={copy}>
              <Copy /> {t("settings.copyLink")}
            </Button>
            <Button asChild variant="secondary">
              <Link href={`/shops/${shop.slug}`}>
                <ExternalLink /> {t("settings.view")}
              </Link>
            </Button>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-muted">{t("settings.shareHint")}</p>
        </Card>
      </aside>
    </div>
  );
}
