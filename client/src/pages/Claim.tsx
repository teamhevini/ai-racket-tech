import * as React from "react";
import { Link, Redirect, useLocation, useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BellRing, CalendarCheck, History, MapPin, RotateCcw } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Field, Switch, UnitInput } from "@/components/ui/field";
import { Card, EmptyState, Skeleton } from "@/components/ui/surface";
import { useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import { formatShortDate, tensionLabel } from "@/lib/format";

interface ClaimView {
  firstName: string;
  racketLabel: string;
  mains: string | null;
  crosses: string | null;
  gauge: string | null;
  tensionMains: number | null;
  tensionCrosses: number | null;
  status: string;
  strungAt: string | null;
  shop: { name: string; slug: string; city: string | null };
  claimed: boolean;
  mine: boolean;
  racketId: number | null;
  ownShop: boolean;
}

/**
 * /r/:code — the link a stringer gives a walk-in customer. Adds the racket and
 * this job to their bag, so the reminder fires and rebooking goes back to the shop.
 */
export default function Claim() {
  const { code } = useParams<{ code: string }>();
  const { signedIn, loading } = useMe();
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const q = useQuery<ClaimView>({ queryKey: [`/api/claim/${code}`], retry: false });
  const [hours, setHours] = React.useState("");
  const [share, setShare] = React.useState(true);

  const claim = useMutation({
    mutationFn: () => {
      const h = parseFloat(hours);
      return api<{ racketId: number }>("POST", `/api/claim/${code}`, { hoursPerWeek: Number.isFinite(h) && h > 0 ? h : null, shareHistory: share });
    },
    onSuccess: (r) => {
      qc.invalidateQueries();
      toast.success("Racket added", { description: "We'll remind you when the strings are due." });
      navigate(`/bag/${r.racketId}`);
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Couldn't add it. Try again."),
  });

  if (q.isLoading || loading) {
    return (
      <Page narrow>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-3 h-12 w-72" />
        <Skeleton className="mt-8 h-48 rounded-3xl" />
      </Page>
    );
  }
  const d = q.data;
  if (!d) {
    return (
      <Page narrow>
        <EmptyState className="mt-6" title="This link isn't valid" body="Ask your stringer to send it again, or add your racket yourself." action={<Button asChild><Link href="/bag">Go to my bag</Link></Button>} />
      </Page>
    );
  }
  if (d.mine && d.racketId) return <Redirect to={`/bag/${d.racketId}`} replace />;

  const shop = d.shop.name;
  const tension = tensionLabel(d.tensionMains, d.tensionCrosses);
  const strings = [d.mains, d.crosses && d.crosses !== d.mains ? d.crosses : null].filter(Boolean).join(" / ");
  const next = `/r/${code}`;

  return (
    <Page narrow>
      <p className="eyebrow">From {shop}</p>
      <h1 className="display mt-2 text-[2.25rem] leading-[1.05] sm:text-5xl">
        Hi {d.firstName}, know when your {d.racketLabel} needs new strings
      </h1>

      <section className="mt-7 overflow-hidden rounded-3xl bg-ink text-bg">
        <div className="p-5">
          <p className="text-sm text-bg/60">{d.strungAt ? `Strung ${formatShortDate(d.strungAt)}` : "On the machine now"}</p>
          <div className="mt-2 flex items-end gap-2">
            <span className="font-mono text-6xl font-bold leading-none tabular">{tension?.replace(" lbs", "") ?? "—"}</span>
            {tension && <span className="mb-1 text-lg text-bg/60">lbs</span>}
          </div>
          <p className="mt-3 text-lg font-semibold leading-snug">{strings || "String not recorded"}</p>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-bg/60">
            <MapPin className="size-3.5" /> {shop}
            {d.shop.city ? `, ${d.shop.city}` : ""}
          </p>
        </div>
      </section>

      <ul className="mt-6 space-y-3 text-[0.9375rem] leading-relaxed">
        <li className="flex gap-3">
          <BellRing className="mt-0.5 size-5 shrink-0 text-grass" />
          <span>
            <span className="font-semibold">A reminder when the strings are past their best,</span> worked out from how much you play.
          </span>
        </li>
        <li className="flex gap-3">
          <RotateCcw className="mt-0.5 size-5 shrink-0 text-grass" />
          <span>
            <span className="font-semibold">One tap to book {shop} again,</span> with this exact setup filled in.
          </span>
        </li>
        <li className="flex gap-3">
          <History className="mt-0.5 size-5 shrink-0 text-grass" />
          <span>
            <span className="font-semibold">Every restring on this racket in one place,</span> including earlier ones at {shop}.
          </span>
        </li>
      </ul>

      {d.claimed ? (
        <Card className="mt-8 p-5">
          <p className="font-semibold">This racket is already in a 10IS bag.</p>
          <p className="mt-1 text-sm text-muted">If that wasn't you, ask {shop} for a new link, or add your racket yourself.</p>
        </Card>
      ) : d.ownShop ? (
        <Card className="mt-8 p-5">
          <p className="font-semibold">This is your customer's link.</p>
          <p className="mt-1 text-sm text-muted">Send it to {d.firstName} from the job in your queue. It's what they'll see.</p>
        </Card>
      ) : !signedIn ? (
        <div className="mt-8 space-y-3">
          <Button asChild size="lg" className="w-full">
            <Link href={`/signup?next=${encodeURIComponent(next)}`}>
              <CalendarCheck /> Create a free account
            </Link>
          </Button>
          <p className="text-center text-sm text-muted">
            Already on 10IS?{" "}
            <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-ink underline-offset-4 hover:underline">
              Log in
            </Link>
          </p>
        </div>
      ) : (
        <form
          className="mt-8 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            claim.mutate();
          }}
        >
          <Field label="How many hours a week do you play?" optional hint="Sets when your reminder fires. You can change it later.">
            <UnitInput unit="hrs" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 4" />
          </Field>
          <Switch
            checked={share}
            onCheckedChange={setShare}
            label={`Let ${shop} see this racket's string history`}
            description="Strings and tensions only, never your notes. You can switch it off per booking."
          />
          <Button type="submit" size="lg" className="w-full" loading={claim.isPending}>
            Add to my bag
          </Button>
        </form>
      )}
    </Page>
  );
}
