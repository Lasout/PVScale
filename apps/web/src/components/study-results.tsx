import { useState } from "react";

import type {
  MonthOut,
  QuoteOut,
  ScenarioOut,
  StudyResponse,
  TariffComparisonOut,
  TypicalDayOut,
} from "@/api/generated/types.gen";
import {
  DayProfile,
  EnergyBalance,
  MonthlyBars,
  PaybackMeter,
  SizingCurve,
  YearOverview,
} from "@/components/charts";
import type { MessageKey } from "@/i18n";
import { useI18n } from "@/i18n/provider";
import { Button, Callout, Card, Chip, Progress, SectionTitle, Stat } from "@/components/ui";

export type Criterion = "npv" | "payback" | "coverage";

/** The words of a verdict. The API's own note is a sentence, translated on the server. */
type Verdict = "pertinente" | "a_arbitrer" | "non_pertinente" | "defavorable" | "sans";

const VERDICT_LABEL: Record<Verdict, MessageKey> = {
  pertinente: "results.verdict.pertinente",
  a_arbitrer: "results.verdict.aArbitrer",
  non_pertinente: "results.verdict.nonPertinente",
  defavorable: "results.verdict.defavorable",
  sans: "results.verdict.sans",
};

const VERDICT_TONE = {
  pertinente: "money",
  a_arbitrer: "warn",
  non_pertinente: "danger",
  defavorable: "danger",
  sans: "neutral",
} as const;

const CRITERION_NOTE: Record<Criterion, MessageKey> = {
  npv: "results.criterion.npv",
  payback: "results.criterion.payback",
  coverage: "results.criterion.coverage",
};

/** The tone a verdict reads in as a note; a quote's verdict is not a battery's. */
const QUOTE_CALLOUT_TONE = {
  pertinente: "success",
  a_arbitrer: "warn",
  non_pertinente: "danger",
  defavorable: "danger",
  sans: "info",
} as const;

const toMonthPoint = (month: MonthOut) => ({
  production: month.production,
  consumption: month.consumption,
  injected: month.injected,
});

/** The verdict: what to install, what it earns, and how long it takes to earn it back. */
const ScenarioHeader = ({
  study,
  criterion,
}: {
  readonly study: StudyResponse;
  readonly criterion: Criterion;
}) => {
  const { t, format } = useI18n();
  const recommended = study.recommended;
  const withBattery = recommended.battery_kwh > 0;
  const sizing = format.number(recommended.kwc);

  return (
    <Card className="relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-16 h-56 w-56 rounded-full bg-amber-400/20 blur-3xl"
      />
      <div className="relative flex flex-col gap-6">
        <SectionTitle
          eyebrow={t("results.recommendation.eyebrow")}
          title={
            withBattery
              ? t("results.recommendation.titleWithBattery", {
                  kwc: sizing,
                  battery: format.number(recommended.battery_kwh),
                })
              : t("results.recommendation.titleNoBattery", { kwc: sizing })
          }
          hint={t("results.recommendation.hint", {
            production: format.kwh(recommended.production_kwh),
            note: t(CRITERION_NOTE[criterion]),
          })}
          right={
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone="solar">
                {sizing} {t("unit.kwc")}
              </Chip>
              <Chip tone="battery">
                {format.number(recommended.battery_kwh)} {t("unit.kwh")}
              </Chip>
              {/* The browser is the PDF writer: `window.print()` opens its own dialog, where the
                  reader saves the paginated sheet the print stylesheet lays out. It is an action of
                  the screen, so it stays off the sheet. */}
              <span className="no-print">
                <Button
                  variant="ghost"
                  onClick={() => {
                    window.print();
                  }}
                >
                  {t("results.export.label")}
                </Button>
              </span>
            </div>
          }
        />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label={t("results.recommendation.savings")}
            value={format.eur(recommended.savings_eur)}
            hint={t("results.recommendation.savingsHint", {
              withInstallation: format.eur(recommended.bill_with_eur),
              without: format.eur(recommended.bill_without_eur),
            })}
            tone="money"
            emphasis
          />
          <Stat
            label={t("results.recommendation.payback")}
            value={format.years(recommended.economics.payback_years)}
            hint={t("results.recommendation.paybackHint", {
              capex: format.eur(recommended.economics.capex_eur),
            })}
          />
          <Stat
            label={t("results.recommendation.netValue")}
            value={format.eurSigned(recommended.economics.npv_eur)}
            hint={t("results.recommendation.netValueHint", {
              years: format.number(study.settings.horizon_years ?? 25),
              rate: format.number(study.settings.discount_rate_pct ?? 4),
            })}
            tone={recommended.economics.npv_eur >= 0 ? "money" : "neutral"}
          />
          <Stat
            label={t("results.recommendation.lcoe")}
            value={
              recommended.economics.lcoe_eur_per_kwh === null
                ? "—"
                : `${format.number(recommended.economics.lcoe_eur_per_kwh, 3)} ${t("unit.eur")}`
            }
            hint={t("results.recommendation.lcoeHint")}
            tone="solar"
          />
        </div>
        <PaybackMeter
          years={recommended.economics.payback_years}
          horizon={study.settings.horizon_years ?? 25}
        />
      </div>
    </Card>
  );
};

