import * as React from "react";
import { Link, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { api } from "@/lib/api";
import { Shake, SuccessCheck } from "@/components/motion";
import { AuthShell } from "./Login";
import { rememberNext } from "@/lib/safe-next";

export default function ForgotPassword() {
  const search = useSearch();
  const [email, setEmail] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [sent, setSent] = React.useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid email address.");
    setLoading(true);
    try {
      const res = await api<{ message: string }>("POST", "/api/auth/forgot", { email });
      rememberNext(search);
      setSent(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the link.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Reset password"
      subtitle="We'll email you a link to choose a new one. No password yet? This sets one."
      footer={
        <>
          Remembered it?{" "}
          <Link href={`/login${search ? `?${search}` : ""}`} className="inline-flex min-h-11 items-center font-semibold text-ink underline-offset-4 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      {sent ? (
        <div className="space-y-4 text-center" role="status" aria-live="polite">
          <SuccessCheck className="mx-auto mb-6 size-20" />
          <p className="text-[1.0625rem] leading-relaxed">{sent}</p>
          <p className="text-[0.9375rem] leading-snug text-muted">Check your spam folder if it isn't there in a few minutes.</p>
          <Button type="button" variant="secondary" size="lg" className="w-full" onClick={() => setSent(null)}>
            Use a different email
          </Button>
        </div>
      ) : (
        <Shake when={error}>
        <form onSubmit={submit} className="space-y-5" noValidate>
            <Field label="Email">
              <Input type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required autoFocus />
            </Field>
            {error && (
              <p className="text-[0.9375rem] leading-snug text-danger" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" size="lg" className="w-full" loading={loading}>
              Email me a link
            </Button>
          </form>
      </Shake>
      )}
    </AuthShell>
  );
}
