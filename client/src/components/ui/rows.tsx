import * as React from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** A calm list: one card, a hairline between rows. */
export function Rows({ children, className }: { children: React.ReactNode; className?: string }) {
  return <ul className={cn("divide-y divide-line overflow-hidden rounded-3xl bg-surface", className)}>{children}</ul>;
}

/** A row that opens to show the rest. Native <details>, so it works with a keyboard and with find-in-page. */
export function MoreRow({ icon, title, note, end, children }: { icon?: React.ReactNode; title: string; note?: string; end?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li>
      <details className="group">
        <summary className="flex min-h-[4.25rem] cursor-pointer list-none items-center gap-3.5 px-4 py-3 transition-colors hover:bg-surface-2/60 sm:px-5 [&::-webkit-details-marker]:hidden">
          {icon && <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2 [&_svg]:size-5">{icon}</span>}
          <span className="min-w-0 flex-1">
            <span className="block text-[1.0625rem] font-medium leading-snug">{title}</span>
            {note && <span className="block text-[0.9375rem] leading-snug text-muted">{note}</span>}
          </span>
          {end}
          <ChevronDown className="size-5 shrink-0 text-muted transition-transform duration-300 ease-ios group-open:rotate-180" aria-hidden />
        </summary>
        <div className={cn("px-4 pb-5 sm:px-5", icon && "pl-[4.375rem] sm:pl-[4.625rem]")}>{children}</div>
      </details>
    </li>
  );
}

export function CheckRow({ title, body }: { title: string; body: string }) {
  return (
    <li className="flex gap-3.5 px-4 py-3.5 sm:px-5">
      <Check className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} aria-hidden />
      <span>
        <span className="block text-[1.0625rem] font-medium leading-snug">{title}</span>
        <span className="block text-[0.9375rem] leading-snug text-muted">{body}</span>
      </span>
    </li>
  );
}

export function Ticks({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5 text-[0.9375rem]">
      {items.map((x) => (
        <li key={x} className="flex gap-2">
          <Check className="mt-1 size-4 shrink-0 text-muted" aria-hidden />
          {x}
        </li>
      ))}
    </ul>
  );
}
