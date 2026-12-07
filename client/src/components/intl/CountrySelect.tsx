import * as React from "react";
import { useTranslation } from "react-i18next";
import { FEATURED_COUNTRIES, countryName, countryOptions } from "@shared/countries";
import { Select } from "@/components/ui/field";

/**
 * Every country, named in the reader's language. The US and the countries 10IS is
 * translated for come first, so most people pick from a short list.
 */
export const CountrySelect = React.forwardRef<HTMLSelectElement, { value: string; onChange: (code: string) => void } & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange">>(
  ({ value, onChange, ...props }, ref) => {
    const { t, i18n } = useTranslation();
    const lng = i18n.language || "en";
    const all = React.useMemo(() => countryOptions(lng), [lng]);
    return (
      <Select ref={ref} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="country" {...props}>
        <optgroup label={t("lang.featured")}>
          {FEATURED_COUNTRIES.map((c) => (
            <option key={`f-${c}`} value={c}>
              {countryName(c, lng)}
            </option>
          ))}
        </optgroup>
        <optgroup label={t("lang.all")}>
          {all
            .filter((c) => !FEATURED_COUNTRIES.includes(c.code))
            .map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
        </optgroup>
      </Select>
    );
  },
);
CountrySelect.displayName = "CountrySelect";
