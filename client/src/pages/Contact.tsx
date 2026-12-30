import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Page } from "@/components/Layout";
import { ContactForm } from "@/features/contact/ContactForm";
import { COMPANY_NAME, COMPANY_URL, SUPPORT_EMAIL } from "@shared/contact";
import { proseClass } from "@/components/ui/prose";

type Company = { name: string; email: string; website: string; postalAddress: string | null };

const Mail = () => <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;

/** Who runs 10IS, how to reach them, and what happens with money. Only facts that are true today. */
export default function Contact() {
  const { t } = useTranslation("contact");
  // The postal address lives in server config (the same one emails use), so it shows here once it is set.
  const company = useQuery<Company>({ queryKey: ["/api/company"], staleTime: Infinity, retry: false });
  const address = company.data?.postalAddress;

  return (
    <Page narrow className="pb-16 pt-2 sm:pt-6">
      <h1 className="display text-[2.125rem] leading-[1.1] sm:text-5xl">{t("title")}</h1>
      <ContactForm />

      <article className={`${proseClass} mt-12`}>
        <h2>Who runs 10IS</h2>
        <p>
          10IS is built and operated by {COMPANY_NAME}, a sporting goods company focused on bringing better tools and education to tennis
          players. Hevini online: <a href={COMPANY_URL}>{COMPANY_URL.replace(/^https:\/\//, "")}</a>.
        </p>
        {address && <p>Postal address: {address}</p>}

        <h2>Billing, cancellation and refunds</h2>
        <ul>
          <li>
            Payments for paid plans are handled by Stripe. We never see or store your card number.
          </li>
          <li>
            Cancel a subscription any time from your <Link href="/account">Account page</Link> or by emailing <Mail />. You keep access
            until the end of the period you paid for; no partial refunds are issued for unused time.
          </li>
          <li>One-time purchases, such as Pro Lifetime, are final.</li>
          <li>
            Think you were charged in error? Email <Mail /> within 7 days and we will review it.
          </li>
        </ul>
        <p>
          The full policy is in our <Link href="/terms#refunds">terms of service</Link>. Prices are on the <Link href="/pricing">pricing page</Link>.
        </p>

        <h2>Bookings with a stringer</h2>
        <p>
          A restring you book through 10IS is between you and the shop: the shop sets its prices, does the work and takes payment directly.
          For a question about your racket, contact the shop first. If a listing looks wrong or misleading, tell us at <Mail />.
        </p>

        <h2>Your data</h2>
        <p>
          Download everything or delete your account from your <Link href="/account">Account page</Link>. How we handle your data is in
          our <Link href="/privacy">privacy policy</Link>.
        </p>

        <h2>Report a security issue</h2>
        <p>
          Found a vulnerability? Email <Mail /> with the details. Our contact for security reports is also published at{" "}
          <a href="/.well-known/security.txt">/.well-known/security.txt</a>.
        </p>
      </article>
    </Page>
  );
}
