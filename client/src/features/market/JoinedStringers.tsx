import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, PartyPopper, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";

interface Joined {
  id: number;
  shop: { name: string; slug: string; city: string | null };
}

const KEY = ["/api/invites/joined"];

/** "The stringer you invited just joined 10IS": shown until the player books or dismisses it. */
export function JoinedStringers({ className }: { className?: string }) {
  const { signedIn } = useMe();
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
        <div key={j.id} role="status" className="relative flex flex-col gap-3 rounded-2xl bg-grass-soft p-4 pr-12 text-grass sm:flex-row sm:items-center">
          <PartyPopper className="size-5 shrink-0" aria-hidden />
          <p className="flex-1 text-sm leading-relaxed">
            <span className="font-semibold">{j.shop.name} joined 10IS.</span> You invited them. They're in your stringers now and you can book them here.
          </p>
          <Button asChild size="sm" className="self-start sm:self-auto">
            <Link href={`/shops/${j.shop.slug}?book=1`} onClick={() => seen.mutate(j.id)}>
              <CalendarCheck /> Book {j.shop.name.split(/\s+/)[0]}
            </Link>
          </Button>
          <button
            type="button"
            onClick={() => seen.mutate(j.id)}
            aria-label={`Dismiss ${j.shop.name} joined`}
            className="absolute right-2 top-2 grid size-9 place-items-center rounded-full hover:bg-grass/10"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
