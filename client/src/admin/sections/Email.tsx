import * as React from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { api } from "@/lib/api";
import { TrendChart } from "../charts";
import { CC, ago, fmt, useCc, useCcHref, type Metric, type RangeInfo } from "../lib";
import { BarList, ErrorNote, LoadingGrid, Panel, Pill, ScoreCard, ScoreGrid, SectionHeader, Table } from "../ui";

interface Tally {
  key: string;
  label: string;
  value: number;
  prev: number;
}
interface EmailData {
  range: RangeInfo;
  reachable: number;
  cards: Metric[];
  unsubscribesByCategory: Tally[];
  unsubscribesBySource: Tally[];
  sendsByCategory: Tally[];
  series: Array<{ t: string; sends: number; unsubscribes: number }>;
  recent: Array<{ id: number; at: string; category: string; source: string | null; userId: number | null; name: string | null; email: string | null }>;
}

const CATEGORY: Record<string, string> = { marketing: "Tips & weekly", reminders: "Reminders", all: "Everything", transactional: "Account" };
const INVERT = new Set(["unsubscribes", "unsubRate"]);

const tallyRows = (rows: Tally[]) => rows.map((r) => ({ key: r.key, label: r.label, value: r.value, sub: `prev ${fmt(r.prev)}` }));

function SuppressForm() {
  const qc = useQueryClient();
  const [email, setEmail] = React.useState("");
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ email: string; hasAccount: boolean }>("POST", "/api/admin/cc/email/suppress", { email });
      setMsg({ ok: true, text: `${r.email} won't be emailed again${r.hasAccount ? " (account updated)" : ""}.` });
      setEmail("");
      qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/admin/cc/email") });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't add that." });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-2" noValidate>
      <label htmlFor="cc-suppress" className="block text-xs text-muted">
        Someone replied “stop”? Add their address and they’re left off every list, account or not.
      </label>
      <div className="flex gap-2">
        <input
          id="cc-suppress"
          type="email"
          inputMode="email"
          autoComplete="off"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
          className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-faint focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
        <button
          type="submit"
          disabled={busy || !email.trim()}
          className="h-10 shrink-0 rounded-lg bg-ink px-4 text-sm font-semibold text-bg transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 disabled:opacity-50"
        >
          {busy ? "Adding…" : "Unsubscribe"}
        </button>
      </div>
      {msg && (
        <p className={msg.ok ? "text-xs text-grass" : "text-xs text-brand"} role={msg.ok ? "status" : "alert"}>
          {msg.text}
        </p>
      )}
    </form>
  );
}

/** Sends every email design to the signed-in admin, to check them in a real inbox. */
function SendTests() {
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  async function go() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ to: string; sent: number; failed: string[] }>("POST", "/api/admin/emails/send-test");
      setMsg({
        ok: r.failed.length === 0,
        text: r.failed.length ? `Sent ${r.sent} to ${r.to}. Failed: ${r.failed.join("; ")}` : `Sent all ${r.sent} designs to ${r.to}. They arrive marked [Test].`,
      });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't send." });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted">Every 10IS email (welcome series, weekly, reminder) with sample data, sent to your own inbox.</p>
      <button
        type="button"
        onClick={go}
        disabled={busy}
        className="h-10 rounded-lg bg-ink px-4 text-sm font-semibold text-bg transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 disabled:opacity-50"
      >
        {busy ? "Sending… (about 10 seconds)" : "Email me every design"}
      </button>
      {msg && (
        <p className={msg.ok ? "text-xs text-grass" : "text-xs text-brand"} role={msg.ok ? "status" : "alert"}>
          {msg.text}
        </p>
      )}
    </div>
  );
}

export default function Email() {
  const q = useCc<EmailData>("/api/admin/cc/email");
  const href = useCcHref();
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <LoadingGrid cards={6} />;
  const d = q.data;

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Email"
        description={<>Who you can reach and who opted out · {d.range.label.toLowerCase()} vs the period before.</>}
        actions={
          <a
            href="/api/admin/cc/email/subscribers.csv"
            download
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-surface px-3 text-sm font-semibold ring-1 ring-line hover:ring-ink/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
          >
            <Download className="size-4" aria-hidden /> Download mailing list (CSV)
          </a>
        }
      />
      <p className="-mt-2 text-xs text-muted">
        The list holds product-news subscribers only, {fmt(d.cards.find((c) => c.key === "subscribers")?.value)} today. Each row carries its own unsubscribe link; put it in every email you send.
      </p>

      <ScoreGrid className="lg:grid-cols-3">
        {d.cards.map((m) => (
          <ScoreCard key={m.key} m={m} invert={INVERT.has(m.key)} />
        ))}
      </ScoreGrid>

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="Sends vs unsubscribes" subtitle={`${fmt(d.reachable)} people reachable by any email today`} className="lg:col-span-2">
          <TrendChart
            kind="bar"
            legend
            bucket={d.range.bucket}
            data={d.series}
            series={[
              { key: "sends", label: "Sent", color: "hard" },
              { key: "unsubscribes", label: "Unsubscribes", color: "brand" },
            ]}
          />
        </Panel>
        <Panel title="Sent by type">
          <BarList tone="hard" rows={tallyRows(d.sendsByCategory)} empty="Nothing sent in this range." />
        </Panel>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="Unsubscribes by list">
          <BarList tone="brand" rows={tallyRows(d.unsubscribesByCategory)} empty="No unsubscribes in this range." />
        </Panel>
        <Panel title="Unsubscribes by route">
          <BarList tone="brand" rows={tallyRows(d.unsubscribesBySource)} empty="No unsubscribes in this range." />
        </Panel>
        <Panel title="Add an unsubscribe">
          <SuppressForm />
        </Panel>
      </div>

      <Panel title="Test emails">
        <SendTests />
      </Panel>

      <Panel title="Recent unsubscribes" subtitle="Newest first, in range">
        <Table
          rows={d.recent}
          rowKey={(r) => r.id}
          empty="No one unsubscribed in this range."
          columns={[
            {
              key: "who",
              header: "Who",
              cell: (r) =>
                r.userId ? (
                  <Link href={href(`${CC}/customers/${r.userId}`)} className="font-medium underline-offset-4 hover:underline">
                    {r.name}
                  </Link>
                ) : (
                  <span className="score text-muted">{r.email}</span>
                ),
            },
            { key: "list", header: "List", cell: (r) => <Pill tone={r.category === "all" ? "brand" : "neutral"}>{CATEGORY[r.category] ?? r.category}</Pill> },
            { key: "source", header: "Via", cell: (r) => <span className="text-muted">{r.source ?? "—"}</span>, hideSm: true },
            { key: "at", header: "When", align: "right", cell: (r) => <span className="whitespace-nowrap text-faint">{ago(r.at)}</span> },
          ]}
        />
      </Panel>
    </div>
  );
}
