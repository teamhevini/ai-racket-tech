import * as React from "react";
import { Link, Redirect, useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Check, ChevronRight, Mail, Store, Swords, Waves } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Shake } from "@/components/motion";
import { Field, Input } from "@/components/ui/field";
import { Card, PageHeader, Skeleton } from "@/components/ui/surface";
import { api, ApiError } from "@/lib/api";
import { useMe, useRefreshMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";
import { errMsg, type BrandJson } from "@/features/brand/shared";

type Kind = BrandJson["kind"];

const KINDS: Array<{ id: Kind; title: string; body: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number | string }>; points: string[] }> = [
  {
    id: "string",
    title: "String company",
    body: "You make tennis strings.",
    icon: Waves,
    points: ["Manage your catalog", "Sponsored placements, only where you fit", "Demand and retention insights"],
  },
  {
    id: "racket",
    title: "Racket brand",
    body: "You make frames.",
    icon: Swords,
    points: ["A verified brand page", "Which strings the AI pairs with your frames", "Who plays your rackets"],
  },
  {
    id: "retailer",
    title: "Retailer",
    body: "You sell strings online.",
    icon: Store,
    points: ["List your price on any string", "Cheapest first, commission never buys rank", "Clicks, orders and revenue"],
  },
];

const SWATCHES = ["#101814", "#c8102e", "#1f5e3d", "#26549c", "#c45c34", "#7c3aed", "#d6f04a", "#0f766e"];

