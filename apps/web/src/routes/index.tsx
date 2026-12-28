import { queryOptions, useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import type { ChangeEvent } from "react";

import { tariffsQuery } from "@/api/catalog";
import type { Catalog, TariffOption } from "@/api/catalog";
import { consumptionAnalyse, studyPreview, studyRun } from "@/api/generated/sdk.gen";
import type {
  BatterySettingsSpec,
  ConsumptionAnalyseResponse,
  ConsumptionSpec,
  StudyRequest,
  StudyResponse,
} from "@/api/generated/types.gen";
import { unwrap } from "@/api/unwrap";
import { LocaleSwitch } from "@/components/locale-switch";
import { LocationPicker } from "@/components/location-picker";
import { PrintHeader } from "@/components/print-header";
import type { Site } from "@/components/location-picker";
import { StudyResults } from "@/components/study-results";
import type { Criterion } from "@/components/study-results";
import {
  Button,
  Callout,
  Card,
  Chip,
  Field,
  NumberInput,
  SectionTitle,
  Segmented,
  Slider,
  Spinner,
  Stat,
  Toggle,
} from "@/components/ui";
import type { MessageKey } from "@/i18n";
import { useI18n } from "@/i18n/provider";

type ConsumptionMode = "profile" | "annual" | "csv";
type CsvUnit = "auto" | "w" | "kw" | "wh" | "kwh_step" | "kwh_index";

const DEFAULT_SITE: Site = {
  latitude: 45.764,
  longitude: 4.8357,
  label: "Lyon, Rhône",
};

/** The orientations the form offers, each with the key of the word it reads as. */
const AZIMUTHS: readonly { readonly value: string; readonly label: MessageKey }[] = [
  { value: "-90", label: "form.azimuth.east" },
  { value: "-45", label: "form.azimuth.southEast" },
  { value: "0", label: "form.azimuth.south" },
  { value: "45", label: "form.azimuth.southWest" },
  { value: "90", label: "form.azimuth.west" },
];

const OPTION_HINTS: Record<TariffOption, MessageKey> = {
  base: "form.tariff.optionBaseHint",
  hphc: "form.tariff.optionHphcHint",
  tempo: "form.tariff.optionTempoHint",
};

const MODE_HINTS: Record<ConsumptionMode, MessageKey> = {
  profile: "form.mode.profileHint",
  annual: "form.mode.annualHint",
  csv: "form.mode.csvHint",
};

/** What the file analysis says it recognised as the unit of a value. */
const DETECTED_UNIT_LABELS: Record<string, MessageKey> = {
  w: "form.csv.detected.w",
  kw: "form.csv.detected.kw",
  wh: "form.csv.detected.wh",
  kwh_step: "form.csv.detected.kwhStep",
  kwh_index: "form.csv.detected.kwhIndex",
};

const CRITERIA: readonly {
  readonly value: Criterion;
  readonly label: MessageKey;
  readonly hint: MessageKey;
}[] = [
  {
    value: "coverage",
    label: "form.install.criterionCoverage",
    hint: "form.install.criterionCoverageHint",
  },
  { value: "npv", label: "form.install.criterionNpv", hint: "form.install.criterionNpvHint" },
  {
    value: "payback",
    label: "form.install.criterionPayback",
    hint: "form.install.criterionPaybackHint",
  },
];

/** One roof plane as the form holds it: degrees, and a share in whole percent. */
interface Plane {
  readonly tilt: number;
  readonly azimuth: number;
  readonly share: number;
}

const FIRST_PLANE: Plane = { tilt: 30, azimuth: 0, share: 100 };

/**
 * A plane as the API takes it. Its label is a word the reader will see again in the source note, so
 * it comes from the page's language like every other word.
 */
const toPlaneSpec = (plane: Plane, label: string) => ({
  tilt_deg: plane.tilt,
  azimuth_deg: plane.azimuth,
  share: plane.share / 100,
  label,
});

const previewQuery = (site: Site, planes: readonly Plane[], year: number) =>
  queryOptions({
    queryKey: ["preview", site.latitude, site.longitude, planes, year],
    queryFn: async () =>
      unwrap(
        studyPreview({
          body: {
            location: { latitude: site.latitude, longitude: site.longitude, label: site.label },
            plant: {
              planes: planes.map((plane, index) =>
                toPlaneSpec(plane, `Pan ${String(index + 1)}`)
              ),
              system_losses_pct: 14,
              mounting: "free",
            },
            year,
          },
          throwOnError: true,
        })
      ),
    staleTime: 10 * 60 * 1000,
  });

/**
 * A meter export's text, decoded from whatever the portal wrote.
 *
 * Energy portals still ship ISO-8859-1 files (accents then read as U+FFFD) and the odd UTF-16 one
 * (every other byte a NUL, which no CSV parser survives). The byte-order mark decides when there is
 * one, and a failed UTF-8 decode falls back to Latin-1 rather than to a file the parser refuses.
 */
const readTextFile = async (file: File): Promise<string> => {
  const bytes = new Uint8Array(await file.arrayBuffer());

  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    try {
      return new TextDecoder("utf-16be").decode(bytes);
    } catch {
      return new TextDecoder("utf-16le").decode(bytes);
    }
  }

  const utf8 = new TextDecoder("utf-8").decode(bytes);

  return utf8.includes("\uFFFD") ? new TextDecoder("iso-8859-1").decode(bytes) : utf8.replace(/^\uFEFF/u, "");
};

