import * as React from "react";
import { Link, useSearch } from "wouter";
import { Check, MailX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { Rows } from "@/components/ui/rows";
import { WaitDots } from "@/components/DotRing";
import { AuthShell } from "./Login";

type Category = "marketing" | "reminders" | "all";
interface Status {
  email: string;
  hasAccount: boolean;
  unsubscribedAll: boolean;
  /** Turning mail back on from the link only works as an undo, soon after unsubscribing. */
  canResubscribe: { marketing: boolean; reminders: boolean };
  /** Proof that this page just unsubscribed them; sent back to undo it. */
  undo?: string;
  categories: { marketing: boolean; reminders: boolean };
}

const LABEL: Record<Category, string> = {
  marketing: "Product news",
  reminders: "Restring reminders",
  all: "All 10IS email",
};
const DESC: Record<Exclude<Category, "all">, string> = {
  marketing: "Occasional news about new 10IS features.",
  reminders: "An email when a racket in your bag is due a restring.",
};

export default function Unsubscribe() {
  const search = useSearch();
  const params = new URLSearchParams(search);
  const token = params.get("token") ?? "";
  const from = params.get("c") as Category | null;
  const [status, setStatus] = React.useState<Status | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<{ category: Category; subscribed: boolean } | null>(null);

  React.useEffect(() => {
    if (!token) return setError("This page needs the unsubscribe link from a 10IS email.");
    api<Status>("GET", `/api/email/unsubscribe?token=${encodeURIComponent(token)}`)
      .then(setStatus)
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load your email settings."));
  }, [token]);

  async function change(category: Category, subscribe: boolean) {
    setBusy(`${category}:${subscribe}`);
    setError(null);
    try {
      const next = await api<Status>("POST", subscribe ? "/api/email/resubscribe" : "/api/email/unsubscribe", { token, category, undo: status?.undo });
      setStatus(next);
      setDone({ category, subscribed: subscribe });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't update your settings.");
    } finally {
      setBusy(null);
    }
  }

  const rows: Array<Exclude<Category, "all">> = status?.hasAccount ? ["marketing", "reminders"] : ["marketing"];
  // Put the list the email came from first.
  if (from === "reminders" && rows.length > 1) rows.reverse();

  return (
    <AuthShell
      title="Email settings"
      subtitle={status ? `For ${status.email}` : "Choose what 10IS sends you."}
      footer={
        status?.hasAccount ? (
          <>
            Signed in?{" "}
            <Link href="/account?tab=notifications" className="inline-flex min-h-11 items-center font-semibold text-ink underline-offset-4 hover:underline">
              Manage email in your account
            </Link>
          </>
        ) : (
          <>
            Questions?{" "}
            <Link href="/privacy" className="inline-flex min-h-11 items-center font-semibold text-ink underline-offset-4 hover:underline">
              Privacy Policy
            </Link>
          </>
        )
      }
    >
      {error && (
        <p className="mb-4 text-[1.0625rem] leading-snug text-danger" role="alert">
          {error}
        </p>
      )}
      {!status && !error && (
        <div className="grid min-h-24 place-items-center" aria-busy="true" aria-label="Loading">
          <WaitDots />
        </div>
      )}
      {status && (
        <div className="space-y-4">
          {done && (
            <div className="reveal flex items-start gap-3 text-[0.9375rem] leading-snug" role="status" aria-live="polite">
              {done.subscribed ? <Check className="size-5 shrink-0" strokeWidth={1.75} aria-hidden /> : <MailX className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />}
              <span>
                {done.subscribed
                  ? `You're subscribed to ${LABEL[done.category].toLowerCase()} again.`
                  : done.category === "all"
                    ? "Done. 10IS won't email you again, apart from messages you ask for (like a password reset)."
                    : `Done. No more ${LABEL[done.category].toLowerCase()}.`}
              </span>
            </div>
          )}

          <Rows>
            {rows.map((c) => {
              const on = status.categories[c];
              return (
                <li key={c} className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="text-[1.0625rem] font-medium leading-snug">{LABEL[c]}</p>
                    <p className="text-sm leading-snug text-muted">
                      {on
                        ? DESC[c]
                        : status.canResubscribe[c]
                          ? "You're not getting these."
                          : status.hasAccount
                            ? "You're not getting these. Sign in to turn them back on."
                            : "You're not getting these. Email hello@10is.app to turn them back on."}
                    </p>
                  </div>
                  {!on && !status.canResubscribe[c] ? (
                    <span className="shrink-0 text-sm text-muted">Off</span>
                  ) : (
                    <Button
                      type="button"
                      className="shrink-0 px-4 text-sm"
                      variant="secondary"
                      loading={busy === `${c}:${!on}`}
                      disabled={!!busy}
                      onClick={() => change(c, !on)}
                      aria-label={on ? `Unsubscribe from ${LABEL[c].toLowerCase()}` : `Resubscribe to ${LABEL[c].toLowerCase()}`}
                    >
                      {on ? "Unsubscribe" : "Resubscribe"}
                    </Button>
                  )}
                </li>
              );
            })}
          </Rows>

          {status.unsubscribedAll ? (
            <p className="text-center text-sm text-muted">You've unsubscribed from all 10IS email.</p>
          ) : (
            <Button type="button" size="lg" className="w-full" loading={busy === "all:false"} disabled={!!busy} onClick={() => change("all", false)}>
              Unsubscribe from all email
            </Button>
          )}
        </div>
      )}
    </AuthShell>
  );
}
