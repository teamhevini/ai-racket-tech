import * as React from "react";
import { Link, Route, Switch, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Moon, ShieldCheck, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Mark } from "@/components/Logo";
import { useMe } from "@/hooks/use-me";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";
import { CC, useCcHref } from "./lib";
import { RangePicker } from "./ui";

const Home = React.lazy(() => import("./sections/Home"));
const Visitors = React.lazy(() => import("./sections/Visitors"));
const Customers = React.lazy(() => import("./sections/Customers"));
const CustomerDetail = React.lazy(() => import("./sections/CustomerDetail"));
const Markets = React.lazy(() => import("./sections/Markets"));
const Revenue = React.lazy(() => import("./sections/Revenue"));
const Engagement = React.lazy(() => import("./sections/Engagement"));
const Email = React.lazy(() => import("./sections/Email"));
const Investors = React.lazy(() => import("./sections/Investors"));
const Setup = React.lazy(() => import("./sections/Setup"));

interface NavItem {
  href: string;
  label: string;
  /** Pages with their own fixed window hide the range picker. */
  ranged: boolean;
}

const NAV: NavItem[] = [
  { href: CC, label: "Home", ranged: true },
  { href: `${CC}/visitors`, label: "Visitors", ranged: true },
  { href: `${CC}/customers`, label: "Customers", ranged: true },
  { href: `${CC}/markets`, label: "Markets", ranged: true },
  { href: `${CC}/revenue`, label: "Revenue", ranged: true },
  { href: `${CC}/engagement`, label: "Engagement", ranged: true },
  { href: `${CC}/email`, label: "Email", ranged: true },
  { href: `${CC}/investors`, label: "Investors", ranged: false },
  { href: `${CC}/setup`, label: "Setup", ranged: false },
];

const isActive = (href: string, loc: string) => (href === CC ? loc === CC || loc === `${CC}/` : loc === href || loc.startsWith(`${href}/`));

interface Meta {
  environment: "production" | "preview" | "development";
  demoData: boolean;
  stripe: "live" | "test" | "off";
  email: boolean;
  generatedAt: string;
}

function EnvBadges({ meta, className }: { meta?: Meta; className?: string }) {
  if (!meta) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 text-sm text-muted", className)}>
      {meta.environment !== "production" && <span>{meta.environment === "preview" ? "PREVIEW" : "DEV"}</span>}
      {meta.demoData && <span>DEMO DATA</span>}
      {meta.stripe !== "live" && <span>{meta.stripe === "test" ? "STRIPE TEST" : "STRIPE OFF"}</span>}
    </div>
  );
}

function ThemeButton() {
  const { theme, toggle } = useTheme();
  return (
    <Button variant="ghost" size="icon" className="text-sm lg:w-auto lg:px-3" onClick={toggle} aria-label={theme === "dark" ? "Switch to day session" : "Switch to night session"}>
      {theme === "dark" ? <Sun strokeWidth={1.75} /> : <Moon strokeWidth={1.75} />}
      <span className="hidden lg:inline">{theme === "dark" ? "Day session" : "Night session"}</span>
    </Button>
  );
}

