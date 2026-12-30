import * as React from "react";
import { Link, Redirect, useLocation, useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BellRing, CalendarCheck, History, MapPin, RotateCcw } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Field, Switch, UnitInput } from "@/components/ui/field";
import { Card, EmptyState, Skeleton } from "@/components/ui/surface";
import { PopNumber } from "@/components/motion";
import { useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import { formatShortDate, tensionLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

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
      <p className="text-[1.0625rem] text-muted">From {shop}</p>
      <h1 className="display mt-1 text-[2.125rem] leading-[1.1] sm:text-5xl">
        Hi {d.firstName}, know when your {d.racketLabel} needs new strings
      </h1>

      <section className="mt-7 rounded-3xl bg-surface p-5 sm:p-6">
        <p className="text-[0.9375rem] text-muted">{d.strungAt ? `Strung ${formatShortDate(d.strungAt)}` : "On the machine now"}</p>
        <p className="mt-1 flex items-baseline gap-2">
          <span className={cn("display leading-[0.95] tracking-[-0.055em]", (tension?.length ?? 0) > 8 ? "text-[3.5rem]" : "text-[5.5rem]")}>
            {tension ? <PopNumber value={tension.replace(" lbs", "")} /> : "—"}
          </span>
          {tension && <span className="text-[1.375rem] font-semibold text-muted">lbs</span>}
        </p>
        <p className="mt-3 text-[1.0625rem] font-semibold leading-snug">{strings || "String not recorded"}</p>
        <p className="mt-0.5 flex items-center gap-1.5 text-[0.9375rem] text-muted">
          <MapPin className="size-4 shrink-0" strokeWidth={1.75} /> {shop}
          {d.shop.city ? `, ${d.shop.city}` : ""}
        </p>
      </section>

      <ul className="mt-6 space-y-3 text-[0.9375rem] leading-relaxed">
        <li className="flex gap-3">
          <BellRing className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} />
          <span>
            <span className="font-semibold">A reminder when the strings are past their best,</span> worked out from how much you play.
          </span>
        </li>
        <li className="flex gap-3">
          <RotateCcw className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} />
          <span>
            <span className="font-semibold">One tap to book {shop} again,</span> with this exact setup filled in.
          </span>
        </li>
        <li className="flex gap-3">
          <History className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} />
          <span>
            <span className="font-semibold">Every restring on this racket in one place,</span> including earlier ones at {shop}.
          </span>
        </li>
      </ul>

      {d.claimed ? (
        <Card className="mt-8 p-5">
          <p className="text-[1.0625rem] font-semibold">This racket is already in a 10IS bag.</p>
          <p className="mt-1 text-[0.9375rem] leading-snug text-muted">If that wasn't you, ask {shop} for a new link, or add your racket yourself.</p>
        </Card>
      ) : d.ownShop ? (
        <Card className="mt-8 p-5">
          <p className="text-[1.0625rem] font-semibold">This is your customer's link.</p>
          <p className="mt-1 text-[0.9375rem] leading-snug text-muted">Send it to {d.firstName} from the job in your queue. It's what they'll see.</p>
        </Card>
      ) : !signedIn ? (
        <div className="mt-8 space-y-1">
          <Button asChild size="lg" className="w-full">
            <Link href={`/signup?next=${encodeURIComponent(next)}`}>
              <CalendarCheck /> Create a free account
            </Link>
          </Button>
          <p className="text-center text-[0.9375rem] text-muted">
            Already on 10IS?{" "}
            <Link href={`/login?next=${encodeURIComponent(next)}`} className="inline-flex min-h-11 items-center font-semibold text-ink underline-offset-4 hover:underline">
              Log in
            </Link>
          </p>
        </div>
      ) : (
        <form
          className="mt-8 space-y-6 [&_input]:bg-surface"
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
