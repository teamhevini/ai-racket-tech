import * as React from "react";
import { Link, useLocation } from "wouter";
import { Draw } from "./Draw";
import { OpenArrow } from "./motion";
import { motion } from "framer-motion";
import { Bell, Briefcase, ChevronLeft, Home, MapPin, Menu, Moon, Sparkles, Sun, UserRound, Library, LogIn, ClipboardList, BarChart3, Wrench } from "lucide-react";
import { Logo } from "./Logo";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";
import { useMe } from "@/hooks/use-me";
import { useTheme } from "@/hooks/use-theme";
import { useBag } from "@/hooks/use-bag";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { LanguagePicker } from "./intl/LanguagePicker";

/** `wide`: only fits the top bar on a computer. Tablets find it in the menu. */
type NavItem = { wide?: boolean; href: string; label: string; icon: React.ComponentType<{ className?: string }>; match?: (p: string) => boolean };

function useNav(signedIn: boolean, me: ReturnType<typeof useMe>["me"], t: TFunction): NavItem[] {
  // Stringers get their queue where "Home" was; brands get their portal. Both keep their player tabs.
  if (signedIn && me.shop) {
    return [
      { href: "/shop", label: t("nav.queue"), icon: ClipboardList, match: (p) => p.startsWith("/shop") && !p.startsWith("/shops") },
      { href: "/bag", label: t("nav.bag"), icon: Briefcase, match: (p) => p.startsWith("/bag") },
      { href: "/setup", label: t("nav.setup"), icon: Sparkles, match: (p) => p.startsWith("/setup") || p.startsWith("/recommendation") },
      { href: "/stringers", label: t("nav.stringers"), icon: MapPin, match: (p) => p.startsWith("/stringers") || p.startsWith("/shops") || p.startsWith("/bookings") },
      { href: "/account", label: t("nav.account"), icon: UserRound, match: (p) => p.startsWith("/account") || p.startsWith("/pricing") },
    ];
  }
  if (signedIn && me.brand) {
    return [
      { href: "/brand", label: t("nav.brand"), icon: BarChart3, match: (p) => p.startsWith("/brand") && !p.startsWith("/brands") },
      { href: "/bag", label: t("nav.bag"), icon: Briefcase, match: (p) => p.startsWith("/bag") },
      { href: "/setup", label: t("nav.setup"), icon: Sparkles, match: (p) => p.startsWith("/setup") || p.startsWith("/recommendation") },
      { href: "/stringers", label: t("nav.stringers"), icon: MapPin, match: (p) => p.startsWith("/stringers") || p.startsWith("/shops") || p.startsWith("/bookings") },
      { href: "/account", label: t("nav.account"), icon: UserRound, match: (p) => p.startsWith("/account") || p.startsWith("/pricing") },
    ];
  }
  return signedIn
    ? [
        { href: "/", label: t("nav.home"), icon: Home, match: (p) => p === "/" },
        { href: "/bag", label: t("nav.bag"), icon: Briefcase, match: (p) => p.startsWith("/bag") },
        { href: "/setup", label: t("nav.setup"), icon: Sparkles, match: (p) => p.startsWith("/setup") || p.startsWith("/onboarding") || p.startsWith("/recommendation") },
        { href: "/stringers", label: t("nav.stringers"), icon: MapPin, match: (p) => p.startsWith("/stringers") || p.startsWith("/shops") || p.startsWith("/bookings") },
        { href: "/account", label: t("nav.account"), icon: UserRound, match: (p) => p.startsWith("/account") || p.startsWith("/pricing") },
      ]
    : [
        { href: "/", label: t("nav.home"), icon: Home, match: (p) => p === "/" },
        { href: "/setup", label: t("nav.setup"), icon: Sparkles, match: (p) => p.startsWith("/setup") || p.startsWith("/onboarding") || p.startsWith("/recommendation") },
        { href: "/stringers", label: t("nav.stringers"), icon: MapPin, match: (p) => p.startsWith("/stringers") || p.startsWith("/shops") },
        { href: "/rackets", label: t("nav.rackets"), icon: Library, match: (p) => p.startsWith("/rackets") },
        { href: "/login", label: t("nav.logIn"), icon: LogIn, match: (p) => p === "/login" || p === "/signup" },
      ];
}

function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggle } = useTheme();
  const { t } = useTranslation();
  return (
    <Button variant="secondary" size="icon" className={cn("size-11 bg-transparent hover:bg-surface-2", className)} onClick={toggle} aria-label={theme === "dark" ? t("nav.dayMode") : t("nav.nightMode")}>
      <Draw key={theme}>{theme === "dark" ? <Sun /> : <Moon />}</Draw>
    </Button>
  );
}

