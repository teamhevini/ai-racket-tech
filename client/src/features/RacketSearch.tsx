import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClearInput } from "@/components/ui/field";
import { Chip } from "@/components/ui/surface";
import { useDebounce } from "@/hooks/use-debounce";
import type { CatalogRacket } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The brands most players look for, as buttons under the search box. */
export const BRANDS = ["Wilson", "Babolat", "Head", "Yonex"] as const;

/** Type a brand or model, tap the racket. Used on the front page and as the first setup question. */
export function RacketSearch({
  query,
  onQuery,
  onPick,
  selectedId,
  brands,
  autoFocus,
  inputClassName,
  onEnter,
  onUseTyped,
}: {
  query: string;
  onQuery: (q: string) => void;
  onPick: (r: CatalogRacket) => void;
  selectedId?: number | null;
  /** Brand buttons under the box, so nobody has to type. */
  brands?: readonly string[];
  autoFocus?: boolean;
  inputClassName?: string;
  /** Enter with one match picks it; anything else goes here. */
  onEnter?: () => void;
  /** Not in the catalog: carry on with the name they typed. */
  onUseTyped?: (name: string) => void;
}) {
  const { t } = useTranslation("setup");
  const debounced = useDebounce(query, 250);
  const ready = debounced.trim().length >= 2;
  const search = useQuery<CatalogRacket[]>({
    queryKey: [`/api/rackets/search?q=${encodeURIComponent(debounced)}`],
    enabled: ready,
  });
  const open = ready && query.trim().length >= 2;

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 z-10 size-5 -translate-y-1/2 text-muted" strokeWidth={1.75} aria-hidden />
        <ClearInput
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onClear={() => onQuery("")}
          onKeyDown={(e: React.KeyboardEvent) => {
            if (e.key !== "Enter" || !onEnter) return;
            e.preventDefault();
            if (debounced === query && search.data?.length === 1) onPick(search.data[0]);
            else onEnter();
          }}
          placeholder={t("racket.placeholder")}
          className={cn("h-14 rounded-2xl bg-surface pl-12 placeholder:text-ellipsis", inputClassName)}
          aria-label={t("racket.searchLabel")}
          autoFocus={autoFocus}
        />
      </div>
      {brands && (
        <div className="mt-3 grid grid-cols-4 gap-2" role="group" aria-label={t("racket.byBrand")}>
          {brands.map((b) => (
            <Chip key={b} selected={query.trim().toLowerCase() === b.toLowerCase()} onClick={() => onQuery(query.trim().toLowerCase() === b.toLowerCase() ? "" : b)} className="min-h-11 px-0">
              {b}
            </Chip>
          ))}
        </div>
      )}
      {open && (
        <div className="grow-down mt-2 overflow-hidden rounded-3xl bg-surface">
          {search.isLoading && <p className="px-5 py-4 text-[0.9375rem] text-muted">{t("racket.searching")}</p>}
          {search.isError && (
            <p className="px-5 py-4 text-[0.9375rem] leading-snug text-danger" role="alert">
              {t("racket.searchFailed")}
            </p>
          )}
          {search.isSuccess && (search.data?.length ?? 0) === 0 && (
            <div className="px-5 py-4 text-[0.9375rem] leading-snug text-muted">
              <p>{t("racket.noMatch")}</p>
              {onUseTyped && (
                <Button type="button" variant="ink" className="mt-3 max-w-full" onClick={() => onUseTyped(query.trim().slice(0, 80))}>
                  <span className="truncate">{t("racket.useTyped", { name: query.trim() })}</span>
                </Button>
              )}
            </div>
          )}
          <ul className="max-h-80 divide-y divide-line overflow-y-auto overscroll-contain">
            {search.data?.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onPick(r)} className="flex min-h-[3.75rem] w-full items-center justify-between gap-3 px-5 py-2.5 text-left -outline-offset-2 hover:bg-surface-2/60">
                  <span className="min-w-0">
                    <span className="block truncate text-[1.0625rem] font-medium leading-snug">
                      {r.brand} {r.model}
                    </span>
                    <span className="block truncate text-sm text-muted tabular">
                      {[r.headSize && `${r.headSize} in²`, r.stringPattern, r.stiffnessRa && `RA ${r.stiffnessRa}`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {selectedId === r.id && <Check className="size-5 shrink-0" />}
                </button>
              </li>
            ))}
          </ul>
          {/* The search returns 20 at most. */}
          {search.data?.length === 20 && <p className="border-t border-line px-5 py-3 text-sm text-muted">{t("racket.more")}</p>}
        </div>
      )}
    </div>
  );
}
