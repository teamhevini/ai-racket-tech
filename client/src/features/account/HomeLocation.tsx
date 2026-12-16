import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Card, Skeleton } from "@/components/ui/surface";
import { api } from "@/lib/api";
import { useTranslation } from "react-i18next";
import { LOCALES, LOCALE_NAMES, isLocale } from "@shared/locales";
import { countryName, isUS, postalFor } from "@shared/countries";
import { CountrySelect } from "@/components/intl/CountrySelect";
import { Select } from "@/components/ui/field";
import { useCountry } from "@/hooks/use-country";
import { setLocale } from "@/i18n";

interface HomeLocationData {
  homeCity: string | null;
  homeState: string | null;
  homeZip: string | null;
  locationSource: string | null;
}

const key = ["/api/account/location"];
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

/**
 * Country and language. Country sets prices, distances, postcodes and which country
 * a typed town is looked up in; changing it clears the home area (it belongs to one country).
 */
export function CountryAndLanguage() {
  const { t, i18n } = useTranslation();
  const { country, setCountry } = useCountry();
  const [busy, setBusy] = React.useState(false);
  return (
    <Card className="mt-3 p-5 sm:p-6">
      <h2 className="text-[1.1875rem] font-semibold leading-snug tracking-[-0.015em]">{t("place.title")}</h2>
      <p className="mt-1 text-[0.9375rem] leading-snug text-muted">{t("place.body")}</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label={t("lang.country")}>
          <CountrySelect
            value={country}
            disabled={busy}
            onChange={async (c) => {
              setBusy(true);
              try {
                await setCountry(c);
                toast.success(t("place.saved", { country: countryName(c, i18n.language) }));
              } catch (e) {
                toast.error(errMsg(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        </Field>
        <Field label={t("lang.label")}>
          <Select value={isLocale(i18n.language) ? i18n.language : "en"} onChange={(e) => isLocale(e.target.value) && setLocale(e.target.value, { signedIn: true })}>
            {LOCALES.map((l) => (
              <option key={l} value={l}>
                {LOCALE_NAMES[l]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Card>
  );
}

/** "Home courts": the player's city-level home area. Never coordinates. */
export function HomeLocation() {
  const { t } = useTranslation();
  const { country } = useCountry();
  const us = isUS(country);
  const qc = useQueryClient();
  const q = useQuery<HomeLocationData>({ queryKey: key, queryFn: () => api<HomeLocationData>("GET", "/api/account/location") });
  const [text, setText] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const done = (d: HomeLocationData, msg: string) => {
    qc.setQueryData(key, d);
    setText("");
    setError(null);
    toast.success(msg);
  };
  const save = useMutation({
    mutationFn: () => api<HomeLocationData>("PATCH", "/api/account/location", { text: text.trim(), country }),
    onSuccess: (d) => done(d, t("place.homeSaved")),
    onError: (e) => setError(errMsg(e)),
  });
  const clear = useMutation({
    mutationFn: () => api<HomeLocationData>("PATCH", "/api/account/location", { clear: true }),
    onSuccess: (d) => done(d, t("place.homeCleared")),
    onError: (e) => toast.error(errMsg(e)),
  });

  const d = q.data;
  const current = d?.homeCity ? `${d.homeCity}${d.homeState ? `, ${d.homeState}` : ""}${d.homeZip ? ` ${d.homeZip}` : ""}` : null;

  return (
    <Card className="mt-3 p-5 sm:p-6">
      <h2 className="text-[1.1875rem] font-semibold leading-snug tracking-[-0.015em]">{t("place.home")}</h2>
      <p className="mt-1 text-[0.9375rem] leading-snug text-muted">{t("place.homeBody")}</p>
      <div className="mt-5 space-y-4">
        {q.isLoading ? (
          <Skeleton className="h-6 w-48" />
        ) : (
          <p className="flex items-center gap-2 text-[1.0625rem]">
            <MapPin className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
            {current ? (
              <span>
                <span className="font-medium">{current}</span>
                {d?.locationSource === "search" && <span className="text-muted"> · {t("place.fromSearch")}</span>}
              </span>
            ) : (
              <span className="text-muted">{t("place.notSet")}</span>
            )}
          </p>
        )}
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return setError(t(us ? "place.emptyUS" : "place.empty"));
            save.mutate();
          }}
        >
          <Field
            label={current ? t("place.change") : t("place.set")}
            hint={us ? t("place.hintUS") : t("place.hint", { country: countryName(country), example: postalFor(country).example ?? "" })}
            error={error}
          >
            <Input
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (error) setError(null);
              }}
              autoComplete="postal-code"
              placeholder={us ? t("place.placeholderUS") : t("place.placeholder")}
              maxLength={120}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="ink" loading={save.isPending}>
              {t("place.save")}
            </Button>
            {current && (
              <Button type="button" variant="ghost" loading={clear.isPending} onClick={() => clear.mutate()}>
                {t("place.clear")}
              </Button>
            )}
          </div>
        </form>
      </div>
    </Card>
  );
}
