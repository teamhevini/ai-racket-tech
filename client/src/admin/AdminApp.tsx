import * as React from "react";
import { Link, Route, Switch, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  DollarSign,
  LayoutDashboard,
  LogIn,
  Mail,
  MapPinned,
  Moon,
  Settings2,
  ShieldCheck,
  Sun,
  TrendingUp,
  Users,
} from "lucide-react";
import { Mark } from "@/components/Logo";
import { useMe } from "@/hooks/use-me";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";
import { CC, useCcHref } from "./lib";
import { Pill, RangePicker } from "./ui";

const Home = React.lazy(() => import("./sections/Home"));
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
  icon: React.ComponentType<{ className?: string }>;
  /** Pages with their own fixed window hide the range picker. */
  ranged: boolean;
}

const NAV: NavItem[] = [
  { href: CC, label: "Home", icon: LayoutDashboard, ranged: true },
  { href: `${CC}/customers`, label: "Customers", icon: Users, ranged: true },
  { href: `${CC}/markets`, label: "Markets", icon: MapPinned, ranged: true },
  { href: `${CC}/revenue`, label: "Revenue", icon: DollarSign, ranged: true },
  { href: `${CC}/engagement`, label: "Engagement", icon: Activity, ranged: true },
  { href: `${CC}/email`, label: "Email", icon: Mail, ranged: true },
  { href: `${CC}/investors`, label: "Investors", icon: TrendingUp, ranged: false },
  { href: `${CC}/setup`, label: "Setup", icon: Settings2, ranged: false },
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
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {meta.environment !== "production" && <Pill tone="ball">{meta.environment === "preview" ? "PREVIEW" : "DEV"}</Pill>}
      {meta.demoData && <Pill tone="clay">DEMO DATA</Pill>}
      {meta.stripe !== "live" && <Pill tone="neutral">{meta.stripe === "test" ? "STRIPE TEST" : "STRIPE OFF"}</Pill>}
    </div>
  );
}