const SolarMark = () => (
  <span
    aria-hidden="true"
    className="flex h-9 w-9 items-center justify-center rounded-2xl bg-linear-to-br from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-lg shadow-amber-500/20"
  >
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6" strokeLinecap="round" />
    </svg>
  </span>
);

const Header = ({ catalog }: { readonly catalog: Catalog | undefined }) => {
  const { t } = useI18n();

  return (
    <header className="no-print sticky top-0 z-20 border-b border-white/5 bg-[#070b16]/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <SolarMark />
          <div className="flex flex-col">
            <span className="text-[15px] leading-none font-semibold tracking-tight text-slate-100">
              PVScale
            </span>
            <span className="text-[11px] text-slate-500">{t("app.tagline")}</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Chip tone="neutral">
            {t("header.tariffs", {
              date: catalog === undefined ? "…" : catalog.effective_date,
            })}
          </Chip>
          <a
            href="/methode"
            className="rounded-xl border border-white/10 px-3 py-1.5 text-[12px] text-slate-300 transition-colors hover:border-amber-300/40 hover:text-amber-100 focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:outline-none"
          >
            {t("app.methodTitle")}
          </a>
          <LocaleSwitch />
        </div>
      </div>
    </header>
  );
};

const StudyPage = () => {
  const { t, format, locale } = useI18n();
  const [site, setSite] = useState<Site>(DEFAULT_SITE);
  const [planes, setPlanes] = useState<readonly Plane[]>([FIRST_PLANE]);

  const [mode, setMode] = useState<ConsumptionMode>("profile");
  const [annualKwh, setAnnualKwh] = useState(4500);
  // A file's own total is authoritative; the field only overrides it when the user types in it,
  // which is what a three-day export needs to be rescaled to the real year.
  const [annualEdited, setAnnualEdited] = useState(false);
  const [electricHeating, setElectricHeating] = useState(false);
  const [workFromHome, setWorkFromHome] = useState(false);
  const [nightWaterHeater, setNightWaterHeater] = useState(false);
  const [occupants, setOccupants] = useState(2);
  const [flexibleShare, setFlexibleShare] = useState(0.15);
  const [csvText, setCsvText] = useState<string | null>(null);
  const [csvName, setCsvName] = useState<string | null>(null);
  const [csvUnit, setCsvUnit] = useState<CsvUnit>("auto");
  const [csvReport, setCsvReport] = useState<ConsumptionAnalyseResponse | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);

  const [option, setOption] = useState<TariffOption>("hphc");
  const [kva, setKva] = useState(9);
  const [hcPreset, setHcPreset] = useState("nuit_23_07");

  const [capexPerKwc, setCapexPerKwc] = useState(2100);
  const [fixedCost, setFixedCost] = useState(1200);
  const [batteryCapex, setBatteryCapex] = useState(800);
  const [criterion, setCriterion] = useState<Criterion>("coverage");
  const [arbitrage, setArbitrage] = useState(false);

  // A quote the user already holds: its price and its sizes are fixed, so the study evaluates it as
  // it stands instead of pricing a size of its own.
  const [quoteEnabled, setQuoteEnabled] = useState(false);
  const [quotePrice, setQuotePrice] = useState(14000);
  const [quoteKwc, setQuoteKwc] = useState(6);
  const [quoteBattery, setQuoteBattery] = useState(0);

  const [study, setStudy] = useState<StudyResponse | null>(null);
  // When the answer arrived: `StudyResponse` carries no date of its own, and the printed sheet
  // names the day it was asked for.
  const [studyAt, setStudyAt] = useState<Date | null>(null);

  const year = 2021;
  const catalog = useQuery(tariffsQuery);
  const preview = useQuery(previewQuery(site, planes, year));

  const analyse = useMutation({
    mutationFn: async (text: string) =>
      unwrap(
        consumptionAnalyse({
          body: {
            csv_text: text,
            year,
            csv_unit: csvUnit,
            location: { latitude: site.latitude, longitude: site.longitude, label: site.label },
            annual_kwh: annualEdited ? annualKwh : null,
            // The warnings this answers with are sentences: the API writes them in this language.
            locale,
          },
          throwOnError: true,
        })
      ),
    onSuccess: (result) => {
      setCsvReport(result);
      setCsvError(null);
      // The field follows what the file says, so the figure the user reads is the one the study
      // will use. A total they typed themselves before dropping the file is theirs to keep.
      if (!annualEdited) {
        setAnnualKwh(Math.round(result.consumption.annual_kwh));
      }
    },
    onError: (error: Error) => {
      setCsvReport(null);
      setCsvError(error.message);
    },
  });

  const run = useMutation({
    mutationFn: async (body: StudyRequest) => unwrap(studyRun({ body, throwOnError: true })),
    onSuccess: (result) => {
      setStudy(result);
      setStudyAt(new Date());
      document.getElementById("resultats")?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
  });

  const chosenOption = catalog.data?.options.find((entry) => entry.id === option);
  const kvaChoices = chosenOption?.kva ?? [9];
  const effectiveKva = kvaChoices.includes(kva) ? kva : (kvaChoices[kvaChoices.length - 1] ?? 9);

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file === undefined) {
      return;
    }
    const text = await readTextFile(file);
    setCsvText(text);
    setCsvName(file.name);
    setMode("csv");

    if (text.trim() !== "") {
      analyse.mutate(text);
    }
  };

  /** Splits 100 % evenly across the planes, keeping whole percents. */
  const equalShares = (current: readonly Plane[]): readonly Plane[] => {
    const each = Math.floor(100 / current.length);
    let leftover = 100 - each * current.length;

    return current.map((plane) => {
      const bonus = leftover > 0 ? 1 : 0;
      leftover -= bonus;

      return { ...plane, share: each + bonus };
    });
  };

  const addPlane = () => {
    setPlanes((current) =>
      current.length >= 4
        ? current
        : equalShares([...current, { tilt: 30, azimuth: 45, share: 0 }])
    );
  };

  const removePlane = (index: number) => {
    setPlanes((current) =>
      current.length <= 1 ? current : equalShares(current.filter((_, position) => position !== index))
    );
  };

  const updatePlane = (index: number, patch: Partial<Plane>) => {
    setPlanes((current) =>
      current.map((plane, position) => (position === index ? { ...plane, ...patch } : plane))
    );
  };

  const setShare = (index: number, share: number) => {
    setPlanes((current) => {
      if (current.length < 2) {
        return current;
      }
      const clamped = Math.max(5, Math.min(95, Math.round(share)));
      const each = Math.floor((100 - clamped) / (current.length - 1));
      let leftover = 100 - clamped - each * (current.length - 1);

      return current.map((plane, position) => {
        if (position === index) {
          return { ...plane, share: clamped };
        }
        const bonus = leftover > 0 ? 1 : 0;
        leftover -= bonus;

        return { ...plane, share: each + bonus };
      });
    });
  };

  const submit = () => {
    const consumption: ConsumptionSpec = {
      mode,
      annual_kwh: annualEdited ? annualKwh : null,
      csv_text: mode === "csv" ? csvText : null,
      csv_unit: csvUnit,
      csv_has_header: null,
      flexible_share: flexibleShare,
      profile: {
        electric_heating: electricHeating,
        work_from_home: workFromHome,
        night_water_heater: nightWaterHeater,
        occupants,
      },
    };
    const battery: BatterySettingsSpec = {
      arbitrage: option === "tempo" ? arbitrage : false,
      round_trip_efficiency: 0.9,
      depth_of_discharge: 0.9,
    };
    run.mutate({
      // The verdicts, the notes and the warnings this answers with are sentences the API writes:
      // it gets the page's language so they arrive in it, figures included.
      locale,
      location: { latitude: site.latitude, longitude: site.longitude, label: site.label },
      plant: {
        planes: planes.map((plane, index) =>
          toPlaneSpec(plane, t("form.location.planeName", { index: format.number(index + 1) }))
        ),
        system_losses_pct: 14,
        mounting: "free",
        inverter_kw: null,
        usable_area_m2: null,
      },
      consumption,
      tariff: {
        option,
        kva: effectiveKva,
        hc_preset: hcPreset,
        custom_hc_hours: null,
        injection_price_eur_per_kwh: catalog.data?.injection.eur_per_kwh ?? 0.011,
      },
      cost: {
        capex_per_kwc: capexPerKwc,
        fixed_cost_eur: fixedCost,
        battery_capex_per_kwh: batteryCapex,
        discount_rate_pct: 4,
        price_escalation_pct: 2,
        horizon_years: 25,
        om_pct_per_year: 1,
      },
      sizing: {
        kwc_min: 1,
        kwc_max: 12,
        kwc_step: 1,
        battery_options: [0, 2, 4, 6, 10],
        criterion,
      },
      battery,
      quote: quoteEnabled
        ? { price_eur: quotePrice, kwc: quoteKwc, battery_kwh: quoteBattery }
        : null,
      year,
    });
  };

  const previewSource = preview.data?.source;
  const perKwc = preview.data?.annual_kwh_per_kwp;
  const detectedUnit = csvReport?.consumption.detected_unit;
  const detectedUnitKey = detectedUnit === undefined ? undefined : DETECTED_UNIT_LABELS[detectedUnit];

  return (
    <div className="min-h-full text-slate-100">
      <Header catalog={catalog.data} />

      <main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6">
        {study === null || studyAt === null ? null : <PrintHeader site={site.label} at={studyAt} />}

        {/* The hero introduces the form: on paper the study is the document, so it starts here. */}
        <section className="no-print flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone="solar">{t("hero.chip.pvgis")}</Chip>
            <Chip tone="money">{t("hero.chip.tariffs")}</Chip>
            <Chip tone="battery">{t("hero.chip.simulation")}</Chip>
          </div>
          <h1 className="max-w-3xl text-balance text-4xl leading-[1.05] font-semibold tracking-tight sm:text-5xl">
            {t("hero.title")}
            <span className="bg-linear-to-r from-amber-300 via-amber-400 to-orange-500 bg-clip-text text-transparent">
              {t("hero.titleAccent")}
            </span>
          </h1>
          <p className="max-w-2xl text-[15px] leading-relaxed text-slate-400">{t("hero.intro")}</p>
        </section>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_336px]">
          {/* The form is what the reader typed: the sheet keeps its results, not the fields. */}
          <div className="no-print flex flex-col gap-5">
            <Card as="section">
              <SectionTitle
                eyebrow={t("form.location.eyebrow")}
                title={t("form.location.title")}
                hint={t("form.location.hint")}
                right={
                  planes.length >= 4 ? null : (
                    <Button variant="ghost" onClick={addPlane}>
                      {t("form.location.addPlane")}
                    </Button>
                  )
                }
              />
              <div className="mt-5 flex flex-col gap-5">
                <LocationPicker site={site} onChange={setSite} />

                {planes.map((plane, index) => (
                  <div
                    key={index}
                    className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-[11px] font-medium tracking-[0.2em] text-amber-300/80 uppercase">
                        {planes.length > 1
                          ? t("form.location.plane", {
                              index: format.number(index + 1),
                              share: format.number(plane.share),
                            })
                          : t("form.location.roof")}
                      </p>
                      {planes.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => {
                            removePlane(index);
                          }}
                          className="rounded-lg px-2 py-1 text-[12px] text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-rose-300 focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:outline-none"
                        >
                          {t("form.location.remove")}
                        </button>
                      ) : null}
                    </div>
                    <Field
                      label={t("form.location.tilt")}
                      htmlFor={`tilt-${String(index)}`}
                      hint={t("form.location.tiltHint")}
                    >
                      <Slider
                        id={`tilt-${String(index)}`}
                        value={plane.tilt}
                        onChange={(value) => {
                          updatePlane(index, { tilt: value });
                        }}
                        min={0}
                        max={75}
                        step={5}
                        unit="°"
                      />
                    </Field>
                    <Field
                      label={t("form.location.orientation")}
                      hint={t("form.location.orientationHint")}
                    >
                      <Segmented
                        id={`azimuth-${String(index)}`}
                        value={String(plane.azimuth)}
                        options={AZIMUTHS.map((entry) => ({
                          value: entry.value,
                          label: t(entry.label),
                        }))}
                        onChange={(value) => {
                          updatePlane(index, { azimuth: Number(value) });
                        }}
                      />
                    </Field>
                    {planes.length > 1 ? (
                      <Field
                        label={t("form.location.share")}
                        htmlFor={`share-${String(index)}`}
                        hint={t("form.location.shareHint")}
                      >
                        <Slider
                          id={`share-${String(index)}`}
                          value={plane.share}
                          onChange={(value) => {
                            setShare(index, value);
                          }}
                          min={5}
                          max={95}
                          step={5}
                          unit="%"
                        />
                      </Field>
                    ) : null}
                  </div>
                ))}
              </div>
            </Card>

            <Card as="section">
              <SectionTitle
                eyebrow={t("form.consumption.eyebrow")}
                title={t("form.consumption.title")}
                hint={t("form.consumption.hint")}
              />
              <div className="mt-5 flex flex-col gap-5">
                <Segmented
                  id="mode"
                  value={mode}
                  options={[
                    { value: "profile", label: t("form.mode.profile"), hint: t(MODE_HINTS.profile) },
                    { value: "annual", label: t("form.mode.annual"), hint: t(MODE_HINTS.annual) },
                    { value: "csv", label: t("form.mode.csv"), hint: t(MODE_HINTS.csv) },
                  ]}
                  onChange={setMode}
                />

                {mode === "csv" ? (
                  <div className="flex flex-col gap-3">
                    <label
                      htmlFor="csv"
                      className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl border border-dashed border-white/15 bg-white/[0.03] px-4 py-6 text-center transition-colors hover:border-amber-300/40 hover:bg-amber-300/[0.05]"
                    >
                      <span className="text-[13px] font-medium text-slate-200">
                        {csvName ?? t("form.csv.drop")}
                      </span>
                      <span className="text-[12px] text-slate-500">{t("form.csv.dropHint")}</span>
                      <input
                        id="csv"
                        type="file"
                        accept=".csv,.txt,text/csv,text/plain"
                        className="sr-only"
                        onChange={(event) => {
                          void onFile(event);
                        }}
                      />
                    </label>
                    {analyse.isPending ? <Spinner label={t("form.csv.reading")} /> : null}
                    {csvError === null ? null : (
                      <Callout tone="danger" title={t("form.csv.refused")}>
                        {csvError}
                      </Callout>
                    )}
                    {csvReport === null ? null : (
                      <Callout tone="success" title={t("form.csv.read")}>
                        {t("form.csv.readSummary", {
                          total: format.kwh(csvReport.consumption.annual_kwh),
                          step: format.number(csvReport.consumption.step_minutes),
                          unit:
                            detectedUnitKey === undefined
                              ? String(detectedUnit)
                              : t(detectedUnitKey),
                          days: format.number(csvReport.consumption.days_covered),
                        })}
                        {(csvReport.consumption.warnings ?? []).length === 0
                          ? ""
                          : ` ${(csvReport.consumption.warnings ?? []).join(" ")}`}
                      </Callout>
                    )}
                    <Field
                      label={t("form.csv.unit")}
                      htmlFor="csv-unit"
                      hint={t("form.csv.unitHint")}
                    >
                      <Segmented
                        id="csv-unit"
                        value={csvUnit}
                        options={[
                          { value: "auto", label: t("form.csv.unitAuto") },
                          { value: "w", label: t("form.csv.unitW") },
                          { value: "kw", label: t("form.csv.unitKw") },
                          { value: "kwh_step", label: t("form.csv.unitKwhStep") },
                          { value: "kwh_index", label: t("form.csv.unitKwhIndex") },
                        ]}
                        onChange={setCsvUnit}
                      />
                    </Field>
                  </div>
                ) : null}

                <Field
                  label={t("form.consumption.annual")}
                  htmlFor="annual"
                  hint={
                    mode === "csv"
                      ? csvReport === null
                        ? t("form.consumption.annualHintFileEmpty")
                        : t("form.consumption.annualHintFileKnown", {
                            total: format.kwh(csvReport.consumption.annual_kwh),
                          })
                      : t("form.consumption.annualHint")
                  }
                  suffix={mode === "csv" ? t("form.consumption.annualSuffix") : undefined}
                >
                  <NumberInput
                    id="annual"
                    value={annualKwh}
                    onChange={(value) => {
                      setAnnualKwh(value);
                      setAnnualEdited(true);
                    }}
                    min={100}
                    max={30000}
                    step={100}
                    unit="kWh"
                  />
                </Field>

                {mode === "profile" ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Toggle
                      id="heating"
                      checked={electricHeating}
                      onChange={setElectricHeating}
                      label={t("form.consumption.heating")}
                      hint={t("form.consumption.heatingHint")}
                    />
                    <Toggle
                      id="wfh"
                      checked={workFromHome}
                      onChange={setWorkFromHome}
                      label={t("form.consumption.workFromHome")}
                      hint={t("form.consumption.workFromHomeHint")}
                    />
                    <Toggle
                      id="water"
                      checked={nightWaterHeater}
                      onChange={setNightWaterHeater}
                      label={t("form.consumption.nightWaterHeater")}
                      hint={t("form.consumption.nightWaterHeaterHint")}
                    />
                    <Field label={t("form.consumption.occupants")} htmlFor="occupants">
                      <Slider
                        id="occupants"
                        value={occupants}
                        onChange={(value) => {
                          setOccupants(Math.round(value));
                        }}
                        min={1}
                        max={6}
                        step={1}
                      />
                    </Field>
                  </div>
                ) : null}

                <Field
                  label={t("form.consumption.flexible")}
                  htmlFor="flexible"
                  hint={t("form.consumption.flexibleHint")}
                >
                  <Slider
                    id="flexible"
                    value={Math.round(flexibleShare * 100)}
                    onChange={(value) => {
                      setFlexibleShare(value / 100);
                    }}
                    min={0}
                    max={50}
                    step={5}
                    unit="%"
                  />
                </Field>
              </div>
            </Card>

            <Card as="section">
              <SectionTitle
                eyebrow={t("form.tariff.eyebrow")}
                title={t("form.tariff.title")}
                hint={
                  catalog.data === undefined
                    ? t("form.tariff.loading")
                    : t("form.tariff.hint", { date: catalog.data.effective_date })
                }
              />
              <div className="mt-5 flex flex-col gap-5">
                <div>
                  <p className="mb-2 text-[11px] font-medium tracking-[0.2em] text-slate-400 uppercase">
                    {t("form.tariff.option")}
                  </p>
                  <Segmented
                    id="option"
                    value={option}
                    options={[
                      {
                        value: "base",
                        label: t("form.tariff.optionBase"),
                        hint: t(OPTION_HINTS.base),
                      },
                      {
                        value: "hphc",
                        label: t("form.tariff.optionHphc"),
                        hint: t(OPTION_HINTS.hphc),
                      },
                      {
                        value: "tempo",
                        label: t("form.tariff.optionTempo"),
                        hint: t(OPTION_HINTS.tempo),
                      },
                    ]}
                    onChange={(value) => {
                      setOption(value);
                      setKva(value === "base" ? Math.min(kva, 15) : kva);
                    }}
                  />
                  {chosenOption === undefined ? null : (
                    <p className="mt-2 text-[12px] leading-snug text-slate-500">
                      {chosenOption.description}
                    </p>
                  )}
                </div>

                <div>
                  <p className="mb-2 text-[11px] font-medium tracking-[0.2em] text-slate-400 uppercase">
                    {t("form.tariff.kva")}
                  </p>
                  <Segmented
                    id="kva"
                    value={String(effectiveKva)}
                    options={kvaChoices.map((choice) => ({
                      value: String(choice),
                      label: `${String(choice)} kVA`,
                      hint:
                        chosenOption === undefined
                          ? undefined
                          : t("form.tariff.perYear", {
                              price: format.eur(chosenOption.subscription[String(choice)] ?? 0),
                            }),
                    }))}
                    onChange={(value) => {
                      setKva(Number(value));
                    }}
                  />
                  {option === "base" && effectiveKva > 6 ? (
                    <p className="mt-2 text-[12px] leading-snug text-amber-200/80">
                      {t("form.tariff.extinct")}
                    </p>
                  ) : null}
                </div>

                {option === "hphc" ? (
                  <div>
                    <p className="mb-2 text-[11px] font-medium tracking-[0.2em] text-slate-400 uppercase">
                      {t("form.tariff.offPeak")}
                    </p>
                    <Segmented
                      id="hc"
                      value={hcPreset}
                      options={(
                        catalog.data?.hc_presets ?? [
                          { id: "nuit_23_07", label: t("form.tariff.offPeakPreset") },
                        ]
                      ).map((preset) => ({ value: preset.id, label: preset.label }))}
                      onChange={setHcPreset}
                    />
                    <p className="mt-2 text-[12px] leading-snug text-slate-500">
                      {t("form.tariff.offPeakHint")}
                    </p>
                  </div>
                ) : null}
              </div>
            </Card>

            <Card as="section">
              <SectionTitle
                eyebrow={t("form.install.eyebrow")}
                title={t("form.install.title")}
                hint={t("form.install.hint")}
              />
              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                <Field
                  label={t("form.install.capex")}
                  htmlFor="capex"
                  hint={t("form.install.capexHint")}
                >
                  <NumberInput
                    id="capex"
                    value={capexPerKwc}
                    onChange={setCapexPerKwc}
                    min={500}
                    max={5000}
                    step={50}
                    unit={`€/${t("unit.kwc")}`}
                  />
                </Field>
                <Field
                  label={t("form.install.fixed")}
                  htmlFor="fixed"
                  hint={t("form.install.fixedHint")}
                >
                  <NumberInput
                    id="fixed"
                    value={fixedCost}
                    onChange={setFixedCost}
                    min={0}
                    max={6000}
                    step={100}
                    unit="€"
                  />
                </Field>
                <Field
                  label={t("form.install.battery")}
                  htmlFor="battery-capex"
                  hint={t("form.install.batteryHint")}
                >
                  <NumberInput
                    id="battery-capex"
                    value={batteryCapex}
                    onChange={setBatteryCapex}
                    min={0}
                    max={2500}
                    step={50}
                    unit="€/kWh"
                  />
                </Field>
                <Field
                  label={t("form.install.goal")}
                  htmlFor="criterion"
                  hint={t("form.install.goalHint")}
                >
                  <Segmented
                    id="criterion"
                    value={criterion}
                    options={CRITERIA.map((entry) => ({
                      value: entry.value,
                      label: t(entry.label),
                      hint: t(entry.hint),
                    }))}
                    onChange={setCriterion}
                  />
                </Field>
              </div>
              {option === "tempo" ? (
                <div className="mt-5">
                  <Toggle
                    id="arbitrage"
                    checked={arbitrage}
                    onChange={setArbitrage}
                    label={t("form.install.arbitrage")}
                    hint={t("form.install.arbitrageHint")}
                  />
                </div>
              ) : null}
            </Card>

            <Card as="section">
              <SectionTitle
                eyebrow={t("form.quote.eyebrow")}
                title={t("form.quote.title")}
                hint={t("form.quote.hint")}
              />
              <div className="mt-5 flex flex-col gap-5">
                <Toggle
                  id="quote-enabled"
                  checked={quoteEnabled}
                  onChange={setQuoteEnabled}
                  label={t("form.quote.enabled")}
                  hint={t("form.quote.enabledHint")}
                />
                {quoteEnabled ? (
                  <div className="grid gap-5 sm:grid-cols-3">
                    <Field
                      label={t("form.quote.price")}
                      htmlFor="quote-price"
                      hint={t("form.quote.priceHint")}
                    >
                      <NumberInput
                        id="quote-price"
                        value={quotePrice}
                        onChange={setQuotePrice}
                        min={1000}
                        max={60000}
                        step={100}
                        unit="€"
                      />
                    </Field>
                    <Field
                      label={t("form.quote.kwc")}
                      htmlFor="quote-kwc"
                      hint={t("form.quote.kwcHint")}
                    >
                      <NumberInput
                        id="quote-kwc"
                        value={quoteKwc}
                        onChange={setQuoteKwc}
                        min={0.5}
                        max={30}
                        step={0.5}
                        unit={t("unit.kwc")}
                      />
                    </Field>
                    <Field
                      label={t("form.quote.battery")}
                      htmlFor="quote-battery"
                      hint={t("form.quote.batteryHint")}
                    >
                      <NumberInput
                        id="quote-battery"
                        value={quoteBattery}
                        onChange={setQuoteBattery}
                        min={0}
                        max={30}
                        step={0.5}
                        unit="kWh"
                      />
                    </Field>
                  </div>
                ) : null}
              </div>
            </Card>
          </div>

          <aside className="no-print flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
            <Card>
              <SectionTitle eyebrow={t("aside.eyebrow")} title={t("aside.title")} />
              <div className="mt-4 flex flex-col gap-4">
                <Stat
                  label={t("aside.perKwc")}
                  value={perKwc === undefined ? "…" : format.kwh(perKwc)}
                  hint={
                    previewSource === undefined
                      ? t("aside.pendingSource")
                      : previewSource.degraded
                        ? t("aside.degradedSource")
                        : t("aside.pvgisSource", {
                            database: previewSource.database ?? "",
                            year: format.number(previewSource.year),
                          })
                  }
                  tone="solar"
                  emphasis
                />
                <div className="flex flex-col gap-1 text-[13px] text-slate-400">
                  <p>
                    {t("aside.retainedConsumption")}{" "}
                    <span className="tabular-nums text-slate-200">
                      {format.kwh(
                        mode === "csv" && csvReport !== null
                          ? csvReport.consumption.annual_kwh
                          : annualKwh
                      )}
                    </span>
                  </p>
                  <p>
                    {t("aside.subscription")}{" "}
                    <span className="tabular-nums text-slate-200">
                      {chosenOption === undefined
                        ? t("aside.subscriptionOnly", { kva: format.number(effectiveKva) })
                        : t("aside.subscriptionWithPrice", {
                            kva: format.number(effectiveKva),
                            price: format.eur(chosenOption.subscription[String(effectiveKva)] ?? 0),
                          })}
                    </span>
                  </p>
                  <p>
                    {t("aside.threeKwc")}{" "}
                    <span className="tabular-nums text-slate-200">
                      {format.eur(fixedCost + capexPerKwc * 3)}
                    </span>
                  </p>
                </div>
                <Button
                  onClick={submit}
                  disabled={run.isPending || (mode === "csv" && csvText === null)}
                  full
                >
                  {run.isPending ? <Spinner label={t("aside.pendingRun")} /> : t("aside.submit")}
                </Button>
                {run.isError ? (
                  <Callout tone="danger" title={t("aside.runFailed")}>
                    {run.error.message}
                  </Callout>
                ) : null}
                {previewSource?.degraded === true ? (
                  <Callout tone="warn" title={t("aside.pvgisUnavailable")}>
                    {t("aside.pvgisUnavailableBody", {
                      reason: previewSource.reason ?? t("aside.serviceSilent"),
                    })}
                  </Callout>
                ) : null}
              </div>
            </Card>

            {study === null ? (
              <Card>
                <p className="text-[13px] leading-relaxed text-slate-400">{t("aside.explain")}</p>
              </Card>
            ) : (
              <Card>
                <SectionTitle eyebrow={t("aside.resultEyebrow")} title={t("aside.resultTitle")} />
                <div className="mt-4 flex flex-col gap-3">
                  <p className="text-[28px] leading-none font-semibold text-slate-100">
                    {format.number(study.recommended.kwc)} {t("unit.kwc")}
                  </p>
                  <p className="text-[13px] text-slate-400">
                    {t("aside.resultBattery", {
                      battery: format.kwhCapacity(study.recommended.battery_kwh),
                      savings: format.eur(study.recommended.savings_eur),
                    })}
                  </p>
                  <Button variant="ghost" onClick={submit} full>
                    {t("aside.recalculate")}
                  </Button>
                </div>
              </Card>
            )}
          </aside>
        </div>

        <section id="resultats" className="scroll-mt-24">
          {study === null ? null : <StudyResults study={study} criterion={criterion} />}
        </section>

        <footer className="border-t border-white/5 pt-6 pb-4 text-[12px] leading-relaxed text-slate-500">
          {t("footer.sources", {
            year: format.number(year),
            date: catalog.data?.effective_date ?? t("footer.defaultDate"),
          })}
        </footer>
      </main>
    </div>
  );
};

export const Route = createFileRoute("/")({
  component: StudyPage,
});
