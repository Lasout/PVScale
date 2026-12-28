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
import { formatKwh, formatKwhCapacity, formatEur } from "@/components/format";
import { LocationPicker } from "@/components/location-picker";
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

type ConsumptionMode = "profile" | "annual" | "csv";
type CsvUnit = "auto" | "w" | "kw" | "wh" | "kwh_step" | "kwh_index";

const DEFAULT_SITE: Site = {
  latitude: 45.764,
  longitude: 4.8357,
  label: "Lyon, Rhône",
};

const AZIMUTHS = [
  { value: "-90", label: "Est" },
  { value: "-45", label: "Sud-est" },
  { value: "0", label: "Sud" },
  { value: "45", label: "Sud-ouest" },
  { value: "90", label: "Ouest" },
] as const;

const OPTION_HINTS: Record<TariffOption, string> = {
  base: "Un seul prix du kWh",
  hphc: "8 h creuses par jour",
  tempo: "300 j bleus, 43 blancs, 22 rouges",
};

const MODE_HINTS: Record<ConsumptionMode, string> = {
  profile: "profil reconstitué",
  annual: "consommation annuelle seule",
  csv: "export du compteur",
};

const CSV_UNIT_LABELS: Record<string, string> = {
  w: "puissance en W",
  kw: "puissance en kW",
  wh: "énergie en Wh par pas",
  kwh_step: "énergie en kWh par pas",
  kwh_index: "index de compteur en kWh",
};

const CRITERIA = [
  { value: "coverage", label: "Couverture", hint: "la plus grande taille rentable" },
  { value: "npv", label: "Valeur", hint: "le meilleur gain sur 25 ans" },
  { value: "payback", label: "Retour", hint: "le remboursement le plus rapide" },
] as const;

/** One roof plane as the form holds it: degrees, and a share in whole percent. */
interface Plane {
  readonly tilt: number;
  readonly azimuth: number;
  readonly share: number;
}

const FIRST_PLANE: Plane = { tilt: 30, azimuth: 0, share: 100 };

