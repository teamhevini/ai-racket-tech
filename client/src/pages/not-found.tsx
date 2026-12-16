import { Link } from "wouter";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-6 text-center">
      <div className="relative mb-8 h-24 w-40" aria-hidden>
        <div className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-ink" />
        <div className="absolute bottom-0 left-[45%] h-6 w-0.5 bg-ink" />
        <span className="absolute left-[62%] top-0 size-7 animate-ball-bounce rounded-full bg-ink" />
      </div>
      <p className="eyebrow">404 · Out</p>
      <h1 className="display mt-2 text-[2.75rem] leading-[1.03] tracking-[-0.035em]">That one's long.</h1>
      <p className="mt-3 text-[1.0625rem] leading-snug text-muted">
        This page doesn't exist. Head back home to find what you need.
      </p>
      <div className="mt-8 flex gap-2.5">
        <Button asChild size="lg">
          <Link href="/">Go home</Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link href="/setup">Get a setup</Link>
        </Button>
      </div>
    </div>
  );
}
