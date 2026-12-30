import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, CheckCircle2, Circle, Search, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge, Card, Skeleton } from "@/components/ui/surface";
import { Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useMe } from "@/hooks/use-me";
import { formatDate } from "@/lib/format";
import type { UserTier } from "@shared/schema";

interface AdminUser {
  id: number;
  email: string;
  firstName: string | null;
  lastName: string | null;
  tier: UserTier;
  isAdmin: boolean;
  hasPassword: boolean;
  createdAt: string | null;
}

interface Integration {
  key: string;
  label: string;
  ok: boolean;
  required: boolean;
  note?: string;
}

interface AdminBrand {
  id: number;
  name: string;
  kind: "string" | "racket" | "retailer";
  website: string | null;
  plan: string;
  claimed: boolean;
  ownerEmail: string | null;
  createdAt: string | null;
}

/** Which keys are set on this server. Shows yes/no only, never the values. */
export function Integrations() {
  const q = useQuery<Integration[]>({ queryKey: ["/api/admin/integrations"] });
  if (q.isLoading) return <Skeleton className="mb-10 h-48 rounded-3xl" />;
  const list = q.data ?? [];
  const missing = list.filter((i) => i.required && !i.ok).length;
  return (
    <section className="mb-14" aria-labelledby="integrations">
      <h2 id="integrations" className="display mb-1 text-[1.375rem] leading-tight">
        Launch setup
      </h2>
      <p className="mb-4 max-w-2xl text-[0.9375rem] leading-relaxed text-muted">
        {missing ? `${missing} required setting${missing > 1 ? "s" : ""} missing on this server.` : "Every required setting is in place."} Values are never shown here.
      </p>
      <Card className="divide-y divide-line">
        {list.map((i) => (
          <div key={i.key} className="flex items-center gap-3 px-4 py-3">
            {i.ok ? (
              <CheckCircle2 className="size-5 shrink-0 text-grass" aria-label="Set" />
            ) : i.required ? (
              <XCircle className="size-5 shrink-0 text-danger" aria-label="Missing" />
            ) : (
              <Circle className="size-5 shrink-0 text-muted" aria-label="Optional, not set" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[0.9375rem] font-medium leading-snug">{i.label}</p>
              <p className="truncate text-xs text-muted">
                {i.key}
                {i.note ? ` · ${i.note}` : ""}
                {!i.required && !i.ok ? " · optional" : ""}
              </p>
            </div>
          </div>
        ))}
      </Card>
    </section>
  );
}

interface AdminShop {
  id: number;
  slug: string;
  name: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  email: string | null;
  plan: string;
  listed: boolean;
  affiliatedWith10is: boolean;
  ownerEmail: string | null;
}

/**
 * Two switches per shop.
 * Listed: off hides the shop from nearby, city pages, the sitemap and search; the owner keeps their dashboard.
 * Run by the 10IS team: labels the shop for players. A label only: order stays distance, limits stay the same.
 */
export function ShopListings() {
  const qc = useQueryClient();
  const q = useQuery<AdminShop[]>({ queryKey: ["/api/admin/shops"] });
  const [filter, setFilter] = React.useState("");
  const update = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: number;
      body: Partial<Pick<AdminShop, "listed" | "affiliatedWith10is">>;
    }) => api("PATCH", `/api/admin/shops/${id}`, body),
    onSuccess: () => {
      toast.success("Shop updated");
      qc.invalidateQueries({ queryKey: ["/api/admin/shops"] });
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "Update failed"),
  });
  const all = q.data ?? [];
  const f = filter.trim().toLowerCase();
  const list = f
    ? all.filter((s) =>
        [s.name, s.city, s.state, s.ownerEmail, s.email].some((x) =>
          x?.toLowerCase().includes(f),
        ),
      )
    : all;
  const hidden = all.filter((s) => !s.listed).length;
  const ours = all.filter((s) => s.affiliatedWith10is).length;
  return (
    <section className="mb-14" aria-labelledby="shop-listings">
      <h2 id="shop-listings" className="display mb-1 text-[1.375rem] leading-tight">
        Shop listings
      </h2>
      <p className="mb-4 max-w-2xl text-[0.9375rem] leading-relaxed text-muted">
        Hide a shop that shouldn't be listed (outside the US, say): it leaves
        every public list and page, and its owner keeps their dashboard and
        history. Label any shop run by the team behind 10IS; the label never
        moves it up a list. {hidden ? `${hidden} hidden.` : ""}{" "}
        {ours ? `${ours} run by us.` : ""}
      </p>
      {all.length > 6 && (
        <div className="relative mb-3">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Find a shop"
            aria-label="Find a shop"
            className="h-11 bg-surface pl-11"
          />
        </div>
      )}
      {q.isLoading && <Skeleton className="h-32 rounded-3xl" />}
      {!q.isLoading && !all.length && (
        <p className="text-sm text-muted">No shops yet.</p>
      )}
      {list.length > 0 && (
        <Card className="divide-y divide-line">
          {list.map((s) => (
            <div
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 font-medium">
                  {s.name}
                  {!s.listed && <Badge>Hidden</Badge>}
                  {s.affiliatedWith10is && (
                    <Badge tone="neutral">Run by the 10IS team</Badge>
                  )}
                </p>
                <p className="text-sm [overflow-wrap:anywhere] text-muted">
                  {[s.city, s.state, s.zip].filter(Boolean).join(", ") ||
                    "no location"}{" "}
                  · {s.plan} · {s.ownerEmail ?? "no owner"} · /shops/{s.slug}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="md"
                  variant={s.listed ? "secondary" : "ink"}
                  disabled={update.isPending}
                  aria-pressed={!s.listed}
                  onClick={() =>
                    update.mutate({ id: s.id, body: { listed: !s.listed } })
                  }
                >
                  {s.listed ? "Hide from listings" : "Show in listings"}
                </Button>
                <Button
                  size="md"
                  variant={s.affiliatedWith10is ? "ink" : "secondary"}
                  disabled={update.isPending}
                  aria-pressed={s.affiliatedWith10is}
                  onClick={() =>
                    update.mutate({
                      id: s.id,
                      body: { affiliatedWith10is: !s.affiliatedWith10is },
                    })
                  }
                >
                  {s.affiliatedWith10is
                    ? "Remove 10IS-team label"
                    : "Label: run by 10IS team"}
                </Button>
              </div>
            </div>
          ))}
        </Card>
      )}
    </section>
  );
}