/**
 * The quote the user already holds, set beside the study's own recommendation.
 *
 * A quote prices a job where the study prices a size: the question is not what the installation
 * should be, but whether this one, at this price, beats the configuration the study would pick.
 */
const QuoteSection = ({
  study,
  quote,
}: {
  readonly study: StudyResponse;
  readonly quote: QuoteOut;
}) => {
  const { t, format } = useI18n();

  const sizingOf = (kwc: number, battery: number): string =>
    battery > 0
      ? t("results.quote.sizingWithBattery", {
          kwc: format.kw(kwc),
          battery: format.kwhCapacity(battery),
        })
      : t("results.quote.sizingNoBattery", { kwc: format.kw(kwc) });

  const sizing = sizingOf(quote.kwc, quote.battery_kwh);
  const bestSizing = sizingOf(quote.best.kwc, quote.best.battery_kwh);
  // The market gap is a share of the reference price, so the direction reads as words instead of a
  // sign: a signed percentage next to a positive price is read the wrong way.
  const marketNote =
    Math.abs(quote.market_gap_pct) < 0.5
      ? t("results.quote.marketAtReference")
      : t(quote.market_gap_pct > 0 ? "results.quote.marketAbove" : "results.quote.marketBelow", {
          gap: format.pct(Math.abs(quote.market_gap_pct) / 100),
        });
  const paybackGap = quote.payback_gap_years ?? null;
  const bestPayback = format.years(quote.best.economics.payback_years);
  const paybackNote =
    paybackGap === null
      ? t("results.quote.paybackIncomparable")
      : Math.abs(paybackGap) < 0.05
        ? t("results.quote.paybackSame", { years: bestPayback })
        : t(paybackGap > 0 ? "results.quote.paybackMore" : "results.quote.paybackLess", {
            years: format.years(Math.abs(paybackGap)),
            reference: bestPayback,
          });

  return (
    <Card>
      <SectionTitle
        eyebrow={t("results.quote.eyebrow")}
        title={t("results.quote.title", { sizing, price: format.eur(quote.price_eur) })}
        hint={t("results.quote.hint", { best: bestSizing })}
        right={<Chip tone={VERDICT_TONE[quote.verdict]}>{t(VERDICT_LABEL[quote.verdict])}</Chip>}
      />
      <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={t("results.quote.price")}
          value={format.eur(quote.price_eur)}
          hint={t("results.quote.priceHint", {
            gap: format.eurSigned(quote.capex_gap_eur),
            capex: format.eur(quote.best.economics.capex_eur),
          })}
          emphasis
        />
        <Stat
          label={t("results.quote.pricePerKwc")}
          value={`${format.eur(quote.price_per_kwc_eur)}/${t("unit.kwc")}`}
          hint={t("results.quote.pricePerKwcHint", {
            note: marketNote,
            market: format.eur(quote.market_price_per_kwc_eur),
          })}
          tone={quote.market_gap_pct > 0.5 ? "neutral" : "money"}
        />
        <Stat
          label={t("results.recommendation.netValue")}
          value={format.eurSigned(quote.npv_gap_eur)}
          hint={t("results.quote.netValueHint", {
            quote: format.eurSigned(quote.scenario.economics.npv_eur),
            best: format.eurSigned(quote.best.economics.npv_eur),
            years: format.number(study.settings.horizon_years ?? 25),
          })}
          tone={quote.npv_gap_eur >= 0 ? "money" : "neutral"}
        />
        <Stat
          label={t("results.recommendation.payback")}
          value={format.years(quote.scenario.economics.payback_years)}
          hint={paybackNote}
        />
      </div>
      <div className="mt-5 grid gap-6 border-t border-white/5 pt-4 sm:grid-cols-2">
        <div className="flex flex-col gap-3">
          <Stat
            label={t("results.quote.coverage")}
            value={format.pct(quote.scenario.coverage_rate)}
            hint={t("results.quote.coverageHint", {
              kwh: format.kwh(quote.scenario.pv_covered_kwh),
            })}
            tone="grid"
          />
          <Progress value={quote.scenario.coverage_rate} tone="grid" />
        </div>
        <div className="flex flex-col gap-3">
          <Stat
            label={t("results.quote.selfConsumption")}
            value={format.pct(quote.scenario.self_consumption_rate)}
            hint={t("results.quote.selfConsumptionHint", {
              own: format.kwh(quote.scenario.self_consumed_kwh),
              production: format.kwh(quote.scenario.production_kwh),
            })}
            tone="solar"
          />
          <Progress value={quote.scenario.self_consumption_rate} tone="solar" />
        </div>
      </div>
      <div className="mt-5">
        <Callout tone={QUOTE_CALLOUT_TONE[quote.verdict]} title={t("results.calloutTitle")}>
          {quote.verdict_note}
        </Callout>
      </div>
    </Card>
  );
};

