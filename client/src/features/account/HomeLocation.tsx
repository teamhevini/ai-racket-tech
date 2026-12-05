import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Card, Skeleton } from "@/components/ui/surface";
import { api } from "@/lib/api";

interface HomeLocationData {
  homeCity: string | null;
  homeState: string | null;
  homeZip: string | null;
  locationSource: string | null;
}

const key = ["/api/account/location"];
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

/** "Home courts": the player's city-level home area. Never coordinates. */
export function HomeLocation() {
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
    mutationFn: () => api<HomeLocationData>("PATCH", "/api/account/location", { text: text.trim() }),
    onSuccess: (d) => done(d, "Home courts saved"),
    onError: (e) => setError(errMsg(e)),
  });
  const clear = useMutation({
    mutationFn: () => api<HomeLocationData>("PATCH", "/api/account/location", { clear: true }),
    onSuccess: (d) => done(d, "Home courts cleared"),
    onError: (e) => toast.error(errMsg(e)),
  });

  const d = q.data;
  const current = d?.homeCity ? `${d.homeCity}${d.homeState ? `, ${d.homeState}` : ""}${d.homeZip ? ` ${d.homeZip}` : ""}` : null;

  return (
    <Card className="mt-4 p-5 sm:p-6">
      <h2 className="text-lg font-semibold">Home courts</h2>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        Used to find stringers near you and to show 10IS where players are. City-level only — we never store your exact location.
      </p>
      <div className="mt-5 space-y-4">
        {q.isLoading ? (
          <Skeleton className="h-6 w-48" />
        ) : (
          <p className="flex items-center gap-2 text-sm">
            <MapPin className="size-4 shrink-0 text-muted" aria-hidden />
            {current ? (
              <span>
                <span className="font-medium">{current}</span>
                {d?.locationSource === "search" && <span className="text-muted"> · from your last stringer search</span>}
              </span>
            ) : (
              <span className="text-muted">Not set yet.</span>
            )}
          </p>
        )}
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return setError("Enter a ZIP code or a city.");
            save.mutate();
          }}
        >
          <Field label={current ? "Change home courts" : "Set home courts"} hint="A US ZIP code or “City, ST”, e.g. 97214 or Portland, OR." error={error}>
            <Input
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (error) setError(null);
              }}
              autoComplete="postal-code"
              placeholder="ZIP or city"
              maxLength={120}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={save.isPending}>
              Save
            </Button>
            {current && (
              <Button type="button" variant="ghost" loading={clear.isPending} onClick={() => clear.mutate()}>
                Clear
              </Button>
            )}
          </div>
        </form>
      </div>
    </Card>
  );
}
