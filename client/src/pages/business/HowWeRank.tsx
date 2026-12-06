import { Link } from "wouter";
import { useTranslation, Trans } from "react-i18next";
import { Mail, ShieldCheck } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/surface";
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
      <div className="flex flex-col items-center text-center">
        <span className="grid size-16 place-items-center rounded-full bg-grass-soft text-grass">
          <ShieldCheck className="size-8" />
        </span>
        <p className="eyebrow mt-6">{t("rank.eyebrow")}</p>
        <h1 className="display mt-3 text-5xl leading-[1.02] sm:text-6xl">
          <Trans t={t} i18nKey="rank.title" components={{ em: <em className="text-brand" /> }} />
        </h1>
        <p className="mt-5 max-w-lg text-[0.9375rem] leading-relaxed text-muted">{t("rank.intro")}</p>
      </div>

      <article className={`${proseClass} mt-12`}>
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
        <p>{T("p11", { k: K_ANONYMITY })}</p>

        <h2>{t("rank.h9")}</h2>
        <p>{t("rank.p12")}</p>
      </article>

      <Card className="mt-10 flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="display text-2xl">{t("rank.questions")}</h2>
          <p className="mt-1 text-sm text-muted">{t("rank.questionsBody")}</p>
        </div>
        <Button asChild variant="secondary">
          <a href={`mailto:${PARTNERS}`}>
            <Mail /> {PARTNERS}
          </a>
        </Button>
      </Card>
    </Page>
  );
}
