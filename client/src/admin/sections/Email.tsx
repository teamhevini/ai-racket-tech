import * as React from "react";
import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
      <label htmlFor="cc-suppress" className="mb-3 block text-sm leading-relaxed text-muted">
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
          className="h-11 min-w-0 flex-1 rounded-xl bg-surface-2 px-3.5 text-ink placeholder:text-muted"
        />
        <button
          type="submit"
          disabled={busy || !email.trim()}
          className="h-11 shrink-0 rounded-full bg-ink px-4 text-sm font-semibold text-bg transition-opacity hover:opacity-90 disabled:bg-surface-2 disabled:text-muted"
        >
          {busy ? "Adding…" : "Unsubscribe"}
        </button>
      </div>
      {msg && (
        <p className={msg.ok ? "text-sm text-grass" : "text-sm text-danger"} role={msg.ok ? "status" : "alert"}>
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
      <p className="pb-1 text-sm text-muted">Every 10IS email (welcome series, weekly, reminder) with sample data, sent to your own inbox.</p>
      <button
        type="button"
        onClick={go}
        disabled={busy}
        className="h-11 rounded-full bg-surface-2 px-5 text-sm font-semibold text-ink transition-opacity hover:opacity-90 disabled:bg-surface-2 disabled:text-muted"
      >
        {busy ? "Sending… (about 10 seconds)" : "Email me every design"}
      </button>
      {msg && (
        <p className={msg.ok ? "text-sm text-grass" : "text-sm text-danger"} role={msg.ok ? "status" : "alert"}>
          {msg.text}
        </p>
      )}
    </div>
  );
}

interface NudgeStatus {
  ready: number;
  waiting: number;
  sent: number;
  turnedOn: number;
  blocked: "paused" | "no-address" | "no-sender" | null;
}
const NUDGE = "/api/admin/emails/reminders-on";
const BLOCKED: Record<NonNullable<NudgeStatus["blocked"]>, string> = {
  paused: "Marketing emails are paused (EMAIL_PROGRAM_PAUSED), so this can't be sent.",
  "no-address": "COMPANY_POSTAL_ADDRESS isn't set, so this can't be sent.",
  "no-sender": "Email isn't set up here, so this can't be sent.",
};
const players = (n: number) => `${n} ${n === 1 ? "player" : "players"}`;

/** The one-off "your reminders are off" email. Two presses, and the second names the number. */
function RemindersOn() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: [NUDGE], queryFn: () => api<NudgeStatus>("GET", NUDGE) });
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  if (q.error) return <p className="text-sm text-danger">Couldn't load the number. {(q.error as Error).message}</p>;
  if (!q.data) return <p className="text-sm text-muted">Counting…</p>;
  const d = q.data;
  async function go() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ sent: number; failed: number; skipped: number }>("POST", NUDGE, { expect: d.ready });
      setMsg({ ok: r.failed === 0, text: `Sent to ${players(r.sent)}.${r.failed ? ` ${r.failed} failed. Try again in 10 minutes.` : ""}` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't send." });
    } finally {
      setBusy(false);
      setConfirming(false);
      qc.invalidateQueries({ queryKey: [NUDGE] });
    }
  }
  const quiet = "h-11 rounded-full bg-surface-2 px-5 text-sm font-semibold text-ink transition-opacity hover:opacity-90 disabled:text-muted";
  return (
    <div className="space-y-3">
      <p className="text-sm leading-relaxed text-muted">
        Asks players who saved a racket when they last restrung it, with one button to their bag. It goes only to players who opted in to emails, have reminders off and never logged a restring. Each player gets it once.
      </p>
      <p>
        <span className="tabular text-3xl font-bold tracking-tight">{fmt(d.ready)}</span> <span className="text-sm text-muted">would get it now</span>
      </p>
      {d.waiting > 0 && <p className="text-sm text-muted">{players(d.waiting)} got another email from us in the last day. Come back tomorrow for them.</p>}
      {d.sent > 0 && (
        <p className="text-sm">
          Sent to {players(d.sent)} so far. {fmt(d.turnedOn)} {d.turnedOn === 1 ? "has" : "have"} reminders on now.
        </p>
      )}
      {d.blocked && <p className="text-sm text-danger">{BLOCKED[d.blocked]}</p>}
      <div className="flex flex-wrap gap-2">
        {confirming ? (
          <>
            <button type="button" onClick={go} disabled={busy} className="h-11 rounded-full bg-brand px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60">
              {busy ? "Sending…" : `Yes, email ${players(d.ready)}`}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={quiet}>
              Don't send
            </button>
          </>
        ) : (
          <>
            <a href="/api/admin/emails/preview/reminders-on" target="_blank" rel="noreferrer" className={`${quiet} inline-flex items-center`}>
              See the email
            </a>
            {d.ready > 0 && !d.blocked && (
              <button type="button" onClick={() => (setMsg(null), setConfirming(true))} className={quiet}>
                Send to {players(d.ready)}…
              </button>
            )}
          </>
        )}
      </div>
      {confirming && <p className="text-sm text-muted">These are real players, and a sent email can't be taken back.</p>}
      {msg && (
        <p className={msg.ok ? "text-sm text-grass" : "text-sm text-danger"} role={msg.ok ? "status" : "alert"}>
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
            className="inline-flex h-11 items-center gap-2 rounded-full bg-surface-2 px-4 text-sm font-semibold hover:bg-line"
          >
            <Download className="size-4" aria-hidden /> Download mailing list (CSV)
          </a>
        }
      />
      <p className="-mt-3 max-w-2xl pb-3 text-sm leading-relaxed text-muted">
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
              { key: "sends", label: "Sent", color: "c5" },
              { key: "unsubscribes", label: "Unsubscribes", color: "c1" },
            ]}
          />
        </Panel>
        <Panel title="Sent by type">
          <BarList rows={tallyRows(d.sendsByCategory)} empty="Nothing sent in this range." />
        </Panel>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="Unsubscribes by list">
          <BarList rows={tallyRows(d.unsubscribesByCategory)} empty="No unsubscribes in this range." />
        </Panel>
        <Panel title="Unsubscribes by route">
          <BarList rows={tallyRows(d.unsubscribesBySource)} empty="No unsubscribes in this range." />
        </Panel>
        <Panel title="Add an unsubscribe">
          <SuppressForm />
        </Panel>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Players with reminders off">
          <RemindersOn />
        </Panel>
        <Panel title="Test emails">
          <SendTests />
        </Panel>
      </div>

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
                  <span className="tabular text-muted">{r.email}</span>
                ),
            },
            { key: "list", header: "List", cell: (r) => <Pill tone={r.category === "all" ? "brand" : "neutral"}>{CATEGORY[r.category] ?? r.category}</Pill> },
            { key: "source", header: "Via", cell: (r) => <span className="text-muted">{r.source ?? "—"}</span>, hideSm: true },
            { key: "at", header: "When", align: "right", cell: (r) => <span className="whitespace-nowrap text-muted">{ago(r.at)}</span> },
          ]}
        />
      </Panel>
    </div>
  );
}