/** One bar on every screen size: where you are, then the sections in a row that scrolls on phones. */
function TopBar({ meta, showRange }: { meta?: Meta; showRange: boolean }) {
  const [loc] = useLocation();
  const href = useCcHref();
  const strip = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = strip.current;
    const on = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [loc]);
  return (
    <header className="cc-noprint sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur-xl" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-2 pl-1 pr-2 sm:px-3 lg:px-5">
        <Link href="/" aria-label="Back to 10IS" className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full text-sm font-medium hover:bg-surface-2 lg:px-3">
          <ArrowLeft className="size-5" strokeWidth={1.75} />
          <span className="hidden lg:inline">Back to 10IS</span>
        </Link>
        <Mark className="size-7 shrink-0" />
        <p className="hidden text-[1.0625rem] font-semibold lg:block">10IS</p>
        <p className="whitespace-nowrap text-[0.9375rem] font-semibold lg:text-[1.0625rem] lg:font-normal lg:text-muted">Command center</p>
        <EnvBadges meta={meta} className="ml-3 hidden md:flex" />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {meta && meta.environment !== "production" && (
            <span className="whitespace-nowrap text-xs text-muted md:hidden">
              {meta.environment === "preview" ? "PREVIEW" : "DEV"}
              {meta.demoData ? " · DEMO" : ""}
            </span>
          )}
          {showRange && <RangePicker className="hidden lg:flex" />}
          <ThemeButton />
        </div>
      </div>
      <nav ref={strip} className="relative mx-auto flex max-w-[1400px] gap-1 overflow-x-auto px-3 pb-2 scrollbar-none sm:px-4 lg:px-6" aria-label="Sections">
        {NAV.map((n) => {
          const active = isActive(n.href, loc);
          return (
            <Link
              key={n.href}
              href={n.ranged ? href(n.href) : n.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 shrink-0 items-center rounded-full px-4 text-[0.9375rem] font-medium transition-colors",
                active ? "bg-ink text-bg" : "text-muted hover:text-ink",
              )}
            >
              {n.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}

function Gate({ children }: { children: React.ReactNode }) {
  const { me, loading, signedIn } = useMe();
  if (loading)
    return (
      <div className="grid min-h-dvh place-items-center bg-bg">
        <span className="size-6 animate-ball-bounce rounded-full bg-ink" />
      </div>
    );
  if (!signedIn || !me.isAdmin) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg px-6">
        <div className="max-w-sm text-center">
          <ShieldCheck className="mx-auto size-8" strokeWidth={1.75} aria-hidden />
          <h1 className="display mt-4 text-[2.125rem] leading-[1.1]">Command center</h1>
          <p className="mt-2 text-[1.0625rem] leading-snug text-muted">
            {signedIn ? "This area is for the 10IS team. Your account doesn't have access." : "Private to the 10IS team. Log in with your admin account."}
          </p>
          <div className="mt-6 flex justify-center gap-2">
            {!signedIn && (
              <Button asChild>
                <Link href={`/login?next=${encodeURIComponent("/admin")}`}>Log in</Link>
              </Button>
            )}
            <Button asChild variant="secondary">
              <Link href="/">Back to 10IS</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

function Fallback() {
  return (
    <div className="space-y-3" aria-busy="true">
      <div className="skeleton h-10 w-56 rounded-lg" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton h-[8.5rem] rounded-3xl" />
        ))}
      </div>
    </div>
  );
}

export default function AdminApp() {
  const [loc] = useLocation();
  const { me } = useMe();
  const meta = useQuery<Meta>({ queryKey: ["/api/admin/cc/meta"], enabled: me.isAdmin, staleTime: 60_000 });
  const current = NAV.find((n) => isActive(n.href, loc)) ?? NAV[0];
  const showRange = current.ranged;

  React.useEffect(() => {
    document.title = `${current.label} · 10IS Command center`;
    window.scrollTo({ top: 0 });
  }, [current.label]);

  return (
    <Gate>
      <div className="min-h-dvh bg-bg">
        <TopBar meta={meta.data} showRange={showRange} />
        {showRange && (
          <div className="cc-noprint px-3 pt-4 sm:px-4 lg:hidden">
            <RangePicker className="justify-between sm:justify-start" />
          </div>
        )}
          <main className="cc-print-full mx-auto max-w-[1400px] px-3 pb-20 pt-5 sm:px-4 lg:px-6 lg:pt-8" id="main">
            <React.Suspense fallback={<Fallback />}>
              <Switch>
                <Route path={CC} component={Home} />
                <Route path={`${CC}/visitors`} component={Visitors} />
                <Route path={`${CC}/customers`} component={Customers} />
                <Route path={`${CC}/customers/:id`} component={CustomerDetail} />
                <Route path={`${CC}/markets`} component={Markets} />
                <Route path={`${CC}/revenue`} component={Revenue} />
                <Route path={`${CC}/engagement`} component={Engagement} />
                <Route path={`${CC}/email`} component={Email} />
                <Route path={`${CC}/investors`} component={Investors} />
                <Route path={`${CC}/setup`} component={Setup} />
                <Route component={Home} />
              </Switch>
            </React.Suspense>
          </main>
      </div>
    </Gate>
  );
}