/** Bell in the header: how many rackets are due, and the way to them. */
function Reminders() {
  const { t } = useTranslation();
  const bag = useBag();
  const due = bag.data?.rackets.filter((r) => r.reminderEnabled && (r.reminder.status === "overdue" || r.reminder.status === "due-soon")).length ?? 0;
  return (
    <Button asChild variant="secondary" size="icon" className="size-11 bg-transparent hover:bg-surface-2">
      <Link href="/bag" aria-label={due ? t("nav.remindersDue", { count: due }) : t("nav.reminders")}>
        <Draw>
          <Bell />
        </Draw>
        {due > 0 && (
          <span className="absolute right-0.5 top-1 grid min-w-[1.1rem] place-items-center rounded-full bg-brand px-1 text-[0.6875rem] font-semibold leading-[1.1rem] text-brand-ink">{due}</span>
        )}
      </Link>
    </Button>
  );
}

const IOS = [0.32, 0.72, 0, 1] as const;

/** Pages reached from the tab bar fade in place; anything deeper slides in from the right, and Back returns from the left. */
const TOP = new Set(["/", "/bag", "/setup", "/stringers", "/account", "/rackets", "/login", "/signup", "/shop", "/brand", "/business"]);
const depthOf = (path: string) => (TOP.has(path) || /^\/shop\/(?!new)/.test(path) ? 0 : path.split("/").length);
const PARENT: Array<[RegExp, string]> = [
  [/^\/bag\//, "/bag"],
  [/^\/(recommendation|feedback)/, "/setup"],
  [/^\/(stringers|shops|bookings)/, "/stringers"],
  [/^\/rackets\//, "/rackets"],
  [/^\/strings\//, "/strings"],
  [/^\/(shop|brand)\/new/, "/business"],
];

/** The shop console keeps its state between its own tabs, so it counts as one page. */
const pageKey = (path: string) => (/^\/shop(\/(?!new)|$)/.test(path) ? "/shop" : path);

type Step = "tab" | "push" | "pop";
const enterFrom = (step: Step) => (step === "tab" ? { opacity: 0, x: 0 } : { opacity: 0, x: step === "push" ? 72 : -72 });

function useStep(location: string): { step: Step; first: boolean } {
  const prev = React.useRef<string | null>(null);
  const kept = React.useRef<{ at: string; step: Step; first: boolean }>({ at: location, step: "tab", first: true });
  if (kept.current.at !== location) {
    const a = depthOf(prev.current ?? location);
    const b = depthOf(location);
    const desktop = window.matchMedia("(min-width: 768px)").matches;
    kept.current = { at: location, step: desktop || a === b ? (b && !desktop ? "push" : "tab") : b > a ? "push" : "pop", first: false };
  }
  prev.current = location;
  return kept.current;
}

/**
 * How many 10IS pages are behind this one, so our Back button never leaves 10IS. The number is kept on each entry
 * in the browser's history, so it stays right after jumping several pages, going forward or reloading.
 */
let opened = 0;
const mark = () => window.history.replaceState({ ...window.history.state, opened }, "");
if (typeof window !== "undefined") {
  const marked = () => typeof window.history.state?.opened === "number";
  if (marked()) opened = window.history.state.opened;
  else mark();
  // wouter announces pushState and replaceState. Replacing a page (after signing up, say) adds nothing to go back to.
  window.addEventListener("pushState", () => {
    opened++;
    mark();
  });
  window.addEventListener("replaceState", () => {
    if (!marked()) mark();
  });
  window.addEventListener("popstate", () => {
    if (marked()) opened = window.history.state.opened;
    else {
      opened++; // a link within the page (#section) adds an entry without announcing it
      mark();
    }
  });
}
function useBack(location: string) {
  const [, navigate] = useLocation();
  if (depthOf(location) === 0) return null;
  return () => {
    if (opened > 0) window.history.back();
    else navigate(PARENT.find(([re]) => re.test(location))?.[1] ?? "/");
  };
}

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { signedIn, me, loading } = useMe();
  const { t } = useTranslation();
  const nav = useNav(signedIn, me, t);

  const back = useBack(location);
  const { step, first } = useStep(location);
  const [tapped, setTapped] = React.useState(0);

  React.useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location]);

  const desktopLinks: NavItem[] = signedIn
    ? nav
    : [
        { href: "/setup", label: t("nav.getSetup"), icon: Sparkles, match: (p: string) => p.startsWith("/setup") },
        { href: "/stringers", label: t("nav.stringers"), icon: MapPin, match: (p: string) => p.startsWith("/stringers") || p.startsWith("/shops") },
        { href: "/rackets", label: t("nav.rackets"), icon: Library, match: (p: string) => p.startsWith("/rackets") },
        { href: "/pricing", label: t("nav.pricing"), icon: Library, wide: true, match: (p: string) => p.startsWith("/pricing") },
        { href: "/business", label: t("nav.forBusiness"), icon: Library, wide: true, match: (p: string) => p.startsWith("/business") },
      ];

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-bg">
        {t("nav.skip")}
      </a>

      {/* The same rounded bar as the tabs at the bottom. Its height is --header in index.css. */}
      <header className="sticky top-0 z-40 px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] sm:px-6">
        <div aria-hidden className="edge-top pointer-events-none absolute inset-x-0 top-0 h-[calc(100%+0.75rem)]" />
        <div className={cn("relative mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 rounded-full bg-surface/90 pr-1.5 shadow-[0_8px_30px_-14px_rgb(0_0_0/0.25)] ring-1 ring-line/70 backdrop-blur-xl md:pl-6 md:pr-3", back ? "pl-1.5" : "pl-5")}>
          {back && (
            <Button variant="secondary" size="icon" className="size-11 bg-transparent hover:bg-surface-2 md:hidden" onClick={back} aria-label={t("actions.back")}>
              <Draw key={location}>
                <ChevronLeft />
              </Draw>
            </Button>
          )}
          <Link href="/" aria-label={t("nav.homeLink")} className={cn("rounded-lg", back && "absolute left-1/2 -translate-x-1/2 md:static md:translate-x-0")}>
            <Logo />
          </Link>

          <nav className="hidden items-center gap-0.5 rounded-full md:flex" aria-label={t("nav.main")}>
            {desktopLinks.map((n) => {
              const active = n.match ? n.match(location) : location === n.href;
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative min-h-10 items-center whitespace-nowrap rounded-full px-3 text-sm font-medium transition-colors active:scale-[0.97] xl:px-4",
                    n.wide ? "hidden lg:flex" : "flex",
                    active ? "text-bg" : "text-ink hover:bg-surface-2",
                  )}
                >
                  {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full bg-ink" transition={{ duration: 0.3, ease: IOS }} />}
                  <span className="relative flex items-center gap-1.5">
                    {signedIn && (
                      <Draw key={active ? "on" : "off"} className="hidden lg:grid">
                        <n.icon className="size-4" />
                      </Draw>
                    )}
                    {n.label}
                  </span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center md:gap-1">
            <ThemeToggle className={cn("max-md:hidden")} />
            {loading ? (
              <div className="h-10 w-20" />
            ) : signedIn ? (
              <>
                <Reminders />
                <MoreMenu signedIn hasShop={!!me.shop} />
              </>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm" className="hidden h-10 lg:inline-flex">
                  <Link href="/login">{t("nav.logIn")}</Link>
                </Button>
                <Button asChild size="sm" variant="ink" className={cn("mr-1", (back || location === "/signup") && "hidden md:inline-flex")}>
                  <Link href="/signup">{t("nav.joinShort")}</Link>
                </Button>
                <MoreMenu signedIn={false} hasShop={false} />
              </>
            )}
          </div>
        </div>
      </header>

      <motion.main
        id="main"
        key={pageKey(location)}
        initial={first ? false : enterFrom(step)}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: step === "tab" ? 0.22 : 0.42, ease: IOS }}
        className="flex-1 pb-[calc(8rem+env(safe-area-inset-bottom))] md:pb-0"
      >
        {children}
      </motion.main>

      <Footer />

      {/* Thumb-reachable tab bar on phones. The court preview keeps its own panel at the bottom instead, and the
          setup questions need the room: the bar covered the last answers on a small screen. */}
      {location !== "/courts" && location !== "/setup" && <>
      <div aria-hidden className="edge-bottom pointer-events-none fixed inset-x-0 bottom-0 z-30 h-[calc(6.5rem+env(safe-area-inset-bottom))] md:hidden" />
      <nav
        aria-label={t("nav.main")}
        className="fixed inset-x-4 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-full bg-surface/90 p-1 shadow-[0_2px_12px_-3px_rgb(0_0_0/0.2)] ring-1 ring-line/70 backdrop-blur-xl md:hidden"
      >
        <ul className="grid grid-cols-5">
          {nav.map((n) => {
            const active = n.match ? n.match(location) : location === n.href;
            const Icon = n.icon;
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  onClick={() => setTapped((x) => x + 1)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-[3.25rem] flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-medium transition-[color,transform] duration-150 active:scale-95",
                    active ? "text-ink" : "text-muted",
                  )}
                >
                  {active && <motion.span layoutId="tab-pill" className="absolute inset-0 rounded-full bg-surface-2" transition={{ duration: 0.32, ease: IOS }} />}
                  <Draw key={active ? `on-${tapped}` : "off"} className="relative">
                    <Icon className={cn("size-[1.375rem]", active && "[stroke-width:2.4]")} />
                  </Draw>
                  <span className="relative max-w-full truncate px-0.5">{n.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      </>}
    </div>
  );
}

/**
 * Everything the five tabs leave out lives here (the racket catalog, strings, tools, the way in for
 * stringers). Phones have no footer, and members have no extra links in the top bar on a computer.
 */
function MoreMenu({ signedIn, hasShop }: { signedIn: boolean; hasShop: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [location] = useLocation();
  React.useEffect(() => setOpen(false), [location]);
  const { t } = useTranslation();
  const links = [
    { href: "/rackets", label: t("menu.catalog") },
    { href: "/rackets/compare", label: t("menu.compare") },
    { href: "/strings", label: t("menu.strings") },
    { href: "/tools/string-tension", label: t("menu.tension") },
    { href: "/pricing", label: t("menu.pricing") },
    { href: "/business", label: t("menu.business") },
    { href: "/how-we-rank", label: t("menu.rank") },
    { href: "/about", label: t("menu.about") },
    { href: "/contact", label: t("menu.contact") },
  ];
  return (
    <>
      <Button variant="secondary" size="icon" className={cn("size-11 bg-transparent hover:bg-surface-2", !signedIn && "lg:hidden")} onClick={() => setOpen(true)} aria-label={t("nav.menu")}>
        <Draw>
          <Menu />
        </Draw>
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title={t("nav.menu")}>
        <div className="space-y-4">
          {!hasShop && (
          <Link href="/shop/new" className="group flex items-center gap-3.5 rounded-3xl bg-surface-2 px-4 py-4">
            <Wrench className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t("menu.openShop")}</span>
              <span className="block text-sm text-muted">{t("menu.openShopBody")}</span>
            </span>
            <OpenArrow />
          </Link>
          )}
          <nav aria-label={t("nav.more")} className="divide-y divide-line rounded-3xl bg-surface-2">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="flex items-center min-h-[3.25rem] justify-between px-4 text-[1.0625rem] font-medium">
                {l.label} <OpenArrow className="text-muted" />
              </Link>
            ))}
          </nav>
          {!signedIn && (
            <div className="grid grid-cols-2 gap-2">
              <Button asChild variant="secondary" size="lg">
                <Link href="/login">{t("nav.logIn")}</Link>
              </Button>
              <Button asChild variant="ink" size="lg">
                <Link href="/signup">{t("nav.joinFree")}</Link>
              </Button>
            </div>
          )}
          <div className="flex items-center justify-center gap-3 pt-1">
            <ThemeToggle className="bg-surface-2" />
            <LanguagePicker />
          </div>
        </div>
      </Sheet>
    </>
  );
}

