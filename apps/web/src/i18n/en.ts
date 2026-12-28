import type { Messages } from "./fr";

/**
 * The English copy: what a British reader expects to find on a solar sizing page, not a word-for-word
 * rendering of the French.
 *
 * It satisfies `Messages`, so English has exactly the keys French has, each with the same
 * parameters. `€` sits ahead of the figure and `kWp` names a peak kilowatt, as they do at home.
 */
export const en = {
  // The shell every page shares.
  "locale.group": "Language",
  "locale.fr": "Français",
  "locale.en": "English",
  "app.tagline": "solar sizing",
  "app.methodTitle": "Method & sources",
  "header.tariffs": ({ date }: { readonly date: string }) => `tariffs ${date}`,

  // The units a figure is written with, in the language's own convention.
  "unit.kwc": "kWp",
  "unit.kwh": "kWh",
  "unit.eur": "€",

  // The study page: hero.
  "hero.chip.pvgis": "PVGIS · European Commission",
  "hero.chip.tariffs": "CRE regulated tariffs",
  "hero.chip.simulation": "hourly simulation over a year",
  "hero.title": "Size your solar installation, ",
  "hero.titleAccent": "with the numbers to back it",
  "hero.intro":
    "Your roof, your real consumption, your EDF tariff and the price on the quote. The calculation crosses them hour by hour over a full weather year, then compares every size and every battery.",

  // The study page: 1 · location and roof planes.
  "form.location.eyebrow": "1 · Location and roof planes",
  "form.location.title": "Where the installation will be",
  "form.location.hint":
    "The location decides the sunshine; the tilt and the orientation of each plane decide how much of it you catch.",
  "form.location.addPlane": "+ Plane",
  "form.location.roof": "Roof",
  "form.location.plane": ({ index, share }: { readonly index: string; readonly share: string }) =>
    `Plane ${index} · ${share}%`,
  // The name a plane carries into the study, and into the source note the study reads back.
  "form.location.planeName": ({ index }: { readonly index: string }) => `Plane ${index}`,
  "form.location.remove": "Remove",
  "form.location.tilt": "Tilt",
  "form.location.tiltHint":
    "30° is the standard for a pitched roof; 0° for a flat one, 60-70° for a steep pitch.",
  "form.location.orientation": "Orientation",
  "form.location.orientationHint": "In PVGIS terms: 0° is due south.",
  "form.location.share": "Share of the power",
  "form.location.shareHint":
    "The other planes share what is left. The total power is split between them in proportion.",
  "form.azimuth.east": "East",
  "form.azimuth.southEast": "South-east",
  "form.azimuth.south": "South",
  "form.azimuth.southWest": "South-west",
  "form.azimuth.west": "West",

  // The study page: 2 · consumption.
  "form.consumption.eyebrow": "2 · Consumption",
  "form.consumption.title": "What you already consume",
  "form.consumption.hint":
    "A Linky or Enedis export gives the best result: it carries your own hours, not an average.",
  "form.mode.profile": "Typical profile",
  "form.mode.profileHint": "rebuilt profile",
  "form.mode.annual": "Annual figure",
  "form.mode.annualHint": "yearly consumption only",
  "form.mode.csv": "My file",
  "form.mode.csvHint": "meter export",
  "form.csv.drop": "Drop a consumption export (CSV)",
  "form.csv.dropHint":
    "Linky, Enedis, or any file with a date and a value · 30 min, 1 h or daily",
  "form.csv.reading": "Reading the file…",
  "form.csv.refused": "File refused",
  "form.csv.read": "File read",
  "form.csv.readSummary": ({
    total,
    step,
    unit,
    days,
  }: {
    readonly total: string;
    readonly step: string;
    readonly unit: string;
    readonly days: string;
  }) => `${total} a year, ${step}-minute steps, unit read: ${unit}. ${days} days covered.`,
  "form.csv.unit": "Unit of the values",
  "form.csv.unitHint": "Left on automatic, the unit is deduced from the file.",
  "form.csv.unitAuto": "Auto",
  "form.csv.unitW": "W",
  "form.csv.unitKw": "kW",
  "form.csv.unitKwhStep": "kWh / step",
  "form.csv.unitKwhIndex": "kWh index",
  "form.csv.detected.w": "power in W",
  "form.csv.detected.kw": "power in kW",
  "form.csv.detected.wh": "energy in Wh per step",
  "form.csv.detected.kwhStep": "energy in kWh per step",
  "form.csv.detected.kwhIndex": "meter reading in kWh",
  "form.consumption.annual": "Yearly consumption",
  "form.consumption.annualHint": "It is on your bill: the line marked \"annual consumption\".",
  "form.consumption.annualHintFileEmpty": "Optional: leave it empty to use the file's own total.",
  "form.consumption.annualHintFileKnown": ({ total }: { readonly total: string }) =>
    `Optional: your file gives ${total}. Enter your yearly total if it covers only part of the year.`,
  "form.consumption.annualSuffix": "optional, to rescale",
  "form.consumption.heating": "Electric heating",
  "form.consumption.heatingHint": "Heat pump or radiators: the winter peak counts.",
  "form.consumption.workFromHome": "At home during the day",
  "form.consumption.workFromHomeHint": "Working from home, or the house occupied.",
  "form.consumption.nightWaterHeater": "Hot water at night",
  "form.consumption.nightWaterHeaterHint": "Water heated during the off-peak hours.",
  "form.consumption.occupants": "Occupants",
  "form.consumption.flexible": "Shiftable consumption",
  "form.consumption.flexibleHint":
    "The share you can move into the sunny hours: washing machine, dishwasher, hot water, charging the car. It is the most profitable lever an installation has.",

  // The study page: 3 · contract and subscription.
  "form.tariff.eyebrow": "3 · Tariff",
  "form.tariff.title": "Your contract and your subscription",
  "form.tariff.loading": "Tariff grid loading…",
  "form.tariff.hint": ({ date }: { readonly date: string }) =>
    `Grid in force on ${date}, a CRE deliberation.`,
  "form.tariff.option": "Tariff option",
  "form.tariff.optionBase": "Base",
  "form.tariff.optionBaseHint": "A single price per kWh",
  "form.tariff.optionHphc": "Off-peak hours",
  "form.tariff.optionHphcHint": "8 off-peak hours a day",
  "form.tariff.optionTempo": "Tempo",
  "form.tariff.optionTempoHint": "300 blue days, 43 white, 22 red",
  "form.tariff.kva": "Subscribed power",
  "form.tariff.perYear": ({ price }: { readonly price: string }) => `${price} a year`,
  "form.tariff.extinct":
    "A closing option: this level is no longer offered to a new connection, but it is still billed to the meters that keep it — so the calculation reproduces your bill as it stands.",
  "form.tariff.offPeak": "Off-peak window",
  "form.tariff.offPeakHint":
    "Enedis sets this window for each connection point: check it on your bill or on your meter.",
  "form.tariff.offPeakPreset": "11 pm – 7 am",

  // The study page: 4 · installation.
  "form.install.eyebrow": "4 · Installation",
  "form.install.title": "What the quote costs",
  "form.install.hint": "Observed 2026 prices run from €1,400 to €3,500 per kWp, by size and region.",
  "form.install.capex": "Price per kWp",
  "form.install.capexHint": "Installed, VAT included, battery excluded.",
  "form.install.fixed": "Fixed part",
  "form.install.fixedHint":
    "Grid connection, paperwork, scaffolding: what does not depend on the size.",
  "form.install.battery": "Battery",
  "form.install.batteryHint": "Installed price per usable kWh.",
  "form.install.goal": "Goal",
  "form.install.goalHint": "What the recommendation tries to maximise.",
  "form.install.criterionCoverage": "Coverage",
  "form.install.criterionCoverageHint": "the largest size that still pays for itself",
  "form.install.criterionNpv": "Value",
  "form.install.criterionNpvHint": "the best gain over 25 years",
  "form.install.criterionPayback": "Payback",
  "form.install.criterionPaybackHint": "the fastest payback",
  "form.install.arbitrage": "Battery steered on the red days",
  "form.install.arbitrageHint":
    "Charge from the grid in the cheapest hours when the day itself is very expensive: that is where a battery earns the most.",

  // The study page: 5 · a quote the reader already holds.
  "form.quote.eyebrow": "5 · Quote",
  "form.quote.title": "Evaluate a quote you hold",
  "form.quote.hint":
    "A quote fixes the price and the size at once: enter it as it stands, and the calculation judges it at its own price instead of pricing a size. The optimised grid is still computed alongside, for comparison.",
  "form.quote.enabled": "I have received a quote",
  "form.quote.enabledHint":
    "The quote is simulated hour by hour at its own price, then set against the recommended configuration.",
  "form.quote.price": "Total price",
  "form.quote.priceHint": "VAT included, installation and grid connection included.",
  "form.quote.kwc": "Power",
  "form.quote.kwcHint": "Peak power of the quote's panels.",
  "form.quote.battery": "Quote's battery",
  "form.quote.batteryHint": "0 if none.",

  // The study page: the aside, which follows the reader down the form.
  "aside.eyebrow": "Your project",
  "aside.title": "Instant estimate",
  "aside.perKwc": "Production per kWp",
  "aside.pendingSource": "asking the production model",
  "aside.degradedSource": "local estimate (PVGIS unavailable)",
  "aside.pvgisSource": ({ database, year }: { readonly database: string; readonly year: string }) =>
    `PVGIS ${database} · ${year}`,
  "aside.retainedConsumption": "Consumption used:",
  "aside.subscription": "Subscription:",
  "aside.subscriptionOnly": ({ kva }: { readonly kva: string }) => `${kva} kVA`,
  "aside.subscriptionWithPrice": ({
    kva,
    price,
  }: {
    readonly kva: string;
    readonly price: string;
  }) => `${kva} kVA · ${price} a year`,
  "aside.threeKwc": "Price of a 3 kWp installation:",
  "aside.submit": "Size my installation",
  "aside.pendingRun": "Sizing…",
  "aside.runFailed": "The calculation failed",
  "aside.pvgisUnavailable": "PVGIS unavailable",
  "aside.pvgisUnavailableBody": ({ reason }: { readonly reason: string }) =>
    `${reason} The calculation uses a clear-sky model for the site.`,
  "aside.serviceSilent": "The service is not answering.",
  "aside.explain":
    "The calculation crosses your consumption with a weather year hour by hour, applies the tariff grid in force, then compares sizes from 1 to 12 kWp and batteries from 0 to 10 kWh. Nothing is stored: the calculation starts again from what you typed.",
  "aside.resultEyebrow": "Result",
  "aside.resultTitle": "The chosen sizing",
  "aside.resultBattery": ({
    battery,
    savings,
  }: {
    readonly battery: string;
    readonly savings: string;
  }) => `${battery} of battery · ${savings} of savings a year`,
  "aside.recalculate": "Recalculate with these settings",
  // The date shown when the tariff grid has not arrived: the revision the app ships with.
  "footer.defaultDate": "1 August 2026",
  "footer.sources": ({ year, date }: { readonly year: string; readonly date: string }) =>
    `Production: PVGIS 5.3, European Commission (SARAH3/ERA5 base, year ${year}). Tariffs: CRE, grid of ${date}. No data is kept on the server.`,

  // The study results.
  "results.verdict.pertinente": "Worth it",
  "results.verdict.aArbitrer": "To weigh up",
  "results.verdict.nonPertinente": "Not worth it",
  "results.verdict.defavorable": "Unfavourable",
  "results.verdict.sans": "No battery",
  "results.criterion.coverage": "the largest installation that still pays for itself",
  "results.criterion.npv": "the value created over the lifetime",
  "results.criterion.payback": "the shortest payback",
  // The button that turns the finished study into a document the reader can keep, print or
  // send to their installer: the browser writes the PDF, so there is nothing to ship.
  "results.export.label": "Export to PDF",
  "results.recommendation.eyebrow": "Recommendation",
  "results.recommendation.titleWithBattery": ({
    kwc,
    battery,
  }: {
    readonly kwc: string;
    readonly battery: string;
  }) => `${kwc} kWp and ${battery} kWh of battery`,
  "results.recommendation.titleNoBattery": ({ kwc }: { readonly kwc: string }) =>
    `${kwc} kWp, no battery`,
  "results.recommendation.hint": ({
    production,
    note,
  }: {
    readonly production: string;
    readonly note: string;
  }) => `${production} produced a year. This size maximises ${note}.`,
  "results.recommendation.savings": "Savings",
  "results.recommendation.savingsHint": ({
    withInstallation,
    without,
  }: {
    readonly withInstallation: string;
    readonly without: string;
  }) => `a year, a bill of ${withInstallation} instead of ${without}`,
  "results.recommendation.payback": "Payback",
  "results.recommendation.paybackHint": ({ capex }: { readonly capex: string }) =>
    `for ${capex} invested`,
  "results.recommendation.netValue": "Net value",
  "results.recommendation.netValueHint": ({
    years,
    rate,
  }: {
    readonly years: string;
    readonly rate: string;
  }) => `over ${years} years, at ${rate}%`,
  "results.recommendation.lcoe": "Cost per kWh",
  "results.recommendation.lcoeHint": "produced, over the lifetime",

  // The quote the reader holds, beside the recommendation.
  "results.quote.eyebrow": "Your quote",
  "results.quote.title": ({ sizing, price }: { readonly sizing: string; readonly price: string }) =>
    `What this quote is worth: ${sizing} at ${price}`,
  "results.quote.hint": ({ best }: { readonly best: string }) =>
    `The quote is simulated hour by hour at its own price, not at the study's cost model, then set against the recommended configuration: ${best}.`,
  "results.quote.sizingWithBattery": ({
    kwc,
    battery,
  }: {
    readonly kwc: string;
    readonly battery: string;
  }) => `${kwc} and ${battery} of battery`,
  "results.quote.sizingNoBattery": ({ kwc }: { readonly kwc: string }) => `${kwc}, no battery`,
  "results.quote.marketAtReference": "at the reference price",
  "results.quote.marketAbove": ({ gap }: { readonly gap: string }) =>
    `${gap} above the reference price`,
  "results.quote.marketBelow": ({ gap }: { readonly gap: string }) =>
    `${gap} below the reference price`,
  "results.quote.price": "Quote price",
  "results.quote.priceHint": ({
    gap,
    capex,
  }: {
    readonly gap: string;
    readonly capex: string;
  }) => `${gap} against the cost of the recommendation (${capex})`,
  "results.quote.pricePerKwc": "Price per kWp",
  "results.quote.pricePerKwcHint": ({
    note,
    market,
  }: {
    readonly note: string;
    readonly market: string;
  }) => `${note} (${market}/kWp)`,
  "results.quote.netValueHint": ({
    quote,
    best,
    years,
  }: {
    readonly quote: string;
    readonly best: string;
    readonly years: string;
  }) => `${quote} for the quote, ${best} for the recommendation, over ${years} years`,
  "results.quote.paybackIncomparable":
    "payback not comparable: one of the two configurations does not pay back within the horizon",
  "results.quote.paybackSame": ({ years }: { readonly years: string }) =>
    `the same payback as the recommendation (${years})`,
  "results.quote.paybackMore": ({
    years,
    reference,
  }: {
    readonly years: string;
    readonly reference: string;
  }) => `${years} longer than the recommendation (${reference})`,
  "results.quote.paybackLess": ({
    years,
    reference,
  }: {
    readonly years: string;
    readonly reference: string;
  }) => `${years} shorter than the recommendation (${reference})`,
  "results.quote.coverage": "Quote coverage",
  "results.quote.coverageHint": ({ kwh }: { readonly kwh: string }) =>
    `${kwh} of your consumption`,
  "results.quote.selfConsumption": "Quote self-consumption",
  "results.quote.selfConsumptionHint": ({
    own,
    production,
  }: {
    readonly own: string;
    readonly production: string;
  }) => `${own} of ${production} produced`,
  "results.calloutTitle": "Reading",

  // Where a year of production goes.
  "results.energy.eyebrow": "Energy",
  "results.energy.title": "Where your production goes",
  "results.energy.hint": ({
    consumed,
    injected,
  }: {
    readonly consumed: string;
    readonly injected: string;
  }) => `${consumed} consumed, ${injected} fed into the grid.`,
  "results.energy.selfConsumption": "Self-consumption",
  "results.energy.selfConsumptionHint": ({
    own,
    production,
  }: {
    readonly own: string;
    readonly production: string;
  }) => `${own} of ${production} produced`,
  "results.energy.coverage": "Coverage",
  "results.energy.coverageHint": ({ kwh }: { readonly kwh: string }) =>
    `${kwh} of your consumption`,
  "results.energy.surplus": ({ revenue }: { readonly revenue: string }) =>
    `The surplus sold brings in ${revenue} a year; the bill shown is net of it.`,
  "results.energy.clipped": ({ kwh }: { readonly kwh: string }) =>
    `${kwh} clipped by the inverter.`,

  // The year, month by month.
  "results.year.eyebrow": "Seasonality",
  "results.year.title": "A year of production, a year of consumption",
  "results.year.hint":
    "The area keeps what is consumed on site, the hatch shows what goes to the grid, the curve recalls the consumption. Hover a month — or tab to the chart and use the arrow keys — to read its figures.",
  "results.year.caption": ({ months }: { readonly months: string }) =>
    `Monthly split over ${months} months`,
  "results.year.detail": "Month by month",

  // One typical day.
  "results.day.eyebrow": "Typical day",
  "results.day.title": ({ month }: { readonly month: string }) => `24 average hours in ${month}`,
  "results.day.hint":
    "Production, consumption, battery discharge and grid calls, hour by hour. Hover to read one hour, or move the cursor with the arrow keys.",
  "results.day.caption": ({ month }: { readonly month: string }) =>
    `Average of the days in ${month}`,

  // The value of each size.
  "results.sizing.eyebrow": "Sizing",
  "results.sizing.title": "The value created against the size",
  "results.sizing.hint": ({
    years,
    battery,
  }: {
    readonly years: string;
    readonly battery: string;
  }) =>
    `Net value over ${years} years${battery}. The ringed point is the one chosen; below zero, the installation costs more than it brings.`,
  "results.sizing.withBattery": ({ battery }: { readonly battery: string }) =>
    `, with ${battery} of battery`,
  "results.sizing.noBattery": ", with no battery",

  // Storage.
  "results.battery.eyebrow": "Battery",
  "results.battery.title": "Is storage worth it?",
  "results.battery.hint": ({ kwc }: { readonly kwc: string }) =>
    `What each capacity adds to an installation of ${kwc} kWp, the size that covers your yearly consumption.`,
  "results.battery.none": "None",
  "results.battery.capacity": "Capacity",
  "results.battery.extraSavings": "Gain / yr",
  "results.battery.extraCapex": "Price",
  "results.battery.payback": "Payback",
  "results.battery.cycles": "Cycles",
  "results.battery.verdict": "Verdict",

  // The same installation on every tariff option.
  "results.tariff.eyebrow": "Tariff",
  "results.tariff.title": "The same installation, on all three options",
  "results.tariff.hint":
    "A self-consumed kWh is worth the price it avoids: the cheaper the kWh, the less solar brings in.",
  "results.tariff.savingsNote": ({ subscription }: { readonly subscription: string }) =>
    `of savings a year · subscription ${subscription}`,
  "results.tariff.bill": ({
    withInstallation,
    without,
  }: {
    readonly withInstallation: string;
    readonly without: string;
  }) => `a bill of ${withInstallation} instead of ${without}`,
  "results.tariff.yourOption": "Your option",
  "results.tariff.cheapestAlready":
    "Your tariff option already leaves the lowest bill for this installation.",
  "results.tariff.cheapestOther": ({
    label,
    bill,
    gap,
  }: {
    readonly label: string;
    readonly bill: string;
    readonly gap: string;
  }) =>
    `With this installation, the "${label}" option would leave a bill of ${bill}, that is ${gap} less a year.`,

  // Where the weather came from.
  "results.source.degradedTitle": "Production estimated locally",
  "results.source.title": "Production source",
  "results.source.plane": ({
    label,
    tilt,
    azimuth,
    share,
    perKwc,
  }: {
    readonly label: string;
    readonly tilt: string;
    readonly azimuth: string;
    readonly share: string;
    readonly perKwc: string;
  }) => `${label}: ${tilt}° / ${azimuth}°, ${share}% of the power, ${perKwc} per kWp.`,
  "results.source.consumption": ({ kwh }: { readonly kwh: string }) =>
    `Consumption: ${kwh} a year`,
  "results.source.consumptionFile": ({ days }: { readonly days: string }) =>
    `, read from a ${days}-day export.`,
  "results.source.consumptionProfile": ", rebuilt profile.",

  // The charts, whose titles are read out and whose legends label a series.
  "chart.production": "Production",
  "chart.consumption": "Consumption",
  "chart.injected": "Exported",
  "chart.selfConsumed": "Self-consumed",
  "chart.batteryDischarge": "Battery discharge",
  "chart.gridImport": "Grid import",
  "chart.coverage": "Solar coverage",
  "chart.solar": "Solar",
  "chart.grid": "Grid",
  "chart.netValue": "Net value",
  "chart.savings": "Savings a year",
  "chart.tooltipLine": ({
    label,
    value,
  }: {
    readonly label: string;
    readonly value: string;
  }) => `${label}: ${value}`,
  "chart.monthly.title": ({ top }: { readonly top: string }) =>
    `Monthly production and consumption, axis up to ${top}`,
  "chart.day.title": ({ top }: { readonly top: string }) =>
    `Hourly profile over 24 hours, peak at ${top}`,
  "chart.year.title": ({
    production,
    selfConsumed,
    consumption,
  }: {
    readonly production: string;
    readonly selfConsumed: string;
    readonly consumption: string;
  }) =>
    `Production ${production}, of which ${selfConsumed} self-consumed, consumption ${consumption}`,
  "chart.year.noun": "production",
  "chart.consumption.noun": "consumption",
  "chart.balance.title": ({
    production,
    consumption,
  }: {
    readonly production: string;
    readonly consumption: string;
  }) =>
    `Energy split: ${production} of the production self-consumed, ${consumption} of the consumption covered by solar`,
  "chart.balance.part": ({
    label,
    value,
    share,
    noun,
  }: {
    readonly label: string;
    readonly value: string;
    readonly share: string;
    readonly noun: string;
  }) => `${label}: ${value}, ${share} of the ${noun}`,
  "chart.sizing.empty": "Sizing curve, no power simulated",
  "chart.sizing.title": ({ min, max }: { readonly min: string; readonly max: string }) =>
    `Net value against installed power, from ${min} to ${max}`,
  "chart.payback.label": "Payback",
  "chart.payback.title": ({ years, horizon }: { readonly years: string; readonly horizon: string }) =>
    `Payback of ${years}, horizon of ${horizon}`,
  "chart.payback.unknown": ({ horizon }: { readonly horizon: string }) =>
    `Payback unknown, horizon of ${horizon}`,
  "chart.payback.point": ({ years, horizon }: { readonly years: string; readonly horizon: string }) =>
    `Payback: ${years}, horizon ${horizon}`,

  // The address picker.
  "location.label": "Address, town or postcode",
  "location.hint": "The search runs on the French address base, then on OpenStreetMap outside France.",
  "location.placeholder": "12 rue de la République, Lyon",
  "location.locate": "My location",
  "location.locating": "Locating…",
  "location.searching": "Searching addresses…",
  "location.title": "Location",
  "location.current": "Current position",
  "location.errorUnknown": "No known address at this position: use the latitude and the longitude.",
  "location.errorUnsupported": "This browser does not share a position.",
  "location.errorDenied":
    "Position refused or unavailable: search for your address, or enter the coordinates.",

  // The method page.
  "method.back": "Back to the calculator",
  "method.chip": "Method",
  "method.title": "How the figure is obtained",
  "method.intro":
    "Sizing an array is not a rule of three: it is a sky, a household and a contract meeting hour by hour. Here are the five steps, the figures assumed, and what the calculation does not know.",
  "method.stepEyebrow": ({ step }: { readonly step: string }) => `Step ${step}`,
  "method.step.production.title": "Production, hour by hour",
  "method.step.production.body":
    "PVGIS 5.3 (European Commission) returns a full year of hourly power for 1 kWp in the plane of your roof — the SARAH3 base in Europe, ERA5 elsewhere. Each value is a mean power over the hour, which the calculation turns into kWh. One request is enough: production is linear in installed power, so 3 kWp is three times the 1 kWp series. A roof with several planes sends one request per plane, then adds the series in proportion to the power fitted on each: an east plane and a west plane do not produce in the same hours, and their sum resembles neither.",
  "method.step.consumption.title": "Consumption, brought back to the same year",
  "method.step.consumption.body":
    "A meter export is read column by column: separator, header, unit (W, kW, Wh, kWh per step or a cumulative reading) and time step are deduced from the file, and reported when they are guessed. The values are then keyed by calendar slot (month, day, hour) and projected onto the weather year, which keeps the seasonality and the daily rhythm of the household even when the export comes from another year. Missing hours take the average profile of the same hours.",
  "method.step.price.title": "The price of each hour",
  "method.step.price.body":
    "The Tarif Bleu grid in force gives a price per kWh and a fixed part per kVA. On off-peak hours, the eight cheap hours are the ones you declare (Enedis sets them per connection point). On Tempo, the colours follow the official rules — 22 red days between 1 November and 31 March, weekends excluded, 43 white, the rest blue — and the off-peak hours are set at 10 pm – 6 am for everyone.",
  "method.step.dispatch.title": "Dispatch, then the bill",
  "method.step.dispatch.body":
    "Every hour, solar covers the consumption first, the surplus charges the battery, the rest goes to the grid; what is missing comes out of the battery, then off the grid. The battery has a round-trip efficiency of 90% split between charging and discharging, and 90% of its capacity is usable. The bill is the sum of the kWh drawn, price by price, plus the subscription, minus the surplus sold.",
  "method.step.comparison.title": "The comparison",
  "method.step.comparison.body":
    "The calculation sweeps every power from 1 to 12 kWp and every battery capacity asked for, then keeps the one that answers your goal: the net value over 25 years, the shortest payback, or the largest installation that still pays for itself. Every scenario is costed with the same weather, the same consumption and the same prices.",
  "method.assumptions.eyebrow": "Assumptions",
  "method.assumptions.title": "The figures used",
  "method.assumptions.hint":
    "Every one of them can be changed in the form, except those that describe the hardware.",
  "method.assumptions.losses": "System losses",
  "method.assumptions.lossesValue":
    "14% (PVGIS default: cabling, inverter, soiling, mismatch)",
  "method.assumptions.batteryYield": "Battery efficiency",
  "method.assumptions.batteryYieldValue": "90% round trip, split between charging and discharging",
  "method.assumptions.usableCapacity": "Usable capacity",
  "method.assumptions.usableCapacityValue": "90% of the nominal capacity (depth of discharge)",
  "method.assumptions.degradation": "Panel degradation",
  "method.assumptions.degradationValue": "0.5% of production a year",
  "method.assumptions.discount": "Discounting",
  "method.assumptions.discountValue":
    "4% a year, to compare 2026 euros with those of 2051",
  "method.assumptions.escalation": "Rise in the price of electricity",
  "method.assumptions.escalationValue": "2% a year above inflation",
  "method.assumptions.maintenance": "Maintenance",
  "method.assumptions.maintenanceValue": "1% of the installation price a year",
  "method.assumptions.surplus": "Surplus",
  "method.assumptions.surplusValue":
    "€11/MWh (the EDF OA tariff), indexed at 2% a year, on days of positive spot price",
  "method.assumptions.prime": "Self-consumption premium",
  "method.assumptions.primeValue":
    "€0: withdrawn for any complete application filed since 5 June 2026",
  "method.assumptions.emissions": "Emissions avoided",
  "method.assumptions.emissionsValue": "52 g CO₂eq/kWh, the intensity of the French mix",
  "method.tariffs.eyebrow": "Tariffs",
  "method.tariffs.title": "The grid used",
  "method.tariffs.loading": "Loading…",
  "method.tariffs.hint": ({ date, next }: { readonly date: string; readonly next: string }) =>
    `Grid of ${date}, next revision expected on ${next}.`,
  "method.tariffs.nextRevision": "1 February",
  "method.tariffs.subscription": ({ from, to }: { readonly from: string; readonly to: string }) =>
    `subscription from ${from} to ${to} a year`,
  "method.tariffs.injection": ({
    perMwh,
    perKwh,
    surcharge,
  }: {
    readonly perMwh: string;
    readonly perKwh: string;
    readonly surcharge: string;
  }) =>
    `The surplus is valued at ${perMwh} per MWh (that is ${perKwh} c€/kWh), and injection adds ${surcharge} a year to the subscription.`,
  "method.limits.eyebrow": "Limits",
  "method.limits.title": "What the calculation does not know",
  "method.limits.shading":
    "No local shading: PVGIS applies the horizon of the terrain, not the neighbour's gable or a tree.",
  "method.limits.gridCharge":
    "No grid charging of the battery, except the \"steered on the red days\" option, which applies a simple rule and not an optimal arbitrage.",
  "method.limits.tempoCalendar":
    "The Tempo calendar is simulated: the red days are the coldest of the weather year, not the ones RTE published.",
  "method.limits.lifetime":
    "No inverter degradation, no failure, no replacement: the net value assumes an installation that lasts 25 years.",
  "method.limits.capexLine":
    "A linear installation price, plus a fixed part: real quotes also carry range and regional effects.",
  "method.data.title": "Your data",
  "method.data.body":
    "The consumption file is sent to the server to be read, then forgotten: neither the file nor the result is kept. A year of readings fits in a few hundred kilobytes and is read in a fraction of a second.",

  // The printed study: a light sheet that names itself, its site, its day and its release, and the
  // line the app signs every page with.
  "print.site": ({ site }: { readonly site: string }) => `Site: ${site}`,
  "print.studyDate": ({ date }: { readonly date: string }) => `Study of ${date}`,
  "print.release": ({ version }: { readonly version: string }) => `version ${version}`,
  "print.credit": "Made with <3 by Lasout and AI",

  // The root screens: the error pages and the not-found page, which render outside the layout.
  "root.missingChunkTitle": "This app was updated",
  "root.missingChunk":
    "This page could not load, likely because the app was updated. Reload to get the latest version.",
  "root.reload": "Reload",
  "root.errorTitle": "Something went wrong",
  "root.errorDescription":
    "This page ran into an unexpected problem. Try again, or come back in a moment.",
  "root.retry": "Try again",
  "root.errorDetails": "Details",
  "root.notFound": "Page not found",
  "root.notFoundDescription": "Nothing lives at this address.",
  "root.home": "Go to the home page",
  "root.starterEyebrow": "Getting started",
  // Three fragments around the two paths the starter screen shows, which are elements and not text.
  "root.starterHint.edit": "Edit ",
  "root.starterHint.or": ", or add a route under ",
  "root.starterHint.end": ".",
} satisfies Messages;