const toPlaneSpec = (plane: Plane, index: number) => ({
  tilt_deg: plane.tilt,
  azimuth_deg: plane.azimuth,
  share: plane.share / 100,
  label: `Pan ${index + 1}`,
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
              planes: planes.map((plane, index) => toPlaneSpec(plane, index)),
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

const Header = ({ catalog }: { readonly catalog: Catalog | undefined }) => (
  <header className="sticky top-0 z-20 border-b border-white/5 bg-[#070b16]/80 backdrop-blur-xl">
    <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
      <div className="flex items-center gap-3">
        <SolarMark />
        <div className="flex flex-col">
          <span className="text-[15px] leading-none font-semibold tracking-tight text-slate-100">
            PVScale
          </span>
          <span className="text-[11px] text-slate-500">dimensionnement photovoltaïque</span>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Chip tone="neutral">
          tarifs {catalog === undefined ? "…" : catalog.effective_date}
        </Chip>
        <a
          href="/methode"
          className="rounded-xl border border-white/10 px-3 py-1.5 text-[12px] text-slate-300 transition-colors hover:border-amber-300/40 hover:text-amber-100 focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:outline-none"
        >
          Méthode &amp; sources
        </a>
      </div>
    </div>
  </header>
);

const StudyPage = () => {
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
      location: { latitude: site.latitude, longitude: site.longitude, label: site.label },
      plant: {
        planes: planes.map((plane, index) => toPlaneSpec(plane, index)),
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

  return (
    <div className="min-h-full text-slate-100">
      <Header catalog={catalog.data} />

      <main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6">
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone="solar">PVGIS · Commission européenne</Chip>
            <Chip tone="money">tarifs réglementés CRE</Chip>
            <Chip tone="battery">simulation horaire sur un an</Chip>
          </div>
          <h1 className="max-w-3xl text-balance text-4xl leading-[1.05] font-semibold tracking-tight sm:text-5xl">
            Dimensionnez votre installation solaire,{" "}
            <span className="bg-linear-to-r from-amber-300 via-amber-400 to-orange-500 bg-clip-text text-transparent">
              chiffres à l'appui
            </span>
          </h1>
          <p className="max-w-2xl text-[15px] leading-relaxed text-slate-400">
            Votre toiture, votre consommation réelle, votre tarif EDF et le prix du devis. Le calcul
            croise les trois heure par heure sur une année météo complète, puis compare chaque
            puissance et chaque batterie.
          </p>
        </section>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_336px]">
          <div className="flex flex-col gap-5">
            <Card as="section">
              <SectionTitle
                eyebrow="1 · Localisation et pans"
                title="Où sera l'installation"
                hint="La position décide de l'ensoleillement ; l'inclinaison et l'orientation de chaque pan, de ce qu'on en capte."
                right={
                  planes.length >= 4 ? null : (
                    <Button variant="ghost" onClick={addPlane}>
                      + Un pan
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
                        {planes.length > 1 ? `Pan ${index + 1} · ${plane.share} %` : "Toiture"}
                      </p>
                      {planes.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => {
                            removePlane(index);
                          }}
                          className="rounded-lg px-2 py-1 text-[12px] text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-rose-300 focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:outline-none"
                        >
                          Retirer
                        </button>
                      ) : null}
                    </div>
                    <Field
                      label="Inclinaison"
                      htmlFor={`tilt-${index}`}
                      hint="30° est le standard d'une toiture en pente ; 0° pour un toit plat, 60-70° pour un pan très pentu."
                    >
                      <Slider
                        id={`tilt-${index}`}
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
                    <Field label="Orientation" hint="Au sens PVGIS : 0° plein sud.">
                      <Segmented
                        id={`azimuth-${index}`}
                        value={String(plane.azimuth)}
                        options={AZIMUTHS.map((entry) => ({ value: entry.value, label: entry.label }))}
                        onChange={(value) => {
                          updatePlane(index, { azimuth: Number(value) });
                        }}
                      />
                    </Field>
                    {planes.length > 1 ? (
                      <Field
                        label="Part de la puissance"
                        htmlFor={`share-${index}`}
                        hint="Les autres pans se partagent le reste. Le total des puissances se répartit au prorata."
                      >
                        <Slider
                          id={`share-${index}`}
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
                eyebrow="2 · Consommation"
                title="Ce que vous consommez déjà"
                hint="Un export Linky ou Enedis donne le meilleur résultat : il porte vos heures, pas une moyenne."
              />
              <div className="mt-5 flex flex-col gap-5">
                <Segmented
                  id="mode"
                  value={mode}
                  options={[
                    { value: "profile", label: "Profil type", hint: MODE_HINTS.profile },
                    { value: "annual", label: "Au forfait", hint: MODE_HINTS.annual },
                    { value: "csv", label: "Mon fichier", hint: MODE_HINTS.csv },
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
                        {csvName ?? "Déposer un export de consommation (CSV)"}
                      </span>
                      <span className="text-[12px] text-slate-500">
                        Linky, Enedis, ou tout fichier avec une date et une valeur · 30 min, 1 h ou journalier
                      </span>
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
                    {analyse.isPending ? <Spinner label="Lecture du fichier…" /> : null}
                    {csvError === null ? null : (
                      <Callout tone="danger" title="Fichier refusé">
                        {csvError}
                      </Callout>
                    )}
                    {csvReport === null ? null : (
                      <Callout tone="success" title="Fichier lu">
                        {formatKwh(csvReport.consumption.annual_kwh)} par an, pas de{" "}
                        {csvReport.consumption.step_minutes} min, unité lue :{" "}
                        {CSV_UNIT_LABELS[csvReport.consumption.detected_unit] ?? csvReport.consumption.detected_unit}.
                        {" "}
                        {csvReport.consumption.days_covered} jours couverts.
                        {(csvReport.consumption.warnings ?? []).length === 0
                          ? ""
                          : ` ${(csvReport.consumption.warnings ?? []).join(" ")}`}
                      </Callout>
                    )}
                    <Field
                      label="Unité des valeurs"
                      htmlFor="csv-unit"
                      hint="Laissée en automatique, l'unité est déduite du fichier."
                    >
                      <Segmented
                        id="csv-unit"
                        value={csvUnit}
                        options={[
                          { value: "auto", label: "Auto" },
                          { value: "w", label: "W" },
                          { value: "kw", label: "kW" },
                          { value: "kwh_step", label: "kWh / pas" },
                          { value: "kwh_index", label: "Index kWh" },
                        ]}
                        onChange={setCsvUnit}
                      />
                    </Field>
                  </div>
                ) : null}

                <Field
                  label="Consommation annuelle"
                  htmlFor="annual"
                  hint={
                    mode === "csv"
                      ? csvReport === null
                        ? "Facultatif : laissez vide pour utiliser le total du fichier."
                        : `Facultatif : votre fichier donne ${formatKwh(csvReport.consumption.annual_kwh)}. Saisissez votre total annuel s'il ne couvre qu'une partie de l'année.`
                      : "Figure sur votre facture : la ligne « consommation annuelle »."
                  }
                  suffix={mode === "csv" ? "facultatif, pour recaler" : undefined}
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
                      label="Chauffage électrique"
                      hint="Pompe à chaleur ou radiateurs : la pointe d'hiver compte."
                    />
                    <Toggle
                      id="wfh"
                      checked={workFromHome}
                      onChange={setWorkFromHome}
                      label="Présence en journée"
                      hint="Télétravail ou occupation de la maison."
                    />
                    <Toggle
                      id="water"
                      checked={nightWaterHeater}
                      onChange={setNightWaterHeater}
                      label="Ballon la nuit"
                      hint="Eau chaude chauffée en heures creuses."
                    />
                    <Field label="Occupants" htmlFor="occupants">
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
                  label="Consommation déplaçable"
                  htmlFor="flexible"
                  hint="La part que vous pouvez lancer aux heures ensoleillées : lave-linge, lave-vaisselle, ballon, recharge. C'est le levier le plus rentable d'une installation."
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
                eyebrow="3 · Tarif"
                title="Votre contrat et votre abonnement"
                hint={
                  catalog.data === undefined
                    ? "Grille tarifaire en cours de chargement…"
                    : `Grille en vigueur au ${catalog.data.effective_date}, délibération CRE.`
                }
              />
              <div className="mt-5 flex flex-col gap-5">
                <div>
                  <p className="mb-2 text-[11px] font-medium tracking-[0.2em] text-slate-400 uppercase">
                    Option tarifaire
                  </p>
                  <Segmented
                    id="option"
                    value={option}
                    options={[
                      { value: "base", label: "Base", hint: OPTION_HINTS.base },
                      { value: "hphc", label: "Heures creuses", hint: OPTION_HINTS.hphc },
                      { value: "tempo", label: "Tempo", hint: OPTION_HINTS.tempo },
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
                    Puissance souscrite
                  </p>
                  <Segmented
                    id="kva"
                    value={String(effectiveKva)}
                    options={kvaChoices.map((choice) => ({
                      value: String(choice),
                      label: `${choice} kVA`,
                      hint:
                        chosenOption === undefined
                          ? undefined
                          : `${formatEur(chosenOption.subscription[String(choice)] ?? 0)}/an`,
                    }))}
                    onChange={(value) => {
                      setKva(Number(value));
                    }}
                  />
                  {option === "base" && effectiveKva > 6 ? (
                    <p className="mt-2 text-[12px] leading-snug text-amber-200/80">
                      Option en extinction : ce niveau n'est plus proposé à un nouveau raccordement,
                      mais il reste facturé aux compteurs qui le conservent — le calcul reproduit donc
                      bien votre facture.
                    </p>
                  ) : null}
                </div>

                {option === "hphc" ? (
                  <div>
                    <p className="mb-2 text-[11px] font-medium tracking-[0.2em] text-slate-400 uppercase">
                      Plage heures creuses
                    </p>
                    <Segmented
                      id="hc"
                      value={hcPreset}
                      options={(catalog.data?.hc_presets ?? [{ id: "nuit_23_07", label: "23 h – 7 h" }]).map(
                        (preset) => ({ value: preset.id, label: preset.label })
                      )}
                      onChange={setHcPreset}
                    />
                    <p className="mt-2 text-[12px] leading-snug text-slate-500">
                      Enedis fixe cette plage pour chaque point de raccordement : vérifiez-la sur votre
                      facture ou votre compteur.
                    </p>
                  </div>
                ) : null}
              </div>
            </Card>

            <Card as="section">
              <SectionTitle
                eyebrow="4 · Installation"
                title="Ce que coûte le devis"
                hint="Les prix 2026 observés vont de 1 400 à 3 500 €/kWc selon la taille et la région."
              />
              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                <Field
                  label="Prix par kWc"
                  htmlFor="capex"
                  hint="Installation posée, TTC, hors batterie."
                >
                  <NumberInput
                    id="capex"
                    value={capexPerKwc}
                    onChange={setCapexPerKwc}
                    min={500}
                    max={5000}
                    step={50}
                    unit="€/kWc"
                  />
                </Field>
                <Field
                  label="Part fixe"
                  htmlFor="fixed"
                  hint="Raccordement, démarches, échafaudage : ce qui ne dépend pas de la puissance."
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
                <Field label="Batterie" htmlFor="battery-capex" hint="Prix posé par kWh utile.">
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
                  label="Objectif"
                  htmlFor="criterion"
                  hint="Ce que la recommandation cherche à maximiser."
                >
                  <Segmented
                    id="criterion"
                    value={criterion}
                    options={CRITERIA.map((entry) => ({ value: entry.value, label: entry.label, hint: entry.hint }))}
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
                    label="Batterie pilotée sur les jours rouges"
                    hint="Recharger sur le réseau aux heures les moins chères quand la journée est très chère : c'est là qu'une batterie gagne le plus."
                  />
                </div>
              ) : null}
            </Card>

            <Card as="section">
              <SectionTitle
                eyebrow="5 · Devis"
                title="Évaluer un devis existant"
                hint="Un devis fixe le prix et la taille à la fois : saisis tels quels, le calcul juge ce devis à son propre prix au lieu de chiffrer une puissance. La grille optimisée reste calculée à côté, pour comparer."
              />
              <div className="mt-5 flex flex-col gap-5">
                <Toggle
                  id="quote-enabled"
                  checked={quoteEnabled}
                  onChange={setQuoteEnabled}
                  label="J'ai reçu un devis"
                  hint="Le devis est simulé heure par heure à son propre prix, puis mis en regard de la configuration recommandée."
                />
                {quoteEnabled ? (
                  <div className="grid gap-5 sm:grid-cols-3">
                    <Field
                      label="Prix total"
                      htmlFor="quote-price"
                      hint="TTC, pose et raccordement compris."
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
                      label="Puissance"
                      htmlFor="quote-kwc"
                      hint="Puissance crête des panneaux du devis."
                    >
                      <NumberInput
                        id="quote-kwc"
                        value={quoteKwc}
                        onChange={setQuoteKwc}
                        min={0.5}
                        max={30}
                        step={0.5}
                        unit="kWc"
                      />
                    </Field>
                    <Field label="Batterie du devis" htmlFor="quote-battery" hint="0 si aucune.">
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

          <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
            <Card>
              <SectionTitle eyebrow="Votre projet" title="Estimation immédiate" />
              <div className="mt-4 flex flex-col gap-4">
                <Stat
                  label="Production par kWc"
                  value={perKwc === undefined ? "…" : formatKwh(perKwc)}
                  hint={
                    previewSource === undefined
                      ? "interrogation du modèle de production"
                      : previewSource.degraded
                        ? "estimation locale (PVGIS indisponible)"
                        : `PVGIS ${previewSource.database ?? ""} · ${previewSource.year}`
                  }
                  tone="solar"
                  emphasis
                />
                <div className="flex flex-col gap-1 text-[13px] text-slate-400">
                  <p>
                    Consommation retenue :{" "}
                    <span className="tabular-nums text-slate-200">
                      {formatKwh(mode === "csv" && csvReport !== null ? csvReport.consumption.annual_kwh : annualKwh)}
                    </span>
                  </p>
                  <p>
                    Abonnement :{" "}
                    <span className="tabular-nums text-slate-200">
                      {chosenOption === undefined
                        ? `${effectiveKva} kVA`
                        : `${effectiveKva} kVA · ${formatEur(chosenOption.subscription[String(effectiveKva)] ?? 0)}/an`}
                    </span>
                  </p>
                  <p>
                    Prix d'une installation de 3 kWc :{" "}
                    <span className="tabular-nums text-slate-200">
                      {formatEur(fixedCost + capexPerKwc * 3)}
                    </span>
                  </p>
                </div>
                <Button onClick={submit} disabled={run.isPending || (mode === "csv" && csvText === null)} full>
                  {run.isPending ? <Spinner label="Calcul du dimensionnement…" /> : "Calculer mon dimensionnement"}
                </Button>
                {run.isError ? (
                  <Callout tone="danger" title="Le calcul a échoué">
                    {run.error.message}
                  </Callout>
                ) : null}
                {previewSource?.degraded === true ? (
                  <Callout tone="warn" title="PVGIS indisponible">
                    {previewSource.reason ?? "Le service ne répond pas."} Le calcul utilise un modèle
                    clair de ciel local.
                  </Callout>
                ) : null}
              </div>
            </Card>

            {study === null ? (
              <Card>
                <p className="text-[13px] leading-relaxed text-slate-400">
                  Le calcul croise votre consommation avec une année météo heure par heure, applique
                  la grille tarifaire en vigueur, puis compare les puissances de 1 à 12 kWc et les
                  batteries de 0 à 10 kWh. Rien n'est stocké : le calcul repart de vos saisies.
                </p>
              </Card>
            ) : (
              <Card>
                <SectionTitle eyebrow="Résultat" title="Le choix retenu" />
                <div className="mt-4 flex flex-col gap-3">
                  <p className="text-[28px] leading-none font-semibold text-slate-100">
                    {study.recommended.kwc} kWc
                  </p>
                  <p className="text-[13px] text-slate-400">
                    {formatKwhCapacity(study.recommended.battery_kwh)} de batterie ·{" "}
                    {formatEur(study.recommended.savings_eur)} d'économies par an
                  </p>
                  <Button variant="ghost" onClick={submit} full>
                    Recalculer avec ces réglages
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
          Production : PVGIS 5.3, Commission européenne (base SARAH3/ERA5, année {year}). Tarifs :
          CRE, grille du {catalog.data?.effective_date ?? "1er août 2026"}. Aucune donnée n'est
          conservée sur le serveur.
        </footer>
      </main>
    </div>
  );
};

export const Route = createFileRoute("/")({
  component: StudyPage,
});
