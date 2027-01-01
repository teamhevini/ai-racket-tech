import { lazy, Suspense, useEffect } from "react";
import { Switch, Route, Redirect, useLocation } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { MotionConfig } from "framer-motion";
import { queryClient } from "@/lib/api";
import { Layout } from "@/components/Layout";
import { WaitDots } from "@/components/DotRing";
import { useTheme } from "@/hooks/use-theme";
import { useMe } from "@/hooks/use-me";
import { countPage, markTeamDevice } from "@/lib/visits";
import Home from "@/pages/Home";
import { AnalyticsConsent } from "@/components/intl/AnalyticsConsent";
import { IntlSync } from "@/components/intl/IntlSync";

// Route-level code splitting keeps the first load small on court-side 4G.
const Bag = lazy(() => import("@/pages/Bag"));
const RacketDetail = lazy(() => import("@/pages/RacketDetail"));
const Setup = lazy(() => import("@/pages/Setup"));
const RecommendationPage = lazy(() => import("@/pages/RecommendationPage"));
const Feedback = lazy(() => import("@/pages/Feedback"));
const Stringers = lazy(() => import("@/pages/Stringers"));
const Rackets = lazy(() => import("@/pages/Rackets"));
const RacketPage = lazy(() => import("@/pages/RacketPage"));
const RacketCompare = lazy(() => import("@/pages/RacketCompare"));
const CityStringers = lazy(() => import("@/pages/CityStringers"));
const StringsGuide = lazy(() => import("@/pages/StringsGuide"));
const Tools = lazy(() => import("@/pages/Tools"));
const Pricing = lazy(() => import("@/pages/Pricing"));
const PaymentSuccess = lazy(() => import("@/pages/PaymentSuccess"));
const Login = lazy(() => import("@/pages/Login"));
const Signup = lazy(() => import("@/pages/Signup"));
const Account = lazy(() => import("@/pages/Account"));
const ForgotPassword = lazy(() => import("@/pages/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const Unsubscribe = lazy(() => import("@/pages/Unsubscribe"));
// The command centre has its own full-screen shell, outside the player layout.
const AdminApp = lazy(() => import("@/admin/AdminApp"));
const About = lazy(() => import("@/pages/About"));
const Courts = lazy(() => import("@/pages/Courts"));
const Contact = lazy(() => import("@/pages/Contact"));
const Privacy = lazy(() => import("@/pages/Privacy"));
const Terms = lazy(() => import("@/pages/Terms"));
// 10IS for Business
const Business = lazy(() => import("@/pages/business/Business"));
const HowWeRank = lazy(() => import("@/pages/business/HowWeRank"));
const Shops = lazy(() => import("@/pages/market/Shops"));
const ShopProfile = lazy(() => import("@/pages/market/ShopProfile"));
const Bookings = lazy(() => import("@/pages/market/Bookings"));
const StringDetail = lazy(() => import("@/pages/market/StringDetail"));
const BrandProfile = lazy(() => import("@/pages/market/BrandProfile"));
const ShopConsole = lazy(() => import("@/pages/shop/ShopConsole"));
const ShopNew = lazy(() => import("@/pages/shop/ShopNew"));
const BrandPortal = lazy(() => import("@/pages/brand/BrandPortal"));
const BrandNew = lazy(() => import("@/pages/brand/BrandNew"));
const Claim = lazy(() => import("@/pages/Claim"));
const NotFound = lazy(() => import("@/pages/not-found"));
// The chat (and its Markdown renderer) loads after the page, never blocking first paint.
const ChatBot = lazy(() => import("@/components/ChatBot").then((m) => ({ default: m.ChatBot })));

function PageFallback() {
  return (
    <div className="grid min-h-[50vh] place-items-center" aria-busy="true" aria-label="Loading">
      <span className="size-6 animate-ball-bounce rounded-full bg-ball shadow-[inset_-3px_-3px_0_rgb(0_0_0/0.12)]" />
    </div>
  );
}

function Router() {
  return (
    <Switch>
      <Route path={/^\/admin(\/.*)?$/}>
        <Suspense fallback={<PageFallback />}>
          <AdminApp />
        </Suspense>
      </Route>
      <Route>
        <PlayerRoutes />
      </Route>
    </Switch>
  );
}

/** Browser-tab and search-result titles per page. The admin area sets its own. */
const TITLES: Array<[RegExp, string]> = [
  [/^\/$/, "10IS: Find the right strings for your tennis racket"],
  [/^\/setup/, "Get your string setup"],
  [/^\/recommendation\//, "Your string setup"],
  [/^\/bag/, "My bag"],
  [/^\/stringers\/all/, "Every shop on 10IS"],
  [/^\/stringers\/[a-z]{2}\//, "Tennis racket stringing near you"],
  [/^\/[a-z]{2}\/stringers\//, "Tennis racket stringing near you"],
  [/^\/stringers/, "Book a stringer near you"],
  [/^\/shops\/./, "Stringer"],
  [/^\/shops/, "Book a stringer near you"],
  [/^\/rackets\/compare/, "Compare rackets"],
  [/^\/rackets\/./, "Racket specs and string tension"],
  [/^\/rackets/, "Racket catalog"],
  [/^\/strings\/best\//, "Tennis string guide"],
  [/^\/strings$/, "Tennis strings compared"],
  [/^\/strings\//, "String"],
  [/^\/tools\/string-tension/, "String tension calculator"],
  [/^\/tools\/restring-frequency/, "How often to restring"],
  [/^\/brands\//, "Brand"],
  [/^\/pricing/, "Pricing"],
  [/^\/business/, "10IS for business"],
  [/^\/how-we-rank/, "How we rank"],
  [/^\/about/, "About"],
  [/^\/contact/, "Contact"],
  [/^\/courts/, "Book a court: preview"],
  [/^\/privacy/, "Privacy"],
  [/^\/terms/, "Terms"],
  [/^\/login/, "Log in"],
  [/^\/signup/, "Join free"],
  [/^\/(forgot|reset)-password/, "Reset your password"],
  [/^\/unsubscribe/, "Email preferences"],
  [/^\/account/, "Account"],
  [/^\/bookings/, "My bookings"],
  [/^\/shop\/new/, "Open your shop"],
  [/^\/shop/, "Shop console"],
  [/^\/brand/, "Brand portal"],
  [/^\/feedback/, "Feedback"],
  [/^\/payment-success/, "Payment complete"],
];

/**
 * The server sends each page's real title and canonical (server/seo). On the first
 * load we keep them; when the app navigates, we set a sensible title and point the
 * canonical at the new URL so it never claims to be a different page.
 */
const servedFor = typeof document !== "undefined" ? document.querySelector<HTMLMetaElement>('meta[name="x-seo"]')?.content ?? null : null;
function PageTitle() {
  const [location] = useLocation();
  useEffect(() => {
    // Still on the page the server rendered for: its title and canonical are already right.
    const here = location.length > 1 ? location.replace(/\/+$/, "") : location;
    const served = servedFor && servedFor.length > 1 ? servedFor.replace(/\/+$/, "") : servedFor;
    if (served !== null && served === here) return;
    const t = TITLES.find(([re]) => re.test(location))?.[1];
    document.title = !t ? "Page not found · 10IS" : t.startsWith("10IS") ? t : `${t} · 10IS`;
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) canonical.href = `https://10is.app${location === "/shops" ? "/stringers" : location}`;
  }, [location]);
  return null;
}


function PlayerRoutes() {
  return (
    <Layout>
      <PageTitle />
      <Suspense fallback={<PageFallback />}>
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/bag" component={Bag} />
          <Route path="/bag/:id" component={RacketDetail} />
          <Route path="/setup" component={Setup} />
          <Route path="/onboarding">
            <Redirect to="/setup" replace />
          </Route>
          <Route path="/recommendation/:runId" component={RecommendationPage} />
          <Route path="/feedback" component={Feedback} />
          <Route path="/stringers" component={Stringers} />
          <Route path="/stringers/all" component={Shops} />
          <Route path="/stringers/:state/:city" component={CityStringers} />
          {/* Cities outside the US: /gb/stringers/liverpool (country first; codes like CA and DE are also US states). */}
          <Route path="/:country/stringers/:city" component={CityStringers} />
          <Route path="/rackets" component={Rackets} />
          <Route path="/rackets/compare" component={RacketCompare} />
          <Route path="/rackets/:id" component={RacketPage} />
          <Route path="/pricing" component={Pricing} />
          <Route path="/payment-success" component={PaymentSuccess} />
          <Route path="/login" component={Login} />
          <Route path="/signup" component={Signup} />
          <Route path="/forgot-password" component={ForgotPassword} />
          <Route path="/reset-password" component={ResetPassword} />
          <Route path="/unsubscribe" component={Unsubscribe} />
          <Route path="/account" component={Account} />
          <Route path="/about" component={About} />
          <Route path="/contact" component={Contact} />
          <Route path="/courts" component={Courts} />
          <Route path="/privacy" component={Privacy} />
          <Route path="/terms" component={Terms} />
          <Route path="/business" component={Business} />
          <Route path="/how-we-rank" component={HowWeRank} />
          {/* One finder: /shops (old links, reminders, "book this setup") opens the same nearby list. */}
          <Route path="/shops" component={Stringers} />
          <Route path="/shops/:slug" component={ShopProfile} />
          <Route path="/bookings" component={Bookings} />
          <Route path="/strings" component={StringsGuide} />
          <Route path="/strings/best/:topic" component={StringsGuide} />
          <Route path="/strings/:id" component={StringDetail} />
          <Route path="/tools/string-tension" component={Tools} />
          <Route path="/tools/restring-frequency" component={Tools} />
          <Route path="/brands/:slug" component={BrandProfile} />
          <Route path="/shop/new" component={ShopNew} />
          <Route path="/shop/:tab?" component={ShopConsole} />
          <Route path="/brand/new" component={BrandNew} />
          <Route path="/brand" component={BrandPortal} />
          <Route path="/r/:code" component={Claim} />
          <Route component={NotFound} />
        </Switch>
      </Suspense>
    </Layout>
  );
}

function ThemedToaster() {
  const { theme } = useTheme();
  return <Toaster theme={theme} position="top-center" closeButton toastOptions={{ className: "font-sans" }} />;
}

/** Counts visits for Admin → Visitors. A device that logs in as admin is left out from then on. */
function VisitCounter() {
  const [location] = useLocation();
  const { me } = useMe();
  useEffect(() => {
    if (me.isAdmin) markTeamDevice();
  }, [me.isAdmin]);
  useEffect(() => countPage(location), [location]);
  return null;
}

function Chat() {
  const [location] = useLocation();
  if (location.startsWith("/admin")) return null;
  return (
    <Suspense fallback={null}>
      <ChatBot />
    </Suspense>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
      <VisitCounter />
      <IntlSync />
      <Router />
      <Chat />
      <AnalyticsConsent />
      <ThemedToaster />
      </MotionConfig>
    </QueryClientProvider>
  );
}