const FlowCards = ({ study }: { readonly study: StudyResponse }) => {
  const { t, format } = useI18n();
  const recommended = study.recommended;

  return (
    <Card>
      <SectionTitle
        eyebrow={t("results.energy.eyebrow")}
        title={t("results.energy.title")}
        hint={t("results.energy.hint", {
          consumed: format.kwh(recommended.consumption_kwh),
          injected: format.kwh(recommended.injected_kwh),
        })}
      />
      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Stat
            label={t("results.energy.selfConsumption")}
            value={format.pct(recommended.self_consumption_rate)}
            hint={t("results.energy.selfConsumptionHint", {
              own: format.kwh(recommended.self_consumed_kwh),
              production: format.kwh(recommended.production_kwh),
            })}
            tone="solar"
          />
          <Progress value={recommended.self_consumption_rate} tone="solar" />
          <Stat
            label={t("results.energy.coverage")}
            value={format.pct(recommended.coverage_rate)}
            hint={t("results.energy.coverageHint", {
              kwh: format.kwh(recommended.pv_covered_kwh),
            })}
            tone="grid"
          />
          <Progress value={recommended.coverage_rate} tone="grid" />
          <p className="text-[12px] leading-snug text-slate-400">
            {t("results.energy.surplus", {
              revenue: format.eur(recommended.injection_revenue_eur ?? 0),
            })}
          </p>
          {recommended.clipped_kwh > 0 ? (
            <p className="text-[12px] text-slate-400">
              {t("results.energy.clipped", { kwh: format.kwh(recommended.clipped_kwh) })}
            </p>
          ) : null}
        </div>
        <EnergyBalance
          production={recommended.production_kwh}
          selfConsumed={recommended.self_consumed_kwh}
          injected={recommended.injected_kwh}
          consumption={recommended.consumption_kwh}
          imported={recommended.imported_kwh}
        />
      </div>
    </Card>
  );
};

const YearSection = ({ study }: { readonly study: StudyResponse }) => {
  const { t, format } = useI18n();

  return (
    <Card>
      <SectionTitle
        eyebrow={t("results.year.eyebrow")}
        title={t("results.year.title")}
        hint={t("results.year.hint")}
        hideHintInPrint
      />
      <div className="mt-4">
        <YearOverview
          data={study.monthly.map((month) => ({
            production: month.production,
            selfConsumed: month.self_consumed,
            injected: month.injected,
            consumption: month.consumption,
          }))}
          caption={t("results.year.caption", {
            months: format.number(study.monthly.length),
          })}
        />
      </div>
      <div className="mt-5 border-t border-white/5 pt-4">
        <p className="mb-3 text-[11px] font-medium tracking-[0.2em] text-slate-400 uppercase">
          {t("results.year.detail")}
        </p>
        <MonthlyBars data={study.monthly.map(toMonthPoint)} height={180} />
      </div>
    </Card>
  );
};

