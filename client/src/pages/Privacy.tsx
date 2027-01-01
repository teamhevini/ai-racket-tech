import { Page } from "@/components/Layout";
import { SUPPORT_EMAIL } from "@shared/contact";
import { proseClass } from "@/components/ui/prose";


const Mail = () => <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;
const Ext = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

export default function Privacy() {
  return (
    <Page narrow className="pb-16">
      <p className="eyebrow mb-2">Legal</p>
      <h1 className="display text-[2.125rem] leading-[1.1] sm:text-5xl">Privacy policy</h1>
      <p className="mt-2 text-[0.9375rem] text-muted">Updated December 2026 · Hevini Sporting</p>

      <article className={`${proseClass} mt-10`}>
        <h2>1. Information we collect</h2>
        <p>When you use 10IS we collect the following information:</p>
        <ul>
          <li>
            <strong>Account data</strong> — your email address, first name and last name when you sign up.
          </li>
          <li>
            <strong>Racket &amp; play data</strong> — the racket you select, your playstyle preferences, swing speed, injury history and
            stringing history that you enter when getting a setup.
          </li>
          <li>
            <strong>Your bag and racket history</strong> — rackets you save, and each restring you log (date, strings, tension, gauge,
            price, rating and notes).
          </li>
          <li>
            <strong>Saved stringers</strong> — names, addresses and any contact details (phone, email, website) and notes you choose to
            save about your stringers.
          </li>
          <li>
            <strong>Bookings with a stringer</strong> — when you book a restring through 10IS, the name, email or phone, racket and string
            choice you enter, and the job's status as the shop updates it.
          </li>
          <li>
            <strong>Business accounts</strong> — if you run a stringing shop, retailer or string brand on 10IS: your business name,
            address, contact details, prices, services, catalog and campaign settings.
          </li>
          <li>
            <strong>Requests you send us</strong>: what you pick on the contact form, your email and your note, kept so we can answer you.
            To have one deleted, email <Mail />.
          </li>
          <li>
            <strong>Court booking sign-up</strong>: if you tap “Tell me when it opens”, we note that your account asked. Tap again to undo it.
          </li>
          <li>
            <strong>Invites</strong> — if you invite one of your saved stringers to 10IS, we create an invite link tied to that saved
            stringer. We never message them for you; you choose how to share the link.
          </li>
          <li>
            <strong>Country and language</strong> — the country and language you choose, so prices, distances, ZIP codes and emails
            match where you are.
          </li>
          <li>
            <strong>Payment data</strong> — billing is handled entirely by Stripe. We never see or store your card number. We store only a
            Stripe customer ID and subscription ID to manage your plan.
          </li>
          <li>
            <strong>Usage data</strong> — pages visited and features used, collected via Umami Analytics (privacy-first, no personal
            identifiers), Google Analytics and our own visit counter.
          </li>
          <li>
            <strong>Our own visit counter</strong> — we count visits without cookies. For each visit we keep which pages were opened, how
            long it lasted, the site or link it came from, the kind of device and browser, and a country guessed from your time zone. We
            don't store your IP address. To avoid counting you twice, we turn it into a scrambled code with a key that we delete soon
            after the day ends, so we can't recognize you on another day. If you sign up, your account keeps the kind of source you came
            from, the day, and whether you got a string setup first.
          </li>
          <li>
            <strong>Location data</strong> — if you use the stringer search, your browser may share your approximate location. This is
            used only to find nearby stringers and is not stored. If you save a home area, we store only its city and ZIP code.
          </li>
        </ul>

        <h2>2. How we use your information</h2>
        <ul>
          <li>To generate your AI-powered string recommendations.</li>
          <li>To keep your racket history and calculate when each racket is due a restring.</li>
          <li>To email you restring reminders — only if the reminder email switch is on when you save a racket, or you turn it on later. In-app reminders and calendar files need no email.</li>
          <li>To manage your account and plan (Free, Pro or Club).</li>
          <li>To improve the recommendation engine and overall service.</li>
          <li>To process payments securely through Stripe.</li>
          <li>To pass your booking to the stringer you chose, so they can do the job and keep you updated.</li>
          <li>To show sponsored string suggestions to free accounts (see section 3). Paid plans never see them.</li>
        </ul>
        <p>We do not sell your data to third parties. We never use your personal data to target advertising.</p>

        <h2>3. What shops and brands can see</h2>
        <ul>
          <li>
            <strong>Your stringer</strong> sees the booking details you enter. If you leave “share my racket history” on (it is on by
            default and you can switch it off on every booking), they can also see your past setups for that racket so they string it
            right. They cannot see anything else in your account.
          </li>
          <li>
            <strong>String brands</strong> never see who you are. When a string is recommended, booked or rated, we record an anonymous
            signal: a one-way scrambled code instead of your identity, plus the string, tension band, playstyle and rating. Brands only
            ever see totals, and any group smaller than 5 players is hidden so nobody can be singled out.
          </li>
          <li>
            <strong>Sponsored suggestions</strong> are always labeled, appear separately below your own recommendation, and only show a
            string that genuinely fits your profile. A sponsor can never change, reorder or remove your recommendation.
          </li>
          <li>
            <strong>Shop and buy links</strong> go through a short 10IS redirect so we can count the click and, where a retailer pays us a
            commission, credit it. The retailer receives a click code, not your name or email.
          </li>
        </ul>

        <h2>4. Data storage</h2>
        <p>
          Your data is stored in a PostgreSQL database hosted on Railway (US-based servers). Sessions are signed and stored server-side.
          Passwords are hashed using bcrypt and are never stored in plain text.
        </p>

        <h2>5. Third-party services</h2>
        <ul>
          <li>
            <strong>Stripe</strong> — payment processing. Subject to <Ext href="https://stripe.com/privacy">Stripe's Privacy Policy</Ext>.
          </li>
          <li>
            <strong>OpenAI</strong> — AI recommendations and the Club chat. Your racket and playstyle inputs, and chat messages, are sent to
            OpenAI to generate replies. Subject to <Ext href="https://openai.com/policies/privacy-policy">OpenAI's Privacy Policy</Ext>.
          </li>
          <li>
            <strong>Google Maps</strong> — stringer search results. Location queries are sent to the Google Places API. Subject to{" "}
            <Ext href="https://policies.google.com/privacy">Google's Privacy Policy</Ext>.
          </li>
          <li>
            <strong>Resend</strong> — delivers 10IS emails from hello@10is.app: restring reminders (if you turn them on), booking
            updates, a short welcome series and a weekly string check. Only your email address, first name and what the email says
            (such as which rackets are due) are shared. Every marketing email has a one-tap unsubscribe.
          </li>
          <li>
            <strong>Shopify</strong> — runs hevini.com. Your personal codes (a one-time welcome code, and a member code while you're on
            Pro or Club) are added to the hevini.com store so they work at checkout, and a member code is deleted there when your plan
            ends. Only the codes themselves are shared, not your name or email; if you use one, Hevini can see that the order came via
            10IS.
          </li>
          <li>
            <strong>Umami Analytics</strong> — privacy-first, GDPR-compliant analytics with no cookies or personal identifiers.
          </li>
          <li>
            <strong>Google Analytics (GA4)</strong> — aggregate usage analytics. Subject to{" "}
            <Ext href="https://policies.google.com/privacy">Google's Privacy Policy</Ext>.
          </li>
        </ul>

        <h2>6. Your rights</h2>
        <p>You can:</p>
        <ul>
          <li>
            <strong>Download your data</strong> — export everything (profile, rackets, racket history, stringers, bookings and
            recommendations) as a file from your Account page at any time.
          </li>
          <li>
            <strong>Delete your account</strong> — from your Account page. This permanently removes all your data, and you get a copy of
            it first.
          </li>
          <li>
            <strong>Opt out of reminders</strong> — turn reminder emails off in your Account settings, or reminders off for any single
            racket, at any time.
          </li>
          <li>
            <strong>Stop sharing history</strong> — switch off “share my racket history” on any booking.
          </li>
          <li>
            <strong>Ask us anything</strong> — email <Mail /> and we'll help.
          </li>
        </ul>

        <h2 id="gdpr">7. If you're in the UK, the EU, the EEA or Switzerland</h2>
        <p>
          Hevini Sporting is the controller of your personal data. The UK GDPR, the EU GDPR and the Swiss data protection law give you the
          rights below, and these are the legal bases we rely on:
        </p>
        <ul>
          <li>
            <strong>Contract</strong>: your account, rackets, reminders you turn on, bookings with shops and paid plans.
          </li>
          <li>
            <strong>Consent</strong>: marketing emails (the box is unchecked until you check it) and Google Analytics cookies (off until you
            allow them). You can withdraw either at any time, in Account or from the cookie notice, without affecting anything else.
          </li>
          <li>
            <strong>Legitimate interests</strong>: keeping 10IS secure, preventing abuse, and cookieless, aggregate usage counts (Umami and our own visit counter).
          </li>
          <li>
            <strong>Legal obligation</strong>: tax and accounting records for payments.
          </li>
        </ul>
        <p>
          You can ask for a copy of your data (or download it yourself from Account), correct it, delete it, restrict or object to how we use
          it, or take it elsewhere. Email <Mail /> and we'll answer within one month. You can also complain to your data protection
          authority: the ICO in the UK, or the authority in your EU country.
        </p>
        <p>
          10IS runs on servers in the United States, and several of the services above are US companies. When your data leaves the UK or
          EU, we rely on the safeguards those providers offer for international transfers, such as the EU Standard Contractual Clauses and
          the UK Addendum to them. We only look up the town you search from, never your exact location, and we don't sell your data.
        </p>

        <h2 id="cookies">8. Cookies and offline storage</h2>
        <p>
          We use a single session cookie to keep you logged in. It is HTTP-only, secure, and expires after 30 days. We also remember your
          day/night theme, language and country choices in your browser. Google Analytics sets its own analytics cookies; in the UK, the
          EU, the EEA and Switzerland it stays off unless you allow it. Umami and our own visit counter set none. We do not use advertising cookies. If you add 10IS to your home screen, your device keeps a copy of the app's pages and images so it opens
          fast and works offline. Your account data is never stored in that copy.
        </p>

        <h2>9. Children's privacy</h2>
        <p>
          10IS is not directed at children under 13, or under the age where you live at which you can agree to this yourself (up to 16 in some EU countries). We do not knowingly collect personal information from children. If you believe we
          have collected information from a child, please contact us immediately.
        </p>

        <h2>10. Contact</h2>
        <p>
          Questions about this policy? Contact us at <Mail />.
        </p>
      </article>
    </Page>
  );
}
