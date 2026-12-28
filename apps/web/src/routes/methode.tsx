import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { tariffsQuery } from "@/api/catalog";
import { LocaleSwitch } from "@/components/locale-switch";
import { Callout, Card, Chip, SectionTitle } from "@/components/ui";
import type { MessageKey } from "@/i18n";
import { useI18n } from "@/i18n/provider";

/** The five steps of the calculation, as worded in the dictionaries. */
const STEPS: readonly { readonly title: MessageKey; readonly body: MessageKey }[] = [
  { title: "method.step.production.title", body: "method.step.production.body" },
  { title: "method.step.consumption.title", body: "method.step.consumption.body" },
  { title: "method.step.price.title", body: "method.step.price.body" },
  { title: "method.step.dispatch.title", body: "method.step.dispatch.body" },
  { title: "method.step.comparison.title", body: "method.step.comparison.body" },
];

/** The figures the calculation holds, each with the word of its value. */
const ASSUMPTIONS: readonly { readonly label: MessageKey; readonly value: MessageKey }[] = [
  { label: "method.assumptions.losses", value: "method.assumptions.lossesValue" },
  { label: "method.assumptions.batteryYield", value: "method.assumptions.batteryYieldValue" },
  {
    label: "method.assumptions.usableCapacity",
    value: "method.assumptions.usableCapacityValue",
  },
  { label: "method.assumptions.degradation", value: "method.assumptions.degradationValue" },
  { label: "method.assumptions.discount", value: "method.assumptions.discountValue" },
  { label: "method.assumptions.escalation", value: "method.assumptions.escalationValue" },
  { label: "method.assumptions.maintenance", value: "method.assumptions.maintenanceValue" },
  { label: "method.assumptions.surplus", value: "method.assumptions.surplusValue" },
  { label: "method.assumptions.prime", value: "method.assumptions.primeValue" },
  { label: "method.assumptions.emissions", value: "method.assumptions.emissionsValue" },
];

const LIMITS: readonly MessageKey[] = [
  "method.limits.shading",
  "method.limits.gridCharge",
  "method.limits.tempoCalendar",
  "method.limits.lifetime",
  "method.limits.capexLine",
];

const MethodePage = () => {
  const { t, format } = useI18n();
  const catalog = useQuery(tariffsQuery);

  return (
    <div className="min-h-full text-slate-100">
      <header className="sticky top-0 z-20 border-b border-white/5 bg-[#070b16]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <span className="text-[15px] font-semibold tracking-tight">PVScale</span>
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="rounded-xl border border-white/10 px-3 py-1.5 text-[12px] text-slate-300 transition-colors hover:border-amber-300/40 hover:text-amber-100 focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:outline-none"
            >
              {t("method.back")}
            </a>
            <LocaleSwitch />
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10 sm:px-6">
        <div className="flex flex-col gap-3">
          <Chip tone="solar">{t("method.chip")}</Chip>
          <h1 className="text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
            {t("method.title")}
          </h1>
          <p className="text-[15px] leading-relaxed text-slate-400">{t("method.intro")}</p>
        </div>

        <div className="flex flex-col gap-4">
          {STEPS.map((step, index) => (
            <Card key={step.title}>
              <SectionTitle
                eyebrow={t("method.stepEyebrow", { step: format.number(index + 1) })}
                title={t(step.title)}
              />
              <p className="mt-3 text-[13px] leading-relaxed text-slate-400">{t(step.body)}</p>
            </Card>
          ))}
        </div>

        <Card>
          <SectionTitle
            eyebrow={t("method.assumptions.eyebrow")}
            title={t("method.assumptions.title")}
            hint={t("method.assumptions.hint")}
          />
          <dl className="mt-4 flex flex-col divide-y divide-white/5">
            {ASSUMPTIONS.map((entry) => (
              <div
                key={entry.label}
                className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2.5"
              >
                <dt className="text-[13px] text-slate-300">{t(entry.label)}</dt>
                <dd className="text-right text-[13px] tabular-nums text-slate-400">
                  {t(entry.value)}
                </dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card>
          <SectionTitle
            eyebrow={t("method.tariffs.eyebrow")}
            title={t("method.tariffs.title")}
            hint={
              catalog.data === undefined
                ? t("method.tariffs.loading")
                : t("method.tariffs.hint", {
                    date: catalog.data.effective_date,
                    next: catalog.data.next_revision ?? t("method.tariffs.nextRevision"),
                  })
            }
          />
          <div className="mt-4 flex flex-col gap-3">
            {catalog.data?.options.map((option) => (
              <div key={option.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-[13px] font-medium text-slate-100">{option.label}</p>
                <p className="mt-1 text-[12px] text-slate-400">{option.description}</p>
                <p className="mt-2 text-[12px] tabular-nums text-slate-500">
                  {option.kva.join(" · ")} kVA —{" "}
                  {t("method.tariffs.subscription", {
                    from: format.eur(option.subscription[String(option.kva[0] ?? 9)] ?? 0),
                    to: format.eur(
                      option.subscription[String(option.kva[option.kva.length - 1] ?? 9)] ?? 0
                    ),
                  })}
                </p>
              </div>
            ))}
            {catalog.data === undefined ? null : (
              <p className="text-[13px] leading-relaxed text-slate-400">
                {t("method.tariffs.injection", {
                  perMwh: format.eur(catalog.data.injection.eur_per_kwh * 1000),
                  perKwh: format.number(catalog.data.injection.eur_per_kwh * 100, 1),
                  surcharge: format.eur(catalog.data.injection.surcharge_eur_per_year),
                })}
              </p>
            )}
          </div>
          <ul className="mt-4 flex flex-col gap-2">
            {catalog.data?.sources.map((source) => (
              <li key={source.url} className="text-[12px] leading-snug">
                <a
                  href={source.url}
                  className="text-sky-300 underline decoration-sky-300/30 underline-offset-2 hover:text-sky-200"
                  rel="noreferrer"
                  target="_blank"
                >
                  {source.label}
                </a>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <SectionTitle eyebrow={t("method.limits.eyebrow")} title={t("method.limits.title")} />
          <ul className="mt-4 flex flex-col gap-2.5">
            {LIMITS.map((limit) => (
              <li key={limit} className="flex gap-2 text-[13px] leading-relaxed text-slate-400">
                <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-amber-300/70" />
                {t(limit)}
              </li>
            ))}
          </ul>
        </Card>

        <Callout tone="info" title={t("method.data.title")}>
          {t("method.data.body")}
        </Callout>
      </main>
    </div>
  );
};

export const Route = createFileRoute("/methode")({
  component: MethodePage,
});