function Footer() {
  const { t } = useTranslation();
  const groups: Array<{ title: string; links: Array<[string, string]> }> = [
    {
      title: t("footer.players"),
      links: [["/setup", "nav.getSetup"], ["/stringers", "menu.findStringer"], ["/rackets", "menu.catalog"], ["/rackets/compare", "menu.compare"], ["/strings", "menu.strings"], ["/tools/string-tension", "menu.tension"]],
    },
    { title: t("footer.forBusiness"), links: [["/business", "menu.business"], ["/shop/new", "menu.openShopShort"], ["/brand/new", "menu.openBrand"]] },
    { title: "10IS", links: [["/pricing", "footer.pricing"], ["/how-we-rank", "footer.rank"], ["/about", "footer.about"], ["/contact", "footer.contact"], ["/privacy", "footer.privacy"], ["/terms", "footer.terms"]] },
  ];
  return (
    <footer className="mx-auto mt-20 hidden w-full max-w-6xl px-6 md:block">
      <div className="grid grid-cols-[1.4fr_1fr_1fr_1fr] gap-8 border-t border-line py-10 text-sm">
        <div>
          <Logo />
          <p className="mt-3 text-muted">{t("footer.by")}</p>
          <div className="mt-5">
            <LanguagePicker compact />
          </div>
        </div>
        {groups.map((g) => (
          <nav key={g.title} aria-label={g.title}>
            <p className="font-medium">{g.title}</p>
            <ul className="mt-1.5">
              {g.links.map(([href, key]) => (
                <li key={href}>
                  <Link href={href} className="inline-block py-1.5 text-muted hover:text-ink">
                    {t(key)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
    </footer>
  );
}

/** Standard page container. */
export function Page({ children, className, narrow }: { children: React.ReactNode; className?: string; narrow?: boolean }) {
  return <div className={cn("mx-auto w-full px-4 pt-4 sm:px-6 sm:pt-10", narrow ? "max-w-2xl" : "max-w-6xl", className)}>{children}</div>;
}
