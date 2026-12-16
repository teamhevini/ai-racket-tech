import * as React from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Mark } from "@/components/Logo";
import { Shake } from "@/components/motion";
import { api } from "@/lib/api";
import type { Me } from "@/lib/types";
import { useRefreshMe } from "@/hooks/use-me";
import { useTranslation } from "react-i18next";

/** Only allow same-site relative redirects. */
export function safeNext(search: string, fallback = "/") {
  const next = new URLSearchParams(search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : fallback;
}

const AFTER_RESET = "10is-after-reset";

/** The reset link opens from an email, often in a new tab, so where they were going waits here for an hour. */
export function rememberNext(search: string) {
  try {
    const next = safeNext(search, "");
    if (next) localStorage.setItem(AFTER_RESET, JSON.stringify({ next, at: Date.now() }));
    else localStorage.removeItem(AFTER_RESET);
  } catch {
    /* private mode */
  }
}

export function takeNext(fallback: string) {
  try {
    const kept = JSON.parse(localStorage.getItem(AFTER_RESET) ?? "null") as { next?: unknown; at?: unknown } | null;
    localStorage.removeItem(AFTER_RESET);
    if (typeof kept?.next !== "string" || typeof kept.at !== "number" || Date.now() - kept.at > 60 * 60_000) return fallback;
    return safeNext(`?next=${encodeURIComponent(kept.next)}`, fallback);
  } catch {
    return fallback;
  }
}

export function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = React.useState(false);
  const { t } = useTranslation("auth");
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="pr-12" />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-ink"
        aria-label={show ? t("field.hidePassword") : t("field.showPassword")}
      >
        {show ? <EyeOff className="size-5" strokeWidth={1.75} /> : <Eye className="size-5" strokeWidth={1.75} />}
      </button>
    </div>
  );
}

/** Sign-in pages: a large title, then the form straight on the page. Inputs turn white so they stand out without a card. */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col px-4 pb-10 pt-6 sm:min-h-[78vh] sm:justify-center">
      <div className="mb-8 text-center">
        <Mark className="mx-auto mb-4 size-12" />
        <h1 className="display text-[2.125rem] leading-[1.1] sm:text-5xl">{title}</h1>
        <p className="mt-2 text-[1.0625rem] leading-snug text-muted">{subtitle}</p>
      </div>
      <div className="[&_input:not([type=checkbox])]:bg-surface [&_select]:bg-surface">{children}</div>
      <p className="mt-4 text-center text-[0.9375rem] text-muted">{footer}</p>
    </div>
  );
}

export default function Login() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const refreshMe = useRefreshMe();
  const next = safeNext(search);
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const { t } = useTranslation("auth");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const me = await api<Me>("POST", "/api/auth/login", { email, password });
      await refreshMe(me);
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("login.failed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title={t("login.title")}
      subtitle={t("login.subtitle")}
      footer={
        <>
          {t("login.new")}{" "}
          <Link href={`/signup${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="inline-flex min-h-11 items-center font-semibold text-ink underline-offset-4 hover:underline">
            {t("login.create")}
          </Link>
        </>
      }
    >
      <Shake when={error}>
        <form onSubmit={submit} className="space-y-5" noValidate>
          <Field label={t("field.email")}>
            <Input type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("field.emailPlaceholder")} required autoFocus />
          </Field>
          <Field label={t("field.password")}>
            <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          <p className="!-mb-1 !mt-0 text-right text-[0.9375rem]">
            <Link href={`/forgot-password${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="inline-flex min-h-11 items-center font-medium text-ink underline-offset-4 hover:underline">
              {t("login.forgot")}
            </Link>
          </p>
          {error && (
            <p className="text-[0.9375rem] leading-snug text-danger" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" loading={loading}>
            {t("login.submit")}
          </Button>
        </form>
      </Shake>
    </AuthShell>
  );
}
