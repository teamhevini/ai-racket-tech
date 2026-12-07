# 10IS worldwide

How 10IS works for players and stringers outside the US, in English, Spanish, French and German.
The US stays the main market, and every US account and shop behaves exactly as before.

## What could sink this, and what guards it

| Risk | What would happen | Guard |
| --- | --- | --- |
| The deploy deletes data | `drizzle-kit push --force` drops anything not in `shared/schema.ts` | Additive only: 7 new nullable columns, nothing renamed or removed, no UNIQUE. Test `the worldwide migration only adds nullable columns`. Run the predeploy check before merging. |
| US accounts break | Existing users and shops have no country | A missing country means the US everywhere (`countryOf()`). US ZIP lookups, `/stringers/or/portland` URLs, dollars and miles are unchanged. Tests pin the old behaviour. |
| A place is filed in the wrong country | Liverpool, England became Liverpool, NY | A typed place is looked up in the chosen country only. Near a border, the nearer of the US ZIP and the foreign town wins. Tests cover Liverpool and the US/Canada border. |
| Mixed currencies in one total | A shop pricing in pounds got a US-dollar string price added | Catalogue string prices (US dollars) are only added for shops pricing in dollars (`priceFor`, `BookingSheet`). Tested. |
| A player in a country with no stringers leaves | Empty search and no next step | An "invite your stringer" card with a share link that opens shop sign-up in their country. The bag, setups and reminders don't need a shop. |
| GDPR complaint or fine | Pre-ticked marketing box, or analytics cookies without consent | Marketing box unticked in the UK, EU, EEA and Switzerland. Google Analytics waits for consent in European time zones (Consent Mode v2 defaults to denied there). Umami is cookieless. Privacy policy has a UK/EU section. |
| Bad translations read as a scam | Players don't trust the app | Translated by Claude, not yet checked by native speakers (see the founder to-do list). Untranslated pages fall back to English, never to blank keys. |
| Fairness rules bend abroad | Paid shops or Hevini ranked higher | Ranking is distance only, in every country. Test `ranks by distance only, in every country`. |

## Decisions

- **Countries.** Every country can sign up. Featured at the top of pickers: the US, the UK, Canada, Australia, Ireland, New Zealand, Spain, Mexico, Argentina, France, Belgium, Germany, Austria and Switzerland. The country is guessed from the browser's time zone first, because many phones abroad say `en-US`. The guess is only a starting value and is never stored on its own.
- **Languages.** English, Spanish, French and German (react-i18next, one JSON file per page area in `client/src/i18n/locales`). English loads with the app; other languages load on demand. The detected language is used without being saved; picking one saves it (localStorage, plus `users.locale` when signed in). Server messages use the `lang` cookie, then the account, then `Accept-Language`.
- **Place lookup.** Offline first, for privacy: the US ZIP list as before, and GeoNames towns (`all-the-cities`, MIT code, CC-BY data) everywhere else. A postcode on its own outside the US asks for the town, unless a Google key is set, in which case Google Places places the postcode. Only the town is stored, never coordinates of a person.
- **Prices.** Shops choose their currency (default from country). Player plans stay in US dollars; Stripe Adaptive Pricing can show local prices at checkout (a dashboard switch). Stripe Checkout opens in the player's language.
- **Tax.** Stripe Tax is behind `STRIPE_AUTOMATIC_TAX=1`: off until you've registered where you need to (see below).
- **URLs.** US city pages stay `/stringers/or/portland`. Elsewhere: `/gb/stringers/liverpool` (country first, because CA and DE are also US states).
- **Units.** Kilometres everywhere except the US and UK. Tension shows kg next to lbs in kg countries.
- **Law.** Terms stay Maryland law, plus a clause that consumers abroad keep the protection their own law gives them.

## What's translated

Translated (ES, FR, DE): every player page, stringer search, city pages, shop and booking pages, shop sign-up and the whole shop console, pricing and the business page with its FAQ, account settings, the install card, and emails (booking updates, reminders, pickup, password reset, welcome series, weekly emails). A test (`tests/translations.test.ts`) fails if any language is missing a key or a placeholder.

Emails go out in the account's saved language; a walk-in customer with no account gets the usual language of the shop's country.

Still English, on purpose: About, Privacy and Terms (the English text is the legal version until a lawyer reviews translations), admin, the server-rendered SEO pages (search engines get English), the hevini.com discount-code emails (a US store priced in dollars), and text typed by shops or sent by the server in error messages.

## Migration plan

1. **Before merging:** run the read-only predeploy check and confirm it lists no drops:
   `railway run --service ai-racket-tech --environment production npm run predeploy:check`
2. **Deploy:** `drizzle-kit push` adds 7 nullable columns: `users.country`, `users.locale`, `shops.country`, `shops.currency`, `shops.lat`, `shops.lng`, `activity_events.country`. No rows change. Every existing row has null there, which means US and USD.
3. **After deploy:** set the Liverpool shop's country to GB and its currency to GBP. The shop can do this itself in Shop → Settings (country, postcode, currency); ask them, or sign in as support if you have that set up.
4. **No backfill needed.** Nothing has to be written to old rows. A later deploy could backfill `country = 'US'`, but it isn't needed.
5. **Rolling back:** the old code ignores the new columns, so redeploying the previous version is safe. Don't remove the columns while any row has a non-US country.

## Founder to-do (plain English)

1. **Run the predeploy check** (command above) and merge only if it shows nothing being dropped.
2. **Stripe, Adaptive Pricing:** Dashboard → Settings → Payments → Adaptive Pricing → turn on. Players abroad then see their own currency at checkout; you're still paid in dollars.
3. **Stripe Tax, before you switch it on:**
   - UK: selling digital services to UK consumers means registering for UK VAT from the first sale (there's no threshold for overseas sellers).
   - EU: register for the EU VAT "non-Union OSS" scheme in one EU country; it covers all 27.
   - Add those registrations in Stripe → Tax → Registrations, then set `STRIPE_AUTOMATIC_TAX=1` in Railway. Until then, sales stay as they are today.
   - Ask your accountant whether to register before the first non-US paid sale, or block paid plans abroad until you have.
4. **Legal text to review** (written by Claude, not a lawyer):
   - Privacy policy section 7 (UK/EU rights, legal bases, transfers) and section 8 (cookies).
   - Terms section 5 now promises UK/EU/EEA/Swiss buyers a full refund within 14 days of any new paid plan (the law requires it unless checkout collects a waiver, which it doesn't). Section 10 keeps consumers' local protections. Decide whether to keep the refund promise or add a waiver tick box at checkout.
   - Whether you need a UK representative and an EU representative under GDPR Article 27. You probably do once you actively serve UK/EU players; services like DataRep or Prighter cost about £100–£500 a year. Their names then go in section 7.
5. **Translations:** have one native speaker each skim Spanish, French and German (sign-up, stringer search, shop sign-up first). Fix lines in `client/src/i18n/locales/<lang>/*.json`.
6. **Liverpool shop:** after deploy, set it to the UK and pounds (step 3 of the migration plan).
7. **Optional:** a Google Maps key already gives better postcode lookups abroad; check its quota covers Places Text Search outside the US.