function ThemeButton({ className }: { className?: string }) {
  const { theme, toggle } = useTheme();
  return (
    <button onClick={toggle} aria-label={theme === "dark" ? "Switch to day session" : "Switch to night session"} className={className}>
      {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
      <span className="lg:inline">{theme === "dark" ? "Day session" : "Night session"}</span>
    </button>
  );
}

function Sidebar({ meta }: { meta?: Meta }) {
  const [loc] = useLocation();
  const href = useCcHref();
  return (
    <aside className="cc-noprint fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-board text-board-ink lg:flex">
      <div className="flex h-14 items-center gap-2.5 border-b border-board-line px-4">
        <Mark className="size-7" />
        <div className="leading-none">
          <p className="text-sm font-semibold tracking-tight">10IS</p>
          <p className="mt-0.5 text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-board-muted">Command centre</p>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto p-2" aria-label="Command centre">
        {NAV.map((n) => {
          const active = isActive(n.href, loc);
          return (
            <Link
              key={n.href}
              href={n.ranged ? href(n.href) : n.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active ? "bg-board-2 text-board-ink" : "text-board-muted hover:bg-board-2/60 hover:text-board-ink",
              )}
            >
              {active && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-ball" aria-hidden />}
              <n.icon className="size-4" />
              {n.label}
            </Link>
          );
        })}
      </nav>
      <div className="space-y-2 border-t border-board-line p-3">
        <EnvBadges meta={meta} />
        <ThemeButton className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-board-muted hover:bg-board-2 hover:text-board-ink" />
        <Link href="/" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-board-muted hover:bg-board-2 hover:text-board-ink">
          <ArrowLeft className="size-4" /> Back to 10IS
        </Link>
      </div>
    </aside>
  );
}

/** Phones: a slim scoreboard header with the section strip under it. */
function MobileNav({ meta }: { meta?: Meta }) {
  const [loc] = useLocation();
  const href = useCcHref();
  const strip = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    strip.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [loc]);
  return (
    <div className="cc-noprint sticky top-0 z-30 bg-board text-board-ink lg:hidden" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="flex h-12 items-center gap-2 px-3">
        <Link href="/" aria-label="Back to 10IS" className="grid size-8 place-items-center rounded-lg text-board-muted hover:text-board-ink">
          <ArrowLeft className="size-4" />
        </Link>
        <Mark className="size-6" />
        <p className="truncate text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-board-muted">Command centre</p>
        {meta && meta.environment !== "production" && (
          <Pill tone="ball" className="ml-auto shrink-0">
            {meta.environment === "preview" ? "PREVIEW" : "DEV"}
            {meta.demoData ? " · DEMO" : ""}
          </Pill>
        )}
        {meta?.environment === "production" && <span className="ml-auto" />}
        <ThemeButton className="grid size-8 place-items-center rounded-lg text-board-muted hover:text-board-ink [&>span]:sr-only" />
      </div>
      <div ref={strip} className="flex gap-1 overflow-x-auto px-2 pb-2 scrollbar-none" role="navigation" aria-label="Sections">
        {NAV.map((n) => {
          const active = isActive(n.href, loc);
          return (
            <Link
              key={n.href}
              href={n.ranged ? href(n.href) : n.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold",
                active ? "bg-ball text-ball-ink" : "bg-board-2 text-board-muted",
              )}
            >
              <n.icon className="size-3.5" />
              {n.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function Gate({ children }: { children: React.ReactNode }) {
  const { me, loading, signedIn } = useMe();
  if (loading)
    return (
      <div className="grid min-h-dvh place-items-center bg-bg">
        <span className="size-6 animate-ball-bounce rounded-full bg-ball" />
      </div>
    );
  if (!signedIn || !me.isAdmin) {
    return (
      <div className="grid min-h-dvh place-items-center bg-board px-6 text-board-ink">
        <div className="max-w-sm text-center">
          <ShieldCheck className="mx-auto size-10 text-ball" />
          <h1 className="display mt-4 text-4xl">Command centre</h1>
          <p className="mt-2 text-sm text-board-muted">
            {signedIn ? "This area is for the 10IS team. Your account doesn't have access." : "Private to the 10IS team. Log in with your admin account."}
          </p>
          <div className="mt-6 flex justify-center gap-2">
            {!signedIn && (
              <Link href={`/login?next=${encodeURIComponent("/admin")}`} className="inline-flex items-center gap-2 rounded-full bg-ball px-5 py-2.5 text-sm font-semibold text-ball-ink">
                <LogIn className="size-4" /> Log in
              </Link>
            )}
            <Link href="/" className="inline-flex items-center rounded-full px-5 py-2.5 text-sm font-semibold text-board-muted ring-1 ring-board-line hover:text-board-ink">
              Back to 10IS
            </Link>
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
          <div key={i} className="skeleton h-28 rounded-xl" />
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
    document.title = `${current.label} · 10IS Command centre`;
    window.scrollTo({ top: 0 });
  }, [current.label]);

  return (
    <Gate>
      <div className="min-h-dvh bg-bg">
        <Sidebar meta={meta.data} />
        <MobileNav meta={meta.data} />
        <div className="lg:pl-60">
          <div className="cc-noprint sticky top-0 z-20 hidden h-14 items-center justify-between gap-3 border-b border-line/70 bg-bg/85 px-6 backdrop-blur-xl lg:flex">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-muted">{current.label}</p>
            {showRange && <RangePicker />}
          </div>
          {showRange && (
            <div className="cc-noprint flex justify-end px-3 pt-3 lg:hidden">
              <RangePicker />
            </div>
          )}
          <main className="cc-print-full mx-auto max-w-[1400px] px-3 pb-16 pt-3 sm:px-4 lg:px-6 lg:pt-5" id="main">
            <React.Suspense fallback={<Fallback />}>
              <Switch>
                <Route path={CC} component={Home} />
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
      </div>
    </Gate>
  );
}
