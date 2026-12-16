import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, PartyPopper, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";
import { Trans, useTranslation } from "react-i18next";

interface Joined {
  id: number;
  shop: { name: string; slug: string; city: string | null };
}

const KEY = ["/api/invites/joined"];

/** "The stringer you invited just joined 10IS": shown until the player books or dismisses it. */
export function JoinedStringers({ className }: { className?: string }) {
  const { signedIn } = useMe();
  const { t } = useTranslation("market");
  const qc = useQueryClient();
  const q = useQuery<Joined[]>({ queryKey: KEY, enabled: signedIn, staleTime: 60_000 });
  const seen = useMutation({
    mutationFn: (id: number) => api("POST", `/api/invites/${id}/seen`),
    onMutate: (id) => qc.setQueryData<Joined[]>(KEY, (old) => (old ?? []).filter((j) => j.id !== id)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["/api/stringers/saved"] }),
  });
  if (!signedIn || !q.data?.length) return null;
  return (
    <div className={cn("space-y-3", className)}>
      {q.data.map((j) => (
        <div key={j.id} role="status" className="relative flex flex-col gap-3 reveal rounded-3xl bg-surface p-4 pr-12 sm:flex-row sm:items-center">
          <PartyPopper className="size-5 shrink-0" aria-hidden />
          <p className="flex-1 text-[0.9375rem] leading-snug">
            <Trans t={t} i18nKey="joined.body" values={{ shop: j.shop.name }} components={{ b: <span className="font-semibold" /> }} />
          </p>
          <Button asChild size="sm" variant="ink" className="self-start sm:self-auto">
            <Link href={`/shops/${j.shop.slug}?book=1`} onClick={() => seen.mutate(j.id)}>
              <CalendarCheck /> {t("joined.bookNow")}
            </Link>
          </Button>
          <button
            type="button"
            onClick={() => seen.mutate(j.id)}
            aria-label={t("joined.dismiss", { shop: j.shop.name })}
            className="absolute right-2 top-2 grid size-9 place-items-center rounded-full text-muted hover:bg-surface-2"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