/** Brands and retailers waiting to be verified, so sponsored placements and buy links can go live. */
export function Businesses() {
  const qc = useQueryClient();
  const q = useQuery<AdminBrand[]>({ queryKey: ["/api/admin/brands"] });
  const [owner, setOwner] = React.useState<Record<number, string>>({});
  const update = useMutation({
    mutationFn: ({ id, body }: { id: number; body: object }) => api("PATCH", `/api/admin/brands/${id}`, body),
    onSuccess: () => {
      toast.success("Brand updated");
      qc.invalidateQueries({ queryKey: ["/api/admin/brands"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Update failed"),
  });
  const list = q.data ?? [];
  const waiting = list.filter((b) => b.ownerEmail && !b.claimed).length;
  return (
    <section className="mb-14" aria-labelledby="businesses">
      <h2 id="businesses" className="display mb-1 text-[1.375rem] leading-tight">
        Brands and retailers
      </h2>
      <p className="mb-4 max-w-2xl text-[0.9375rem] leading-relaxed text-muted">
        Verify a company only after they email partners@10is.app from an address on their own website. {waiting ? `${waiting} waiting.` : ""}
      </p>
      {q.isLoading && <Skeleton className="h-32 rounded-3xl" />}
      {!q.isLoading && !list.length && <p className="text-sm text-muted">No brands yet.</p>}
      <Card className="divide-y divide-line empty:hidden">
        {list.map((b) => (
          <div key={b.id} className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-medium">
                  {b.name} {b.claimed && <BadgeCheck className="size-4 text-grass" aria-label="Verified" />}
                </p>
                <p className="text-sm [overflow-wrap:anywhere] text-muted">
                  <span className="capitalize">{b.kind}</span> · {b.plan} · {b.website ?? "no website"} · {b.ownerEmail ?? "no owner yet"}
                </p>
              </div>
              <Button size="md" variant={b.claimed ? "secondary" : "ink"} onClick={() => update.mutate({ id: b.id, body: { claimed: !b.claimed } })}>
                {b.claimed ? "Unverify" : "Verify"}
              </Button>
            </div>
            {!b.ownerEmail && (
              <form
                className="mt-3 flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (owner[b.id]) update.mutate({ id: b.id, body: { ownerEmail: owner[b.id] } });
                }}
              >
                <Input
                  type="email"
                  value={owner[b.id] ?? ""}
                  onChange={(e) => setOwner({ ...owner, [b.id]: e.target.value })}
                  placeholder="Give to account (email)"
                  aria-label={`Owner email for ${b.name}`}
                  className="h-11 min-w-0 flex-1"
                />
                <Button size="md" type="submit" variant="secondary">
                  Assign
                </Button>
              </form>
            )}
          </div>
        ))}
      </Card>
    </section>
  );
}

/** Members: change a plan by hand or grant admin. */
export function Members() {
  const { me } = useMe();
  const qc = useQueryClient();
  const [q, setQ] = React.useState("");
  const users = useQuery<AdminUser[]>({ queryKey: ["/api/admin/users"], enabled: me.isAdmin });

  const update = useMutation({
    mutationFn: ({ id, body, kind }: { id: number; body: object; kind: "tier" | "admin" }) => api("PATCH", `/api/admin/users/${id}/${kind}`, body),
    onSuccess: () => {
      toast.success("User updated");
      qc.invalidateQueries({ queryKey: ["/api/admin/users"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Update failed"),
  });


  const list = (users.data ?? []).filter((u) => `${u.email} ${u.firstName ?? ""} ${u.lastName ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const counts = (users.data ?? []).reduce<Record<string, number>>((acc, u) => ({ ...acc, [u.tier]: (acc[u.tier] ?? 0) + 1 }), {});

  // Plain render helpers (not components) so React doesn't remount them — keyboard focus survives updates.
  const tierSelect = (u: AdminUser) => (
    <Select
      aria-label={`Plan for ${u.email}`}
      value={u.tier}
      className="h-11 min-w-[7rem]"
      onChange={(e) => update.mutate({ id: u.id, kind: "tier", body: { tier: e.target.value } })}
    >
      <option value="free">Free</option>
      <option value="pro">Pro</option>
      <option value="club">Club</option>
    </Select>
  );
  const adminToggle = (u: AdminUser) => (
    <Button
      size="md"
      variant={u.isAdmin ? "ink" : "secondary"}
      disabled={u.id === me.id}
      onClick={() => update.mutate({ id: u.id, kind: "admin", body: { isAdmin: !u.isAdmin } })}
    >
      {u.isAdmin ? "Admin" : "Make admin"}
    </Button>
  );

  return (
    <section aria-labelledby="members">
      <h2 id="members" className="display mb-1 text-[1.375rem] leading-tight">Members</h2>
      <p className="mb-4 max-w-2xl text-[0.9375rem] leading-relaxed text-muted">{`${users.data?.length ?? 0} accounts · ${counts.club ?? 0} Club · ${counts.pro ?? 0} Pro · ${counts.free ?? 0} Free`}</p>
      <div className="relative mb-4 max-w-sm">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" className="bg-surface pl-11" aria-label="Search members" />
      </div>

      {users.isLoading && <Skeleton className="h-64 rounded-3xl" />}

      {/* Phone: cards */}
      <Card className="divide-y divide-line empty:hidden md:hidden">
        {list.map((u) => (
          <div key={u.id} className="p-4">
            <p className="truncate font-medium">{u.email}</p>
            <p className="text-[0.8125rem] text-muted">
              {[u.firstName, u.lastName].filter(Boolean).join(" ") || "No name"} · joined {formatDate(u.createdAt)}
              {!u.hasPassword && " · no password"}
            </p>
            <div className="mt-3 flex items-center gap-2">
              {tierSelect(u)}
              {adminToggle(u)}
            </div>
          </div>
        ))}
      </Card>

      {/* Desktop: table */}
      <Card className="hidden overflow-hidden md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-sm text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Member</th>
              <th className="px-4 py-3 font-medium">Joined</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 font-medium">Role</th>
            </tr>
          </thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id} className="border-t border-line">
                <td className="px-4 py-3">
                  <p className="font-medium">{u.email}</p>
                  <p className="text-[0.8125rem] text-muted">
                    {[u.firstName, u.lastName].filter(Boolean).join(" ") || "—"}
                    {!u.hasPassword && <Badge className="ml-2">no password</Badge>}
                  </p>
                </td>
                <td className="px-4 py-3 text-muted">{formatDate(u.createdAt)}</td>
                <td className="px-4 py-3">{tierSelect(u)}</td>
                <td className="px-4 py-3">{adminToggle(u)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {!users.isLoading && list.length === 0 && <p className="mt-6 text-sm text-muted">No members match “{q}”.</p>}
    </section>
  );
}

interface NumbersCheck {
  ranAt: string;
  passed: number;
  total: number;
  checks: Array<{ group: string; check: string; api: number | null; expected: number | null; ok: boolean; basis: "sql" | "cross-check" }>;
}

/** Recomputes every dashboard figure with plain SQL and compares it with what the pages show. Read-only. */
export function NumbersCheckPanel() {
  const run = useMutation({ mutationFn: () => api<NumbersCheck>("GET", "/api/admin/cc/reconcile") });
  const r = run.data;
  const failed = r?.checks.filter((c) => !c.ok) ?? [];
  return (
    <section className="mb-14" aria-labelledby="numbers-check">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="numbers-check" className="display mb-1 text-[1.375rem] leading-tight">
            Numbers check
          </h2>
          <p className="text-sm text-muted">Recounts every dashboard figure straight from the database and checks the sections agree. Reads only; changes nothing.</p>
        </div>
        <Button onClick={() => run.mutate()} disabled={run.isPending}>
          {run.isPending ? "Checking…" : r ? "Run again" : "Run check"}
        </Button>
      </div>
      {run.isError && (
        <p className="text-sm text-danger" role="alert">
          {run.error instanceof Error ? run.error.message : "The check couldn't run."}
        </p>
      )}
      {r && (
        <Card className="divide-y divide-line">
          <div className="flex items-center gap-3 px-4 py-3" role="status">
            {failed.length ? <XCircle className="size-5 shrink-0 text-danger" /> : <CheckCircle2 className="size-5 shrink-0 text-grass" />}
            <p className="text-sm font-medium">
              {r.passed} of {r.total} figures match{failed.length ? `, ${failed.length} don't` : ""}.
            </p>
            <span className="ml-auto text-xs text-muted">{new Date(r.ranAt).toLocaleTimeString()}</span>
          </div>
          {(failed.length ? failed : r.checks).map((c, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              {c.ok ? <CheckCircle2 className="size-4 shrink-0 text-grass" /> : <XCircle className="size-4 shrink-0 text-danger" />}
              <div className="min-w-0 flex-1">
                <p className="truncate">{c.check}</p>
                <p className="text-[0.8125rem] text-muted">
                  {c.group} · {c.basis === "sql" ? "vs database" : "vs another section"}
                </p>
              </div>
              <p className="shrink-0 text-right text-xs tabular text-muted">
                shows {c.api ?? "—"}
                {!c.ok && <span className="block text-danger">expected {c.expected ?? "—"}</span>}
              </p>
            </div>
          ))}
        </Card>
      )}
    </section>
  );
}

interface StripeSyncRow {
  userId: number;
  name: string;
  plan: string;
  status: "billing" | "not-billing";
  stripeStatus: string;
  loggedMrrCents: number | null;
  stripeMrrCents: number;
  action: "none" | "record-billing" | "record-not-billing";
  linkMetadata: boolean;
}

const dollars = (c: number | null) => (c == null ? "none" : `$${(c / 100).toFixed(2)}/mo`);

/**
 * Plans vs Stripe: checks every paid player with a saved subscription against what
 * Stripe actually bills, previews the fixes, and applies them on confirm. Never
 * changes anyone's access, only the revenue log.
 */
export function StripeSyncPanel() {
  const qc = useQueryClient();
  const preview = useMutation({ mutationFn: () => api<{ available: boolean; rows: StripeSyncRow[]; changes: number }>("GET", "/api/admin/cc/stripe-sync") });
  const apply = useMutation({
    mutationFn: () => api<{ applied: number; rows: StripeSyncRow[] }>("POST", "/api/admin/cc/stripe-sync"),
    onSuccess: (r) => {
      toast.success(r.applied ? `Fixed ${r.applied} thing${r.applied === 1 ? "" : "s"}` : "Already matched Stripe");
      qc.invalidateQueries();
      preview.reset();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't apply"),
  });
  const p = preview.data;
  return (
    <section className="mb-14" aria-labelledby="stripe-sync">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="stripe-sync" className="display mb-1 text-[1.375rem] leading-tight">
            Plans vs Stripe
          </h2>
          <p className="text-sm text-muted">
            Asks Stripe whether each paid player is really being billed, and how much, so revenue shows only real money. Nobody loses access.
          </p>
        </div>
        <Button onClick={() => preview.mutate()} disabled={preview.isPending}>
          {preview.isPending ? "Asking Stripe…" : p ? "Check again" : "Check with Stripe"}
        </Button>
      </div>
      {preview.isError && (
        <p className="text-sm text-danger" role="alert">
          {preview.error instanceof Error ? preview.error.message : "The check couldn't run."}
        </p>
      )}
      {p && (
        <Card className="divide-y divide-line">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3" role="status">
            {p.changes ? <XCircle className="size-5 shrink-0 text-danger" /> : <CheckCircle2 className="size-5 shrink-0 text-grass" />}
            <p className="text-sm font-medium">
              {!p.available
                ? "Stripe isn't connected, so there's nothing to check."
                : p.rows.length === 0
                ? "No paid players with a saved subscription."
                : p.changes
                  ? `${p.changes} account${p.changes === 1 ? "" : "s"} don't match Stripe.`
                  : "Everything matches Stripe."}
            </p>
            {p.changes > 0 && (
              <Button size="sm" className="ml-auto" onClick={() => apply.mutate()} disabled={apply.isPending}>
                {apply.isPending ? "Fixing…" : "Fix the revenue log"}
              </Button>
            )}
          </div>
          {p.rows.map((x) => (
            <div key={x.userId} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              {x.action === "none" && !x.linkMetadata ? <CheckCircle2 className="size-4 shrink-0 text-grass" /> : <XCircle className="size-4 shrink-0 text-danger" />}
              <div className="min-w-0 flex-1">
                <p className="truncate">
                  {x.name} <span className="text-muted">· {x.plan === "club" ? "Club" : "Pro"}</span>
                </p>
                <p className="text-[0.8125rem] text-muted">
                  Stripe: {x.status === "billing" ? `billing ${dollars(x.stripeMrrCents)}` : `not billing (${x.stripeStatus})`}
                  {x.linkMetadata ? " · will link the subscription to this account" : ""}
                </p>
              </div>
              <p className="shrink-0 text-right text-xs tabular text-muted">
                In the log: {dollars(x.loggedMrrCents)}
                {x.action !== "none" && <span className="block text-danger">Should be {dollars(x.stripeMrrCents)}</span>}
              </p>
            </div>
          ))}
        </Card>
      )}
    </section>
  );
}

/** Setup: the launch checklist, brand verification, shop listing switches and member roles (the old /admin page). */
export default function Setup() {
  return (
    <div className="max-w-4xl">
      <Integrations />
      <NumbersCheckPanel />
      <StripeSyncPanel />
      <Businesses />
      <ShopListings />
      <Members />
    </div>
  );
}
