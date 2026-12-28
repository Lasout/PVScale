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
import {
  formatEur,
  formatEurSigned,
  formatKwh,
  formatKwhCapacity,
  formatKw,
  formatPct,
  formatYears,
  monthShort,
} from "@/components/format";
import { Callout, Card, Chip, Progress, SectionTitle, Stat } from "@/components/ui";

export type Criterion = "npv" | "payback" | "coverage";

const VERDICT_LABEL = {
  pertinente: "Pertinente",
  a_arbitrer: "À arbitrer",
  non_pertinente: "Non pertinente",
  defavorable: "Défavorable",
  sans: "Sans batterie",
} as const;

const VERDICT_TONE = {
  pertinente: "money",
  a_arbitrer: "warn",
  non_pertinente: "danger",
  defavorable: "danger",
  sans: "neutral",
} as const;

const CRITERION_NOTE: Record<Criterion, string> = {
  npv: "la valeur créée sur la durée de vie",
  payback: "le retour sur investissement le plus court",
  coverage: "la plus grande installation encore rentable",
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
  const recommended = study.recommended;
  const withBattery = recommended.battery_kwh > 0;

  return (
    <Card className="relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-16 h-56 w-56 rounded-full bg-amber-400/20 blur-3xl"
      />
      <div className="relative flex flex-col gap-6">
        <SectionTitle
          eyebrow="Recommandation"
          title={
            withBattery
              ? `${recommended.kwc} kWc et ${recommended.battery_kwh} kWh de batterie`
              : `${recommended.kwc} kWc, sans batterie`
          }
          hint={`${formatKwh(recommended.production_kwh)} produits par an. Cette taille maximise ${CRITERION_NOTE[criterion]}.`}
          right={
            <div className="flex flex-wrap gap-2">
              <Chip tone="solar">{recommended.kwc} kWc</Chip>
              <Chip tone="battery">{recommended.battery_kwh} kWh</Chip>
            </div>
          }
        />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Économies"
            value={formatEur(recommended.savings_eur)}
            hint={`par an, ${formatEur(recommended.bill_with_eur)} de facture au lieu de ${formatEur(recommended.bill_without_eur)}`}
            tone="money"
            emphasis
          />
          <Stat
            label="Retour"
            value={formatYears(recommended.economics.payback_years)}
            hint={`pour ${formatEur(recommended.economics.capex_eur)} investis`}
          />
          <Stat
            label="Valeur nette"
            value={formatEurSigned(recommended.economics.npv_eur)}
            hint={`sur ${study.settings.horizon_years ?? 25} ans, à ${study.settings.discount_rate_pct ?? 4} %`}
            tone={recommended.economics.npv_eur >= 0 ? "money" : "neutral"}
          />
          <Stat
            label="Coût du kWh"
            value={
              recommended.economics.lcoe_eur_per_kwh === null
                ? "—"
                : `${recommended.economics.lcoe_eur_per_kwh.toFixed(3).replace(".", ",")} €`
            }
            hint="produit, sur la durée de vie"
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
  const sizing =
    quote.battery_kwh > 0
      ? `${formatKw(quote.kwc)} et ${formatKwhCapacity(quote.battery_kwh)} de batterie`
      : `${formatKw(quote.kwc)}, sans batterie`;
  const bestSizing =
    quote.best.battery_kwh > 0
      ? `${formatKw(quote.best.kwc)} et ${formatKwhCapacity(quote.best.battery_kwh)} de batterie`
      : `${formatKw(quote.best.kwc)}, sans batterie`;
  // The market gap is a share of the reference price, so the direction reads as words instead of a
  // sign: a signed percentage next to a positive price is read the wrong way.
  const marketNote =
    Math.abs(quote.market_gap_pct) < 0.5
      ? "au prix de référence"
      : `${formatPct(Math.abs(quote.market_gap_pct) / 100)} ${
          quote.market_gap_pct > 0 ? "plus cher" : "moins cher"
        } que le prix de référence`;
  const paybackGap = quote.payback_gap_years ?? null;
  const paybackNote =
    paybackGap === null
      ? "retour non comparable : l'une des deux configurations ne se rembourse pas dans l'horizon"
      : Math.abs(paybackGap) < 0.05
        ? `le même retour que la recommandation (${formatYears(quote.best.economics.payback_years)})`
        : `${formatYears(Math.abs(paybackGap))} ${
            paybackGap > 0 ? "de plus" : "de moins"
          } que la recommandation (${formatYears(quote.best.economics.payback_years)})`;

  return (
    <Card>
      <SectionTitle
        eyebrow="Votre devis"
        title={`Ce que vaut ce devis : ${sizing} à ${formatEur(quote.price_eur)}`}
        hint={`Le devis est simulé heure par heure à son propre prix, pas au modèle de coût de l'étude, puis mis en regard de la configuration recommandée : ${bestSizing}.`}
        right={<Chip tone={VERDICT_TONE[quote.verdict]}>{VERDICT_LABEL[quote.verdict]}</Chip>}
      />
      <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Prix du devis"
          value={formatEur(quote.price_eur)}
          hint={`${formatEurSigned(quote.capex_gap_eur)} par rapport au coût de la recommandation (${formatEur(quote.best.economics.capex_eur)})`}
          emphasis
        />
        <Stat
          label="Prix par kWc"
          value={`${formatEur(quote.price_per_kwc_eur)}/kWc`}
          hint={`${marketNote} (${formatEur(quote.market_price_per_kwc_eur)}/kWc)`}
          tone={quote.market_gap_pct > 0.5 ? "neutral" : "money"}
        />
        <Stat
          label="Valeur nette"
          value={formatEurSigned(quote.npv_gap_eur)}
          hint={`${formatEurSigned(quote.scenario.economics.npv_eur)} pour le devis, ${formatEurSigned(quote.best.economics.npv_eur)} pour la recommandation, sur ${study.settings.horizon_years ?? 25} ans`}
          tone={quote.npv_gap_eur >= 0 ? "money" : "neutral"}
        />
        <Stat
          label="Retour"
          value={formatYears(quote.scenario.economics.payback_years)}
          hint={paybackNote}
        />
      </div>
      <div className="mt-5 grid gap-6 border-t border-white/5 pt-4 sm:grid-cols-2">
        <div className="flex flex-col gap-3">
          <Stat
            label="Couverture du devis"
            value={formatPct(quote.scenario.coverage_rate)}
            hint={`${formatKwh(quote.scenario.pv_covered_kwh)} de votre consommation`}
            tone="grid"
          />
          <Progress value={quote.scenario.coverage_rate} tone="grid" />
        </div>
        <div className="flex flex-col gap-3">
          <Stat
            label="Autoconsommation du devis"
            value={formatPct(quote.scenario.self_consumption_rate)}
            hint={`${formatKwh(quote.scenario.self_consumed_kwh)} sur ${formatKwh(quote.scenario.production_kwh)} produits`}
            tone="solar"
          />
          <Progress value={quote.scenario.self_consumption_rate} tone="solar" />
        </div>
      </div>
      <div className="mt-5">
        <Callout tone={QUOTE_CALLOUT_TONE[quote.verdict]} title="Lecture">
          {quote.verdict_note}
        </Callout>
      </div>
    </Card>
  );
};

const FlowCards = ({ study }: { readonly study: StudyResponse }) => {
  const recommended = study.recommended;

  return (
    <Card>
      <SectionTitle
        eyebrow="Énergie"
        title="Où va votre production"
        hint={`${formatKwh(recommended.consumption_kwh)} consommés, ${formatKwh(recommended.injected_kwh)} injectés sur le réseau.`}
      />
      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Stat
            label="Autoconsommation"
            value={formatPct(recommended.self_consumption_rate)}
            hint={`${formatKwh(recommended.self_consumed_kwh)} sur ${formatKwh(recommended.production_kwh)} produits`}
            tone="solar"
          />
          <Progress value={recommended.self_consumption_rate} tone="solar" />
          <Stat
            label="Couverture"
            value={formatPct(recommended.coverage_rate)}
            hint={`${formatKwh(recommended.pv_covered_kwh)} de votre consommation`}
            tone="grid"
          />
          <Progress value={recommended.coverage_rate} tone="grid" />
          <p className="text-[12px] leading-snug text-slate-400">
            Le surplus vendu rapporte {formatEur(recommended.injection_revenue_eur ?? 0)} par an ; la
            facture affichée en est nette.
          </p>
          {recommended.clipped_kwh > 0 ? (
            <p className="text-[12px] text-slate-400">
              {formatKwh(recommended.clipped_kwh)} écrêtés par l'onduleur.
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

const YearSection = ({ study }: { readonly study: StudyResponse }) => (
  <Card>
    <SectionTitle
      eyebrow="Saisonnalité"
      title="Une année de production, une année de consommation"
      hint="La surface garde ce qui est consommé sur place, la hachure montre ce qui part sur le réseau, la courbe rappelle la consommation. Survolez un mois — ou tabulez jusqu'au graphique et utilisez les flèches — pour lire ses chiffres."
    />
    <div className="mt-4">
      <YearOverview
        data={study.monthly.map((month) => ({
          production: month.production,
          selfConsumed: month.self_consumed,
          injected: month.injected,
          consumption: month.consumption,
        }))}
        caption={`Répartition mensuelle sur ${study.monthly.length} mois`}
      />
    </div>
    <div className="mt-5 border-t border-white/5 pt-4">
      <p className="mb-3 text-[11px] font-medium tracking-[0.2em] text-slate-400 uppercase">
        Détail mois par mois
      </p>
      <MonthlyBars data={study.monthly.map(toMonthPoint)} height={180} />
    </div>
  </Card>
);

const DaySection = ({ study }: { readonly study: StudyResponse }) => {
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
        eyebrow="Journée type"
        title={`24 heures moyennes en ${monthShort(month)}`}
        hint="Production, consommation, décharge de la batterie et appels au réseau, heure par heure. Survolez pour lire une heure précise, ou déplacez le curseur aux flèches du clavier."
      />
      <div className="mt-4 flex flex-wrap gap-1.5">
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
            {monthShort(entry.month)}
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
            caption={`Moyenne des journées de ${monthShort(month)}`}
          />
        )}
      </div>
    </Card>
  );
};

const SizingSection = ({ study }: { readonly study: StudyResponse }) => {
  const battery = study.recommended.battery_kwh;
  const points = study.scenarios.filter((scenario) => scenario.battery_kwh === battery);

  return (
    <Card>
      <SectionTitle
        eyebrow="Dimensionnement"
        title="La valeur créée selon la puissance"
        hint={`Valeur nette à ${study.settings.horizon_years ?? 25} ans${
          battery > 0 ? `, avec ${battery} kWh de batterie` : ", sans batterie"
        }. Le point entouré est celui retenu ; sous zéro, l'installation coûte plus qu'elle ne rapporte.`}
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
  const analysis = study.battery;

  return (
    <Card>
      <SectionTitle
        eyebrow="Batterie"
        title="Faut-il stocker ?"
        hint={`Ce que chaque capacité ajoute à une installation de ${analysis.reference_kwc} kWc, la puissance qui couvre votre consommation annuelle.`}
        right={<Chip tone={VERDICT_TONE[analysis.verdict]}>{VERDICT_LABEL[analysis.verdict]}</Chip>}
      />
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[520px] border-separate border-spacing-y-1.5 text-left">
          <thead>
            <tr className="text-[11px] tracking-[0.16em] text-slate-500 uppercase">
              <th className="pb-1 font-medium">Capacité</th>
              <th className="pb-1 text-right font-medium">Gain / an</th>
              <th className="pb-1 text-right font-medium">Prix</th>
              <th className="pb-1 text-right font-medium">Retour</th>
              <th className="pb-1 text-right font-medium">Cycles</th>
              <th className="pb-1 text-right font-medium">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {analysis.rows.map((row) => (
              <tr key={row.battery_kwh} className="text-[13px] tabular-nums text-slate-200">
                <td className="rounded-l-xl bg-white/[0.03] py-2 pl-3 font-medium">
                  {row.battery_kwh === 0 ? "Sans" : `${row.battery_kwh} kWh`}
                </td>
                <td className="bg-white/[0.03] py-2 text-right">
                  {row.battery_kwh === 0 ? "—" : formatEurSigned(row.extra_savings_eur)}
                </td>
                <td className="bg-white/[0.03] py-2 text-right">
                  {row.battery_kwh === 0 ? "—" : formatEur(row.extra_capex_eur)}
                </td>
                <td className="bg-white/[0.03] py-2 text-right">{formatYears(row.payback_years)}</td>
                <td className="bg-white/[0.03] py-2 text-right">
                  {row.battery_kwh === 0 ? "—" : Math.round(row.cycles_per_year)}
                </td>
                <td className="rounded-r-xl bg-white/[0.03] py-2 pr-3 text-right">
                  <Chip tone={VERDICT_TONE[row.verdict]}>{VERDICT_LABEL[row.verdict]}</Chip>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4">
        <Callout tone={analysis.verdict === "pertinente" ? "success" : "warn"} title="Lecture">
          {analysis.note}
        </Callout>
      </div>
    </Card>
  );
};

const TariffSection = ({ study }: { readonly study: StudyResponse }) => {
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
        eyebrow="Tarif"
        title="La même installation, sur les trois options"
        hint="Un kWh autoconsommé vaut le prix qu'il évite : moins le kWh est cher, moins le solaire rapporte."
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
              {formatEur(row.savings_eur)}
            </p>
            <p className="text-[12px] text-slate-400">
              d'économies par an · abonnement {formatEur(row.subscription_eur_per_year)}
            </p>
            <p className="text-[12px] tabular-nums text-slate-500">
              facture {formatEur(row.bill_with_eur)} au lieu de {formatEur(row.bill_without_eur)}
            </p>
            {row.option === study.tariff.option ? <Chip tone="solar">Votre option</Chip> : null}
          </div>
        ))}
      </div>
      {cheapest === null ? null : (
        <p className="mt-3 text-[13px] text-slate-400">
          {cheapest.option === study.tariff.option
            ? "Votre option tarifaire laisse déjà la facture la plus basse pour cette installation."
            : `Avec cette installation, l'option « ${cheapest.label} » laisserait une facture de ${formatEur(
                cheapest.bill_with_eur
              )}, soit ${formatEurSigned(
                study.recommended.bill_with_eur - cheapest.bill_with_eur
              )} de moins par an.`}
        </p>
      )}
    </Card>
  );
};

const SourceNote = ({ study }: { readonly study: StudyResponse }) => {
  const planes = study.source.planes ?? [];

  return (
    <Callout
      tone={study.source.degraded ? "warn" : "info"}
      title={study.source.degraded ? "Production estimée localement" : "Source de production"}
    >
      {study.source.degraded
        ? `${study.source.reason ?? ""} ${study.source.note ?? ""}`
        : `${study.source.note ?? ""}`}{" "}
      {planes.length === 0 ? null : (
        <>
          {planes.map((plane) => (
            <span key={`${plane.label ?? ""}-${plane.tilt_deg}-${plane.azimuth_deg}`}>
              {plane.label ?? "Pan"} : {plane.tilt_deg}° / {plane.azimuth_deg}°,{" "}
              {Math.round(plane.share * 100)} % de la puissance,{" "}
              {formatKwh(plane.annual_kwh_per_kwp)} par kWc.{" "}
            </span>
          ))}
        </>
      )}
      Consommation : {formatKwh(study.consumption.annual_kwh)} par an
      {study.consumption.source === "csv"
        ? `, lue dans un export de ${study.consumption.days_covered} jours.`
        : ", profil reconstitué."}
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
