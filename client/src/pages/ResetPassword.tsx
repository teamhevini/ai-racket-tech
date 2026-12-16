import * as React from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/api";
import type { Me } from "@/lib/types";
import { useRefreshMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";
import { Shake } from "@/components/motion";
import { AuthShell, PasswordInput } from "./Login";
import { takeNext } from "@/lib/safe-next";

export default function ResetPassword() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const refreshMe = useRefreshMe();
  const token = new URLSearchParams(search).get("token") ?? "";
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const longEnough = password.length >= 8;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!longEnough) return setError("Use at least 8 characters for your password.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setLoading(true);
    try {
      const me = await api<Me>("POST", "/api/auth/reset", { token, password });
      await refreshMe(me);
      navigate(takeNext("/bag"), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reset your password.");
    } finally {
      setLoading(false);
    }
  }

  const footer = (
    <>
      Link not working?{" "}
      <Link href="/forgot-password?again=1" className="inline-flex min-h-11 items-center font-semibold text-ink underline-offset-4 hover:underline">
        Request a new one
      </Link>
    </>
  );

  if (!token) {
    return (
      <AuthShell title="Reset password" subtitle="This page needs the link from your reset email." footer={footer}>
        <Button asChild size="lg" className="w-full">
          <Link href="/forgot-password?again=1">Email me a link</Link>
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="New password" subtitle="Choose a password you'll use to log in on any device." footer={footer}>
      <Shake when={error}>
        <form onSubmit={submit} className="space-y-5" noValidate>
          <Field
            label="New password"
            hint={
              <span className={cn("inline-flex items-center gap-1 transition-colors", longEnough && "font-medium text-ink")}>
                <Check className="size-3.5" /> At least 8 characters
              </span>
            }
          >
            <PasswordInput autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoFocus />
          </Field>
          <Field label="Confirm password">
            <PasswordInput autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} />
          </Field>
          {error && (
            <p className="text-[0.9375rem] leading-snug text-danger" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" loading={loading}>
            Save and log in
          </Button>
        </form>
      </Shake>
    </AuthShell>
  );
}