export default function BrandNew() {
  const { me, signedIn, loading } = useMe();
  const refreshMe = useRefreshMe();
  const [, navigate] = useLocation();
  const [kind, setKind] = React.useState<Kind | null>(null);
  const [f, setF] = React.useState({ name: "", website: "", tagline: "", accent: "#101814" });
  const [err, setErr] = React.useState<{ field?: string; message: string } | null>(null);

  const create = useMutation({
    mutationFn: () =>
      api<BrandJson>("POST", "/api/brand", {
        name: f.name.trim(),
        kind,
        website: f.website.trim() || null,
        tagline: f.tagline.trim() || null,
        accent: /^#[0-9a-fA-F]{6}$/.test(f.accent) ? f.accent : null,
      }),
    onSuccess: async (b) => {
      toast.success(`${b.name} is set up`);
      await refreshMe();
      navigate("/brand");
    },
    onError: (e) => setErr({ field: e instanceof ApiError ? e.field : undefined, message: errMsg(e) }),
  });

  if (loading) {
    return (
      <Page narrow>
        <Skeleton className="mb-6 h-12 w-2/3" />
        <Skeleton className="h-64 rounded-3xl" />
      </Page>
    );
  }

  if (!signedIn) {
    return (
      <Page narrow>
        <PageHeader eyebrow="10IS for Business" title="Bring your brand to 10IS" description="Create a free player account first. Your brand portal sits alongside it." />
        <Card className="p-6 sm:p-8">
          <p className="text-[1.0625rem] leading-snug text-muted">String companies, racket brands and retailers get a verified page, their catalog in front of the AI technician, and honest insights.</p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <Button asChild size="lg">
              <Link href="/signup?next=/brand/new">Create an account</Link>
            </Button>
            <Button asChild size="lg" variant="ghost">
              <Link href="/login?next=/brand/new">I already have one</Link>
            </Button>
          </div>
        </Card>
      </Page>
    );
  }

  if (me.brand) return <Redirect to="/brand" />;

  const nameErr = err?.field === "name" ? err.message : null;
  const listed = nameErr?.includes("partners@10is.app");

  return (
    <Page narrow>
      <PageHeader
        eyebrow={kind ? "Step 2 of 2" : "Step 1 of 2"}
        title={kind ? "Tell players who you are" : "What kind of business?"}
        description={kind ? "You can change all of this later." : "This decides which tools your portal shows. It can't be changed later."}
      />

      {!kind ? (
        <div className="divide-y divide-line overflow-hidden rounded-3xl bg-surface">
          {KINDS.map((k) => (
            <button key={k.id} type="button" onClick={() => setKind(k.id)} className="flex w-full items-start gap-4 px-4 py-5 text-left transition-colors hover:bg-surface-2/60 sm:gap-5 sm:px-6 sm:py-6">
              <k.icon className="mt-0.5 size-6 shrink-0" strokeWidth={1.75} aria-hidden />
              <div className="min-w-0 flex-1">
                <h2 className="display text-[1.375rem] leading-tight">{k.title}</h2>
                <p className="mt-0.5 text-[0.9375rem] text-muted">{k.body}</p>
                <ul className="mt-3 space-y-1.5">
                  {k.points.map((p) => (
                    <li key={p} className="flex gap-2 text-[0.9375rem] leading-snug">
                      <Check className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
              <ChevronRight className="mt-1 size-5 shrink-0 text-muted" aria-hidden />
            </button>
          ))}
        </div>
      ) : (
        <Shake when={err}>
          <Card className="animate-fade-up p-5 sm:p-8">
            <button type="button" onClick={() => setKind(null)} className="-mt-2 mb-3 inline-flex min-h-11 items-center gap-1.5 text-[0.9375rem] text-muted hover:text-ink">
              <ArrowLeft className="size-4" /> {KINDS.find((k) => k.id === kind)?.title}
            </button>
            <form
              className="space-y-5"
              onSubmit={(e) => {
                e.preventDefault();
                setErr(null);
                create.mutate();
              }}
            >
              <Field label={kind === "retailer" ? "Store name" : "Brand name"} error={listed ? null : nameErr}>
                <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} autoFocus required />
              </Field>
              {listed && (
                <div className="flex gap-3 reveal border-y border-line py-4 text-[0.9375rem] leading-relaxed" role="alert">
                  <Mail className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <p>
                    {nameErr}{" "}
                    <a href="mailto:partners@10is.app" className="font-semibold underline underline-offset-2">
                      Email partners@10is.app
                    </a>
                  </p>
                </div>
              )}
              <Field label="Website" optional>
                <Input type="url" inputMode="url" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} placeholder="https://" />
              </Field>
              <Field label="Tagline" optional hint="One line for your public page.">
                <Input value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} maxLength={140} />
              </Field>
              <div>
                <p className="text-sm font-medium">Accent color</p>
                <div className="mt-2 grid max-w-[17rem] grid-cols-5 gap-y-1">
                  {SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Use ${c}`}
                      aria-pressed={f.accent.toLowerCase() === c}
                      onClick={() => setF({ ...f, accent: c })}
                      className="-ml-1.5 grid size-11 place-items-center rounded-full transition-transform active:scale-90"
                    >
                      <span
                        className={cn("size-8 rounded-full ring-offset-2 ring-offset-surface", f.accent.toLowerCase() === c ? "ring-2 ring-ink" : "ring-1 ring-line")}
                        style={{ background: c }}
                      />
                    </button>
                  ))}
                  <label className="relative -ml-1.5 grid size-11 cursor-pointer place-items-center overflow-hidden rounded-full" title="Custom color">
                    <span className="grid size-8 place-items-center rounded-full bg-surface-2 text-base">+</span>
                    <input type="color" value={f.accent} onChange={(e) => setF({ ...f, accent: e.target.value })} className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label="Custom color" />
                  </label>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <span className="size-9 shrink-0 rounded-lg" style={{ background: f.accent }} aria-hidden />
                  <span className="min-w-0 truncate display text-xl">{f.name.trim() || "Your brand"}</span>
                </div>
              </div>
              {err && err.field !== "name" && (
                <p className="reveal text-[0.9375rem] text-danger" role="alert">
                  {err.message}
                </p>
              )}
              <Button type="submit" size="lg" className="w-full sm:w-auto" loading={create.isPending} disabled={f.name.trim().length < 2}>
                Create brand portal
              </Button>
              <p className="text-sm leading-snug text-muted">New brands start unverified. We'll confirm you represent the company before your page shows a verified badge.</p>
            </form>
          </Card>
        </Shake>
      )}
    </Page>
  );
}
