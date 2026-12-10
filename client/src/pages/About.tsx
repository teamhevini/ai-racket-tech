import { Link } from "wouter";
import { ArrowRight, Mail as MailIcon } from "lucide-react";
import { Page } from "@/components/Layout";
import { Mark } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/surface";
import { SUPPORT_EMAIL } from "@shared/contact";
import { proseClass } from "@/components/ui/prose";

export default function About() {
  return (
    <Page narrow className="pb-16">
      <div className="flex flex-col items-center text-center">
        <Mark className="size-16" />
        <p className="eyebrow mt-6">About 10IS</p>
        <h1 className="display mt-3 text-5xl leading-[1.02] sm:text-6xl">
          The right strings, and a stringer <em className="text-brand">close by</em>.
        </h1>
        <p className="mt-5 max-w-lg text-[0.9375rem] leading-relaxed text-muted">
          10IS is a tennis app by Hevini Sporting: string setups tuned to your racket and arm, restring reminders, and stringers near you.
        </p>
      </div>

      <article className={`${proseClass} mt-12`}>
        <h2>How 10IS works</h2>
        <p>
          You answer 11 questions about your racket, your game and any arm, wrist or shoulder trouble. The AI technician picks a string,
          gauge and tension for that frame and explains each choice. It knows the specs of 140+ rackets, and if your arm hurts or your
          frame is stiff, it won't put a stiff poly in it.
        </p>
        <p>
          After that, 10IS keeps the record. Logging a restring takes about ten seconds, and each racket in your bag keeps its strings,
          tension, price and how they played. A poly lasts about 20 hours of play and softer strings about 40, so 10IS works out from how
          often you play when each racket is due and reminds you by email or in your calendar.
        </p>
        <p>When it's time, the stringer finder lists the stringers near you, nearest first, and the ones on 10IS take bookings online.</p>

        <h2>Why strings</h2>
        <p>
          The same racket plays differently with a different string or tension. A stiff poly in a stiff frame is also hard on a sore
          arm, which is why arm history is one of the first questions we ask.
        </p>

        <h2>Hevini Sporting</h2>
        <p>
          10IS is built and run by Hevini Sporting, which sells tennis clothing and rackets at hevini.com. If you have feedback or a
          question, write to us.
        </p>
      </article>

      <Card className="mt-10 flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="display text-2xl">Get in touch</h2>
          <p className="mt-1 text-sm text-muted">Questions, feedback, or partnership enquiries.</p>
        </div>
        <Button asChild variant="secondary">
          <a href={`mailto:${SUPPORT_EMAIL}`}>
            <MailIcon /> {SUPPORT_EMAIL}
          </a>
        </Button>
      </Card>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Button asChild size="lg">
          <Link href="/setup">
            Get your recommendation <ArrowRight />
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/pricing">See pricing</Link>
        </Button>
      </div>
    </Page>
  );
}
