import { Link } from "wouter";
import { useTranslation, Trans } from "react-i18next";
import { Mail } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { proseClass } from "@/components/ui/prose";
import { K_ANONYMITY, SAMPLE_PLATFORM_FEE_PCT } from "@shared/tiers";

const PARTNERS = "partners@10is.app";

export default function HowWeRank() {
  const { t } = useTranslation("pricing");
  const T = (k: string, values?: Record<string, unknown>) => (
    <Trans t={t} i18nKey={`rank.${k}`} values={values} components={{ strong: <strong />, code: <code />, link: <Link href="/privacy" /> }} />
  );
  return (
    <Page narrow className="pb-16">
      <header className="pt-4">
        <p className="eyebrow">{t("rank.eyebrow")}</p>
        <h1 className="display mt-2 text-[2.75rem] leading-[1.03] tracking-[-0.035em] sm:text-6xl">
          <Trans t={t} i18nKey="rank.title" components={{ em: <em /> }} />
        </h1>
        <p className="mt-4 text-[1.1875rem] leading-snug text-muted">{t("rank.intro")}</p>
      </header>

      <article className={`${proseClass} mt-12 prose-code:break-words prose-code:text-ink`}>
        <h2>{t("rank.h1")}</h2>
        <p>{t("rank.p1")}</p>
        <p>{T("p2")}</p>

        <h2>{t("rank.h2")}</h2>
        <p>{t("rank.p3")}</p>
        <ul>
          <li>{t("rank.s1")}</li>
          <li>{t("rank.s2")}</li>
          <li>{t("rank.s3")}</li>
          <li>{t("rank.s4")}</li>
          <li>{t("rank.s5")}</li>
        </ul>
        <p>{T("p4")}</p>
        <p>{T("p5")}</p>

        <h2>{t("rank.h3")}</h2>
        <p>{T("p6")}</p>

        <h2>{t("rank.h4")}</h2>
        <p>{t("rank.p7", { stringer: 100 - SAMPLE_PLATFORM_FEE_PCT, fee: SAMPLE_PLATFORM_FEE_PCT })}</p>

        <h2>{t("rank.h5")}</h2>
        <p>{t("rank.p8")}</p>

        <h2>{t("rank.h6")}</h2>
        <p>{t("rank.p9")}</p>
        <ul>
          <li>{t("rank.v1")}</li>
          <li>{T("v2")}</li>
          <li>{t("rank.v3")}</li>
          <li>{T("v4")}</li>
        </ul>

        <h2>{t("rank.h7")}</h2>
        <p>{t("rank.p10", { k: K_ANONYMITY })}</p>

        <h2>{t("rank.h8")}</h2>
        <p>
          {T("p11", { k: K_ANONYMITY })}
        </p>

        <h2>{t("rank.h9")}</h2>
        <p>{t("rank.p12")}</p>
      </article>

      <section className="mt-12 flex flex-col gap-4 border-t border-line pt-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="display text-[1.375rem] leading-tight">{t("rank.questions")}</h2>
          <p className="mt-1 text-[1.0625rem] text-muted">{t("rank.questionsBody")}</p>
        </div>
        <Button asChild variant="secondary">
          <a href={`mailto:${PARTNERS}`}>
            <Mail /> {PARTNERS}
          </a>
        </Button>
      </section>
    </Page>
  );
}
