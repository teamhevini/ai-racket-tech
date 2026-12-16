import * as React from "react";
import { Link } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Trans, useTranslation } from "react-i18next";
import { BUSINESS_TYPES, NEEDS, SELF_SERVE, SIZES, type BusinessType, type ContactRequestInput } from "@shared/contact-form";
import { SUPPORT_EMAIL } from "@shared/contact";
import { Shake, SuccessCheck } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Segmented } from "@/components/ui/surface";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api";

/** /contact?type=stringer&need=more_bookings opens the form with those picked. */
function fromLink() {
  const p = new URLSearchParams(window.location.search);
  const type = BUSINESS_TYPES.find((b) => b === p.get("type")) ?? "stringer";
  return { type, need: NEEDS[type].find((n) => n === p.get("need")) ?? NEEDS[type][0] };
}

export function ContactForm() {
  const { t } = useTranslation("contact");
  const { me } = useMe();
  const start = React.useMemo(fromLink, []);
  const [type, setType] = React.useState<BusinessType>(start.type);
  const [need, setNeed] = React.useState(start.need);
  const [size, setSize] = React.useState("");
  const [email, setEmail] = React.useState<string | null>(null);
  const [note, setNote] = React.useState("");
  const [trap, setTrap] = React.useState("");
  const address = email ?? me.email ?? "";
  const send = useMutation({
    mutationFn: () => api("POST", "/api/contact", { businessType: type, need, size, email: address, note, company_site: trap } satisfies ContactRequestInput),
  });
  const done = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    if (send.isSuccess) done.current?.focus();
  }, [send.isSuccess]);
  const self = SELF_SERVE[need];

  if (send.isSuccess) {
    return (
      <section className="mt-4 rounded-3xl bg-surface p-5 sm:p-8">
        <SuccessCheck className="size-16" />
        <h2 ref={done} tabIndex={-1} className="display mt-3 text-4xl leading-tight outline-none">
          {t("sent.title")}
        </h2>
        <p className="mt-2 text-muted">{t("sent.body", { email: address })}</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          {self && (
            <Button asChild size="lg">
              <Link href={self}>{t(`self.${need}`)}</Link>
            </Button>
          )}
          <Button variant="secondary" size="lg" onClick={() => send.reset()}>
            {t("sent.again")}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <Shake when={send.error}>
      <form
        className="mt-4 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          send.mutate();
        }}
      >
        <Segmented
          label={t("type")}
          value={type}
          onChange={(v) => {
            setType(v);
            setNeed(NEEDS[v][0]);
            setSize("");
          }}
          className="w-full !bg-surface [&>button]:min-h-11 [&>button]:px-2"
          options={BUSINESS_TYPES.map((b) => ({ value: b, label: t(`types.${b}`) }))}
        />
        <Field label={t("need")}>
          <Select className="bg-surface" value={need} onChange={(e) => setNeed(e.target.value)}>
            {NEEDS[type].map((n) => (
              <option key={n} value={n}>
                {t(`needs.${n}`)}
              </option>
            ))}
          </Select>
        </Field>
        {self && (
          <p className="!mt-2 px-1 text-[0.9375rem] text-muted">
            {t("selfHint")}{" "}
            <Link href={self} className="font-medium text-ink underline underline-offset-4">
              {t(`self.${need}`)}
            </Link>
          </p>
        )}
        <Field label={t(`size.${type}`)}>
          <Select className="bg-surface" value={size} onChange={(e) => setSize(e.target.value)} required>
            <option value="" disabled>
              {t("pick")}
            </option>
            {SIZES[type].map((s) => (
              <option key={s} value={s}>
                {t(`sizes.${s}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("email")}>
          <Input className="bg-surface" type="email" inputMode="email" autoComplete="email" required value={address} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" maxLength={200} />
        </Field>
        <Field label={t("note")} optional>
          <Textarea className="bg-surface" value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} />
        </Field>
        {/* Left empty by people; bots fill it in. */}
        <input type="text" name="company_site" tabIndex={-1} autoComplete="off" aria-hidden value={trap} onChange={(e) => setTrap(e.target.value)} className="absolute -left-[9999px] size-px" />
        {send.isError && (
          <p role="alert" className="reveal px-1 text-[0.9375rem] text-danger">
            {send.error instanceof Error ? send.error.message : t("failed")}
          </p>
        )}
        <div>
          <p className="mb-2 px-1 text-[0.9375rem] text-muted">{t("promise")}</p>
          <Button type="submit" size="lg" className="w-full" loading={send.isPending}>
            {t("send")}
          </Button>
        </div>
        <p className="px-1 text-[0.9375rem] text-muted">
          <Trans t={t} i18nKey="other" values={{ email: SUPPORT_EMAIL }} components={{ mail: <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-ink underline underline-offset-4" /> }} />
        </p>
      </form>
    </Shake>
  );
}