const DaySection = ({ study }: { readonly study: StudyResponse }) => {
  const { t, format } = useI18n();
  const [month, setMonth] = useState(() => {
    const brightest = study.typical_days.reduce<TypicalDayOut | null>(
      (winner, day) =>
        winner === null ||
        day.production.reduce((sum, value) => sum + value, 0) >
          winner.production.reduce((sum, value) => sum + value, 0)
          ? day
          : winner,
      null
    );

    return brightest?.month ?? 6;
  });
  const day = study.typical_days.find((entry) => entry.month === month);

  return (
    <Card>
      <SectionTitle
        eyebrow={t("results.day.eyebrow")}
        title={t("results.day.title", { month: format.monthShort(month) })}
        hint={t("results.day.hint")}
        hideHintInPrint
      />
      {/* The month picker chooses what the sheet shows: on paper the title already names the month,
          so the buttons would only be a row of grey pills. */}
      <div className="no-print mt-4 flex flex-wrap gap-1.5">
        {study.typical_days.map((entry) => (
          <button
            key={entry.month}
            type="button"
            onClick={() => {
              setMonth(entry.month);
            }}
            aria-pressed={entry.month === month}
            className={`rounded-xl border px-2.5 py-1 text-[11px] tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:outline-none ${
              entry.month === month
                ? "border-amber-300/50 bg-amber-300/15 text-amber-100"
                : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-100"
            }`}
          >
            {format.monthShort(entry.month)}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {day === undefined ? null : (
          <DayProfile
            data={Array.from({ length: 24 }, (_, hour) => ({
              production: day.production[hour] ?? 0,
              consumption: day.consumption[hour] ?? 0,
              discharged: day.discharged[hour] ?? 0,
              imported: day.imported[hour] ?? 0,
            }))}
            caption={t("results.day.caption", { month: format.monthShort(month) })}
          />
        )}
      </div>
    </Card>
  );
};

const SizingSection = ({ study }: { readonly study: StudyResponse }) => {
  const { t, format } = useI18n();
  const battery = study.recommended.battery_kwh;
  const points = study.scenarios.filter((scenario) => scenario.battery_kwh === battery);

  return (
    <Card>
      <SectionTitle
        eyebrow={t("results.sizing.eyebrow")}
        title={t("results.sizing.title")}
        hint={t("results.sizing.hint", {
          years: format.number(study.settings.horizon_years ?? 25),
          battery:
            battery > 0
              ? t("results.sizing.withBattery", { battery: format.kwhCapacity(battery) })
              : t("results.sizing.noBattery"),
        })}
      />
      <div className="mt-4">
        <SizingCurve
          data={points.map((scenario: ScenarioOut) => ({
            kwc: scenario.kwc,
            npv: scenario.economics.npv_eur,
            savings: scenario.savings_eur,
            selected: scenario.kwc === study.recommended.kwc,
          }))}
        />
      </div>
    </Card>
  );
};

const BatterySection = ({ study }: { readonly study: StudyResponse }) => {
  const { t, format } = useI18n();
  const analysis = study.battery;

  return (
    <Card>
      <SectionTitle
        eyebrow={t("results.battery.eyebrow")}
        title={t("results.battery.title")}
        hint={t("results.battery.hint", { kwc: format.number(analysis.reference_kwc) })}
        right={
          <Chip tone={VERDICT_TONE[analysis.verdict]}>{t(VERDICT_LABEL[analysis.verdict])}</Chip>
        }
      />
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[520px] border-separate border-spacing-y-1.5 text-left">
          <thead>
            <tr className="text-[11px] tracking-[0.16em] text-slate-500 uppercase">
              <th className="pb-1 font-medium">{t("results.battery.capacity")}</th>
              <th className="pb-1 text-right font-medium">{t("results.battery.extraSavings")}</th>
              <th className="pb-1 text-right font-medium">{t("results.battery.extraCapex")}</th>
              <th className="pb-1 text-right font-medium">{t("results.battery.payback")}</th>
              <th className="pb-1 text-right font-medium">{t("results.battery.cycles")}</th>
              <th className="pb-1 text-right font-medium">{t("results.battery.verdict")}</th>
            </tr>
          </thead>
          <tbody>
            {analysis.rows.map((row) => (
              <tr key={row.battery_kwh} className="text-[13px] tabular-nums text-slate-200">
                <td className="rounded-l-xl bg-white/[0.03] py-2 pl-3 font-medium">
                  {row.battery_kwh === 0
                    ? t("results.battery.none")
                    : `${format.number(row.battery_kwh)} ${t("unit.kwh")}`}
                </td>
                <td className="bg-white/[0.03] py-2 text-right">
                  {row.battery_kwh === 0 ? "—" : format.eurSigned(row.extra_savings_eur)}
                </td>
                <td className="bg-white/[0.03] py-2 text-right">
                  {row.battery_kwh === 0 ? "—" : format.eur(row.extra_capex_eur)}
                </td>
                <td className="bg-white/[0.03] py-2 text-right">
                  {format.years(row.payback_years)}
                </td>
                <td className="bg-white/[0.03] py-2 text-right">
                  {row.battery_kwh === 0 ? "—" : format.number(Math.round(row.cycles_per_year))}
                </td>
                <td className="rounded-r-xl bg-white/[0.03] py-2 pr-3 text-right">
                  <Chip tone={VERDICT_TONE[row.verdict]}>{t(VERDICT_LABEL[row.verdict])}</Chip>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4">
        <Callout
          tone={analysis.verdict === "pertinente" ? "success" : "warn"}
          title={t("results.calloutTitle")}
        >
          {analysis.note}
        </Callout>
      </div>
    </Card>
  );
};

const TariffSection = ({ study }: { readonly study: StudyResponse }) => {
  const { t, format } = useI18n();
  const rows: readonly TariffComparisonOut[] = study.tariff_comparison ?? [];
  // Ranked on the bill each option would leave, never on the savings: two options do not start from
  // the same baseline, so the option with the biggest saving is not the cheapest one.
  const cheapest = rows.reduce<TariffComparisonOut | null>(
    (winner, row) => (winner === null || row.bill_with_eur < winner.bill_with_eur ? row : winner),
    null
  );

  return (
    <Card>
      <SectionTitle
        eyebrow={t("results.tariff.eyebrow")}
        title={t("results.tariff.title")}
        hint={t("results.tariff.hint")}
      />
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {rows.map((row) => (
          <div
            key={row.option}
            className={`flex flex-col gap-2 rounded-2xl border p-4 ${
              row.option === study.tariff.option
                ? "border-amber-300/40 bg-amber-300/[0.06]"
                : "border-white/10 bg-white/[0.03]"
            }`}
          >
            <p className="text-[11px] tracking-[0.16em] text-slate-400 uppercase">{row.label}</p>
            <p className="text-[22px] leading-none font-semibold tabular-nums text-slate-100">
              {format.eur(row.savings_eur)}
            </p>
            <p className="text-[12px] text-slate-400">
              {t("results.tariff.savingsNote", {
                subscription: format.eur(row.subscription_eur_per_year),
              })}
            </p>
            <p className="text-[12px] tabular-nums text-slate-500">
              {t("results.tariff.bill", {
                withInstallation: format.eur(row.bill_with_eur),
                without: format.eur(row.bill_without_eur),
              })}
            </p>
            {row.option === study.tariff.option ? (
              <Chip tone="solar">{t("results.tariff.yourOption")}</Chip>
            ) : null}
          </div>
        ))}
      </div>
      {cheapest === null ? null : (
        <p className="mt-3 text-[13px] text-slate-400">
          {cheapest.option === study.tariff.option
            ? t("results.tariff.cheapestAlready")
            : t("results.tariff.cheapestOther", {
                label: cheapest.label,
                bill: format.eur(cheapest.bill_with_eur),
                gap: format.eurSigned(study.recommended.bill_with_eur - cheapest.bill_with_eur),
              })}
        </p>
      )}
    </Card>
  );
};

const SourceNote = ({ study }: { readonly study: StudyResponse }) => {
  const { t, format } = useI18n();
  const planes = study.source.planes ?? [];

  return (
    <Callout
      tone={study.source.degraded ? "warn" : "info"}
      title={t(study.source.degraded ? "results.source.degradedTitle" : "results.source.title")}
    >
      {study.source.degraded
        ? `${study.source.reason ?? ""} ${study.source.note ?? ""}`
        : `${study.source.note ?? ""}`}{" "}
      {planes.length === 0
        ? null
        : planes.map((plane) => (
            <span key={`${plane.label ?? ""}-${plane.tilt_deg}-${plane.azimuth_deg}`}>
              {t("results.source.plane", {
                label: plane.label ?? t("form.location.roof"),
                tilt: format.number(plane.tilt_deg),
                azimuth: format.number(plane.azimuth_deg),
                share: format.number(Math.round(plane.share * 100)),
                perKwc: format.kwh(plane.annual_kwh_per_kwp),
              })}{" "}
            </span>
          ))}
      {t("results.source.consumption", {
        kwh: format.kwh(study.consumption.annual_kwh),
      })}
      {study.consumption.source === "csv"
        ? t("results.source.consumptionFile", {
            days: format.number(study.consumption.days_covered),
          })
        : t("results.source.consumptionProfile")}
    </Callout>
  );
};

/** Everything a finished study answers, from the verdict down to the weather's source. */
export const StudyResults = ({
  study,
  criterion,
}: {
  readonly study: StudyResponse;
  readonly criterion: Criterion;
}) => (
  <div className="flex flex-col gap-5">
    <ScenarioHeader study={study} criterion={criterion} />
    {study.quote === null || study.quote === undefined ? null : (
      <QuoteSection study={study} quote={study.quote} />
    )}
    <FlowCards study={study} />
    <YearSection study={study} />
    <DaySection study={study} />
    <SizingSection study={study} />
    <BatterySection study={study} />
    <TariffSection study={study} />
    <SourceNote study={study} />
  </div>
);
