import * as React from "react";
import { Link, useLocation } from "wouter";
import { ArrowRight, MapPin, Sparkles } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Card, Chip, PageHeader } from "@/components/ui/surface";
import { FREQUENCY_FAQ, TENSION_FAQ, TOOL_STRING_TYPES, lbsToKg, recommendTension, restringFrequency, type TensionInput, type ToolStringType } from "@shared/tools";

/**
 * Free calculators that answer the two questions players search most:
 * what tension, and how often to restring. Same rules as the server's FAQ
 * (shared/tools.ts); each result points on to the full setup or a stringer.
 */
export default function Tools() {
  const [location] = useLocation();
  const tension = location.startsWith("/tools/string-tension");
  return (
    <Page narrow>
      <div className="mb-6 flex flex-wrap gap-2" aria-label="Calculators">
        <ToolLink href="/tools/string-tension" active={tension}>
          Tension calculator
        </ToolLink>
        <ToolLink href="/tools/restring-frequency" active={!tension}>
          Restring calculator
        </ToolLink>
      </div>
      {tension ? <TensionTool /> : <FrequencyTool />}
      <Faq items={tension ? TENSION_FAQ : FREQUENCY_FAQ} />
      <div className="mt-10 grid gap-3 sm:grid-cols-2">
        <Next href="/setup" icon={<Sparkles className="size-5" />} title="Get a full setup" body="String, gauge and tension for your racket, swing and arm." />
        <Next href="/stringers" icon={<MapPin className="size-5" />} title="Book a stringer near you" body="Every stringer nearby, nearest first." />
      </div>
    </Page>
  );
}

function TensionTool() {
  const params = new URLSearchParams(window.location.search);
  const [min, setMin] = React.useState(params.get("min") ?? "50");
  const [max, setMax] = React.useState(params.get("max") ?? "60");
  const [string, setString] = React.useState<ToolStringType>("polyester");
  const [goal, setGoal] = React.useState<TensionInput["goal"]>("balanced");
  const [swing, setSwing] = React.useState<TensionInput["swing"]>("medium");
  const [armPain, setArmPain] = React.useState(false);
  const r = recommendTension({ min: Number(min) || null, max: Number(max) || null, string, goal, swing, armPain });

  return (
    <>
      <PageHeader
        eyebrow="Free tool"
        title={
          <>
            What tension <em className="text-brand">should I use?</em>
          </>
        }
        description="Enter your racket's range (printed inside the throat or on the frame) and how you play. You get a mains and crosses tension, and the reasons why."
      />
      <Card className="space-y-5 p-5 sm:p-6">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Racket range, from (lbs)">
            <Input value={min} onChange={(e) => setMin(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" maxLength={4} />
          </Field>
          <Field label="To (lbs)">
            <Input value={max} onChange={(e) => setMax(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" maxLength={4} />
          </Field>
        </div>
        <Field label="String type">
          <Select value={string} onChange={(e) => setString(e.target.value as ToolStringType)}>
            {TOOL_STRING_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Choice label="I want more" value={goal} onChange={setGoal} options={[["power", "Power"], ["balanced", "Balance"], ["control", "Control"]]} />
        <Choice label="My swing is" value={swing} onChange={setSwing} options={[["slow", "Slow"], ["medium", "Medium"], ["fast", "Fast"]]} />
        <Choice
          label="Arm, elbow or shoulder pain?"
          value={armPain ? "yes" : "no"}
          onChange={(v) => setArmPain(v === "yes")}
          options={[["no", "No"], ["yes", "Yes"]]}
        />
      </Card>

      <Card className="mt-4 p-5 sm:p-6" aria-live="polite">
        <p className="eyebrow">Your tension</p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Result label="Mains" lbs={r.mains} />
          <Result label="Crosses" lbs={r.crosses} />
        </div>
        <ul className="mt-5 space-y-2 text-sm leading-relaxed text-muted">
          {r.reasons.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function FrequencyTool() {
  const [hours, setHours] = React.useState("3");
  const [string, setString] = React.useState<ToolStringType>("polyester");
  const r = restringFrequency({ hoursPerWeek: Number(hours) || 3, string });
  return (
    <>
      <PageHeader
        eyebrow="Free tool"
        title={
          <>
            How often should I <em className="text-brand">restring?</em>
          </>
        }
        description="Strings go dead after a number of hours of play, long before they break. Tell us how much you play and what's in your racket."
      />
      <Card className="space-y-5 p-5 sm:p-6">
        <Field label="Hours of tennis a week">
          <Input value={hours} onChange={(e) => setHours(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" maxLength={4} />
        </Field>
        <Field label="String type">
          <Select value={string} onChange={(e) => setString(e.target.value as ToolStringType)}>
            {TOOL_STRING_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
      </Card>
      <Card className="mt-4 p-5 sm:p-6" aria-live="polite">
        <p className="eyebrow">Restring every</p>
        <p className="display mt-2 text-5xl">
          {r.weeks} week{r.weeks === 1 ? "" : "s"}
        </p>
        <p className="mt-1 text-sm text-muted">
          About {r.perYear} time{r.perYear === 1 ? "" : "s"} a year.
        </p>
        <ul className="mt-5 space-y-2 text-sm leading-relaxed text-muted">
          {r.reasons.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <Button asChild className="mt-5 w-full sm:w-auto">
          <Link href="/signup">
            Remind me when it's time <ArrowRight />
          </Link>
        </Button>
      </Card>
    </>
  );
}

function Choice<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: Array<[T, string]> }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={label}>
        {options.map(([v, l]) => (
          <Chip key={v} selected={value === v} onClick={() => onChange(v)} className="min-h-11" role="radio" aria-checked={value === v}>
            {l}
          </Chip>
        ))}
      </div>
    </div>
  );
}

function Result({ label, lbs }: { label: string; lbs: number }) {
  return (
    <div className="rounded-2xl bg-surface-2/70 px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 whitespace-nowrap font-mono text-2xl font-semibold tabular sm:text-3xl">
        {lbs}
        <span className="ml-1 text-sm font-medium text-muted">lbs</span>
      </p>
      <p className="text-xs text-muted">{lbsToKg(lbs)} kg</p>
    </div>
  );
}

function Faq({ items }: { items: Array<{ q: string; a: string }> }) {
  return (
    <section aria-labelledby="tool-faq" className="mt-12">
      <h2 id="tool-faq" className="display text-3xl sm:text-4xl">
        Questions
      </h2>
      <dl className="mt-5 space-y-5">
        {items.map((x) => (
          <div key={x.q}>
            <dt className="font-semibold">{x.q}</dt>
            <dd className="mt-1 text-[0.9375rem] leading-relaxed text-muted">{x.a}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ToolLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={
        active
          ? "rounded-full border border-ink bg-ink px-4 py-2.5 text-sm font-medium text-bg"
          : "rounded-full border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink hover:border-ink/30"
      }
    >
      {children}
    </Link>
  );
}

function Next({ href, icon, title, body }: { href: string; icon: React.ReactNode; title: string; body: string }) {
  return (
    <Link href={href} className="group block">
      <Card className="flex h-full items-center gap-4 p-4 transition-all duration-300 ease-spring group-hover:shadow-lift">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{title}</p>
          <p className="text-sm text-muted">{body}</p>
        </div>
        <ArrowRight className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Card>
    </Link>
  );
}
