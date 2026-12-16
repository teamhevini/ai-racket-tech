import * as React from "react";
import { Link, useLocation } from "wouter";
import { ArrowRight, ExternalLink, MapPin, Sparkles } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { OpenArrow, PopNumber } from "@/components/motion";
import { Field, Input, Select } from "@/components/ui/field";
import { Rows } from "@/components/ui/rows";
import { Card, Chip, PageHeader } from "@/components/ui/surface";
import { cn } from "@/lib/utils";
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
      <nav className="mb-8 flex rounded-full bg-surface-2 p-1 sm:inline-flex" aria-label="Calculators">
        <ToolLink href="/tools/string-tension" active={tension}>
          Tension calculator
        </ToolLink>
        <ToolLink href="/tools/restring-frequency" active={!tension}>
          Restring calculator
        </ToolLink>
      </nav>
      {tension ? <TensionTool /> : <FrequencyTool />}
      <Faq items={tension ? TENSION_FAQ : FREQUENCY_FAQ} />
      <Rows className="mt-12">
        <LinkRow href="/setup" icon={<Sparkles strokeWidth={1.75} />} title="Get a full setup" note="String, gauge and tension for your racket, swing and arm." />
        <LinkRow href="/stringers" icon={<MapPin strokeWidth={1.75} />} title="Book a stringer near you" note="Every stringer nearby, nearest first." />
      </Rows>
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
            What tension <em>should I use?</em>
          </>
        }
        description="Enter your racket's range (printed inside the throat or on the frame) and how you play. You get a mains and crosses tension, and the reasons why."
      />
      <div>
        <Hero label="Your tension">
          <div className="grid grid-cols-2 divide-x divide-line">
            <Result label="Mains" lbs={r.mains} />
            <Result label="Crosses" lbs={r.crosses} className="pl-5" />
          </div>
        </Hero>
        <Card className="space-y-6 p-5 sm:p-6">
          <div className="grid grid-cols-2 items-end gap-3">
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
        <Reasons items={r.reasons} />
      </div>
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
            How often should I <em>restring?</em>
          </>
        }
        description="Strings go dead after a number of hours of play, long before they break. Tell us how much you play and what's in your racket."
      />
      <div>
        <Hero label="Restring every">
          <p className="display mt-1 text-[3.5rem] leading-none tracking-[-0.045em] sm:text-[4.5rem]">
            <PopNumber value={r.weeks} /> <span className="text-[1.75rem] tracking-[-0.02em]">week{r.weeks === 1 ? "" : "s"}</span>
          </p>
          <p className="mt-2 text-[0.9375rem] text-muted">
            About {r.perYear} time{r.perYear === 1 ? "" : "s"} a year.
          </p>
        </Hero>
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
        <Reasons items={r.reasons} />
      </div>
      <Button asChild size="lg" className="mt-6 w-full sm:w-auto">
        <Link href="/signup">
          Remind me when it's time <ArrowRight />
        </Link>
      </Button>
    </>
  );
}

function Choice<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: Array<[T, string]> }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <div className={cn("grid gap-2", options.length === 2 ? "grid-cols-2" : "grid-cols-3")} role="group" aria-label={label}>
        {options.map(([v, l]) => (
          <Chip key={v} selected={value === v} onClick={() => onChange(v)} className="min-h-11">
            {l}
          </Chip>
        ))}
      </div>
    </div>
  );
}

/** The answer, kept in view while you change the questions below it. */
function Hero({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="sticky top-14 z-10 -mx-4 bg-bg px-4 pb-3 pt-2 sm:-mx-6 sm:px-6">
      <Card className="p-5 sm:p-6" aria-live="polite">
        <p className="eyebrow">{label}</p>
        {children}
      </Card>
    </div>
  );
}

function Reasons({ items }: { items: string[] }) {
  return (
    <ul aria-live="polite" className="mt-5 space-y-2  text-[0.9375rem] leading-relaxed text-muted">
      {items.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ul>
  );
}

function Result({ label, lbs, className }: { label: string; lbs: number; className?: string }) {
  return (
    <div className={cn("mt-1", className)}>
      <p className="display whitespace-nowrap text-[3.5rem] leading-none tracking-[-0.045em] sm:text-[4.5rem]">
        <PopNumber value={lbs} />
        <span className="ml-1 text-base font-medium tracking-normal text-muted">lbs</span>
      </p>
      <p className="mt-2 text-[0.9375rem] text-muted">
        <span className="font-medium text-ink">{label}</span> {lbsToKg(lbs)} kg
      </p>
    </div>
  );
}

/** Questions and answers, all open, as one list. */
export function Faq({ items, id = "tool-faq", className }: { items: Array<{ q: string; a: string }>; id?: string; className?: string }) {
  return (
    <section aria-labelledby={id} className={cn("mt-12", className)}>
      <h2 id={id} className="display mb-4  text-[1.375rem] leading-tight sm:text-3xl">
        Questions
      </h2>
      <dl className="divide-y divide-line rounded-3xl bg-surface">
        {items.map((x) => (
          <div key={x.q} className="px-4 py-4 sm:px-5">
            <dt className="text-[1.0625rem] font-semibold leading-snug">{x.q}</dt>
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
      className={cn(
        "grid min-h-11 flex-1 place-items-center whitespace-nowrap rounded-full px-4 text-[0.9375rem] font-medium transition-colors duration-200",
        active ? "bg-ink text-bg" : "text-muted hover:text-ink",
      )}
    >
      {children}
    </Link>
  );
}

/** A row in a list that goes somewhere else. Used at the end of catalog and tool pages. */
export function LinkRow({ href, icon, title, note, external, onClick }: { href: string; icon?: React.ReactNode; title: React.ReactNode; note?: React.ReactNode; external?: boolean; onClick?: () => void }) {
  const inner = (
    <>
      {icon && (
        <span className="grid size-6 shrink-0 place-items-center [&_svg]:size-[1.375rem]" aria-hidden>
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[1.0625rem] font-medium leading-snug">{title}</span>
        {note && <span className="mt-0.5 block text-[0.9375rem] leading-snug text-muted">{note}</span>}
      </span>
      {external ? <ExternalLink className="size-4 shrink-0 text-muted" aria-hidden /> : <OpenArrow className="text-muted" />}
    </>
  );
  const row = "flex min-h-[3.75rem] items-center gap-3.5 px-4 py-3 transition-colors hover:bg-surface-2/60 sm:px-5";
  return (
    <li>
      {external ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={row}>
          {inner}
        </a>
      ) : (
        <Link href={href} onClick={onClick} className={row}>
          {inner}
        </Link>
      )}
    </li>
  );
}
