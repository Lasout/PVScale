/**
 * The French copy, and the shape every other language has to follow.
 *
 * French is the source language of this app, so its dictionary is the type: `Messages` is inferred
 * from it, and `en.ts` satisfies it. A key that English lacks, a key English invents and a function
 * whose parameters differ are then a type error rather than an empty line on a page.
 *
 * Keys are dot-namespaced by the part of the page they belong to. A value is a string, or a
 * function of the values a sentence varies in — a figure, a month, a word — and those values are
 * already formatted by the caller: a dictionary never formats a number, because the formatter is
 * what the locale changes.
 */
export const fr = {
  // The shell every page shares.
  "locale.group": "Langue",
  "locale.fr": "Français",
  "locale.en": "English",
  "app.tagline": "dimensionnement photovoltaïque",
  "app.methodTitle": "Méthode & sources",
  "header.tariffs": ({ date }: { readonly date: string }) => `tarifs ${date}`,

  // The units a figure is written with, in the language's own convention.
  "unit.kwc": "kWc",
  "unit.kwh": "kWh",
  "unit.eur": "€",

  // The study page: hero.
  "hero.chip.pvgis": "PVGIS · Commission européenne",
  "hero.chip.tariffs": "tarifs réglementés CRE",
  "hero.chip.simulation": "simulation horaire sur un an",
  "hero.title": "Dimensionnez votre installation solaire, ",
  "hero.titleAccent": "chiffres à l'appui",
  "hero.intro":
    "Votre toiture, votre consommation réelle, votre tarif EDF et le prix du devis. Le calcul croise les trois heure par heure sur une année météo complète, puis compare chaque puissance et chaque batterie.",

  // The study page: 1 · location and roof planes.
  "form.location.eyebrow": "1 · Localisation et pans",
  "form.location.title": "Où sera l'installation",
  "form.location.hint":
    "La position décide de l'ensoleillement ; l'inclinaison et l'orientation de chaque pan, de ce qu'on en capte.",
  "form.location.addPlane": "+ Un pan",
  "form.location.roof": "Toiture",
  "form.location.plane": ({ index, share }: { readonly index: string; readonly share: string }) =>
    `Pan ${index} · ${share} %`,
  // The name a plane carries into the study, and into the source note the study reads back.
  "form.location.planeName": ({ index }: { readonly index: string }) => `Pan ${index}`,
  "form.location.remove": "Retirer",
  "form.location.tilt": "Inclinaison",
  "form.location.tiltHint":
    "30° est le standard d'une toiture en pente ; 0° pour un toit plat, 60-70° pour un pan très pentu.",
  "form.location.orientation": "Orientation",
  "form.location.orientationHint": "Au sens PVGIS : 0° plein sud.",
  "form.location.share": "Part de la puissance",
  "form.location.shareHint":
    "Les autres pans se partagent le reste. Le total des puissances se répartit au prorata.",
  "form.azimuth.east": "Est",
  "form.azimuth.southEast": "Sud-est",
  "form.azimuth.south": "Sud",
  "form.azimuth.southWest": "Sud-ouest",
  "form.azimuth.west": "Ouest",

  // The study page: 2 · consumption.
  "form.consumption.eyebrow": "2 · Consommation",
  "form.consumption.title": "Ce que vous consommez déjà",
  "form.consumption.hint":
    "Un export Linky ou Enedis donne le meilleur résultat : il porte vos heures, pas une moyenne.",
  "form.mode.profile": "Profil type",
  "form.mode.profileHint": "profil reconstitué",
  "form.mode.annual": "Au forfait",
  "form.mode.annualHint": "consommation annuelle seule",
  "form.mode.csv": "Mon fichier",
  "form.mode.csvHint": "export du compteur",
  "form.csv.drop": "Déposer un export de consommation (CSV)",
  "form.csv.dropHint":
    "Linky, Enedis, ou tout fichier avec une date et une valeur · 30 min, 1 h ou journalier",
  "form.csv.reading": "Lecture du fichier…",
  "form.csv.refused": "Fichier refusé",
  "form.csv.read": "Fichier lu",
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
  }) => `${total} par an, pas de ${step} min, unité lue : ${unit}. ${days} jours couverts.`,
  "form.csv.unit": "Unité des valeurs",
  "form.csv.unitHint": "Laissée en automatique, l'unité est déduite du fichier.",
  "form.csv.unitAuto": "Auto",
  "form.csv.unitW": "W",
  "form.csv.unitKw": "kW",
  "form.csv.unitKwhStep": "kWh / pas",
  "form.csv.unitKwhIndex": "Index kWh",
  "form.csv.detected.w": "puissance en W",
  "form.csv.detected.kw": "puissance en kW",
  "form.csv.detected.wh": "énergie en Wh par pas",
  "form.csv.detected.kwhStep": "énergie en kWh par pas",
  "form.csv.detected.kwhIndex": "index de compteur en kWh",
  "form.consumption.annual": "Consommation annuelle",
  "form.consumption.annualHint": "Figure sur votre facture : la ligne « consommation annuelle ».",
  "form.consumption.annualHintFileEmpty":
    "Facultatif : laissez vide pour utiliser le total du fichier.",
  "form.consumption.annualHintFileKnown": ({ total }: { readonly total: string }) =>
    `Facultatif : votre fichier donne ${total}. Saisissez votre total annuel s'il ne couvre qu'une partie de l'année.`,
  "form.consumption.annualSuffix": "facultatif, pour recaler",
  "form.consumption.heating": "Chauffage électrique",
  "form.consumption.heatingHint": "Pompe à chaleur ou radiateurs : la pointe d'hiver compte.",
  "form.consumption.workFromHome": "Présence en journée",
  "form.consumption.workFromHomeHint": "Télétravail ou occupation de la maison.",
  "form.consumption.nightWaterHeater": "Ballon la nuit",
  "form.consumption.nightWaterHeaterHint": "Eau chaude chauffée en heures creuses.",
  "form.consumption.occupants": "Occupants",
  "form.consumption.flexible": "Consommation déplaçable",
  "form.consumption.flexibleHint":
    "La part que vous pouvez lancer aux heures ensoleillées : lave-linge, lave-vaisselle, ballon, recharge. C'est le levier le plus rentable d'une installation.",

  // The study page: 3 · contract and subscription.
  "form.tariff.eyebrow": "3 · Tarif",
  "form.tariff.title": "Votre contrat et votre abonnement",
  "form.tariff.loading": "Grille tarifaire en cours de chargement…",
  "form.tariff.hint": ({ date }: { readonly date: string }) =>
    `Grille en vigueur au ${date}, délibération CRE.`,
  "form.tariff.option": "Option tarifaire",
  "form.tariff.optionBase": "Base",
  "form.tariff.optionBaseHint": "Un seul prix du kWh",
  "form.tariff.optionHphc": "Heures creuses",
  "form.tariff.optionHphcHint": "8 h creuses par jour",
  "form.tariff.optionTempo": "Tempo",
  "form.tariff.optionTempoHint": "300 j bleus, 43 blancs, 22 rouges",
  "form.tariff.kva": "Puissance souscrite",
  "form.tariff.perYear": ({ price }: { readonly price: string }) => `${price}/an`,
  "form.tariff.extinct":
    "Option en extinction : ce niveau n'est plus proposé à un nouveau raccordement, mais il reste facturé aux compteurs qui le conservent — le calcul reproduit donc bien votre facture.",
  "form.tariff.offPeak": "Plage heures creuses",
  "form.tariff.offPeakHint":
    "Enedis fixe cette plage pour chaque point de raccordement : vérifiez-la sur votre facture ou votre compteur.",
  "form.tariff.offPeakPreset": "23 h – 7 h",

  // The study page: 4 · installation.
  "form.install.eyebrow": "4 · Installation",
  "form.install.title": "Ce que coûte le devis",
  "form.install.hint":
    "Les prix 2026 observés vont de 1 400 à 3 500 €/kWc selon la taille et la région.",
  "form.install.capex": "Prix par kWc",
  "form.install.capexHint": "Installation posée, TTC, hors batterie.",
  "form.install.fixed": "Part fixe",
  "form.install.fixedHint":
    "Raccordement, démarches, échafaudage : ce qui ne dépend pas de la puissance.",
  "form.install.battery": "Batterie",
  "form.install.batteryHint": "Prix posé par kWh utile.",
  "form.install.goal": "Objectif",
  "form.install.goalHint": "Ce que la recommandation cherche à maximiser.",
  "form.install.criterionCoverage": "Couverture",
  "form.install.criterionCoverageHint": "la plus grande taille rentable",
  "form.install.criterionNpv": "Valeur",
  "form.install.criterionNpvHint": "le meilleur gain sur 25 ans",
  "form.install.criterionPayback": "Retour",
  "form.install.criterionPaybackHint": "le remboursement le plus rapide",
  "form.install.arbitrage": "Batterie pilotée sur les jours rouges",
  "form.install.arbitrageHint":
    "Recharger sur le réseau aux heures les moins chères quand la journée est très chère : c'est là qu'une batterie gagne le plus.",

  // The study page: 5 · a quote the reader already holds.
  "form.quote.eyebrow": "5 · Devis",
  "form.quote.title": "Évaluer un devis existant",
  "form.quote.hint":
    "Un devis fixe le prix et la taille à la fois : saisis tels quels, le calcul juge ce devis à son propre prix au lieu de chiffrer une puissance. La grille optimisée reste calculée à côté, pour comparer.",
  "form.quote.enabled": "J'ai reçu un devis",
  "form.quote.enabledHint":
    "Le devis est simulé heure par heure à son propre prix, puis mis en regard de la configuration recommandée.",
  "form.quote.price": "Prix total",
  "form.quote.priceHint": "TTC, pose et raccordement compris.",
  "form.quote.kwc": "Puissance",
  "form.quote.kwcHint": "Puissance crête des panneaux du devis.",
  "form.quote.battery": "Batterie du devis",
  "form.quote.batteryHint": "0 si aucune.",

  // The study page: the aside, which follows the reader down the form.
  "aside.eyebrow": "Votre projet",
  "aside.title": "Estimation immédiate",
  "aside.perKwc": "Production par kWc",
  "aside.pendingSource": "interrogation du modèle de production",
  "aside.degradedSource": "estimation locale (PVGIS indisponible)",
  "aside.pvgisSource": ({ database, year }: { readonly database: string; readonly year: string }) =>
    `PVGIS ${database} · ${year}`,
  "aside.retainedConsumption": "Consommation retenue :",
  "aside.subscription": "Abonnement :",
  "aside.subscriptionOnly": ({ kva }: { readonly kva: string }) => `${kva} kVA`,
  "aside.subscriptionWithPrice": ({
    kva,
    price,
  }: {
    readonly kva: string;
    readonly price: string;
  }) => `${kva} kVA · ${price}/an`,
  "aside.threeKwc": "Prix d'une installation de 3 kWc :",
  "aside.submit": "Calculer mon dimensionnement",
  "aside.pendingRun": "Calcul du dimensionnement…",
  "aside.runFailed": "Le calcul a échoué",
  "aside.pvgisUnavailable": "PVGIS indisponible",
  "aside.pvgisUnavailableBody": ({ reason }: { readonly reason: string }) =>
    `${reason} Le calcul utilise un modèle clair de ciel local.`,
  "aside.serviceSilent": "Le service ne répond pas.",
  "aside.explain":
    "Le calcul croise votre consommation avec une année météo heure par heure, applique la grille tarifaire en vigueur, puis compare les puissances de 1 à 12 kWc et les batteries de 0 à 10 kWh. Rien n'est stocké : le calcul repart de vos saisies.",
  "aside.resultEyebrow": "Résultat",
  "aside.resultTitle": "Le choix retenu",
  "aside.resultBattery": ({
    battery,
    savings,
  }: {
    readonly battery: string;
    readonly savings: string;
  }) => `${battery} de batterie · ${savings} d'économies par an`,
  "aside.recalculate": "Recalculer avec ces réglages",
  // The date shown when the tariff grid has not arrived: the revision the app ships with.
  "footer.defaultDate": "1er août 2026",
  "footer.sources": ({ year, date }: { readonly year: string; readonly date: string }) =>
    `Production : PVGIS 5.3, Commission européenne (base SARAH3/ERA5, année ${year}). Tarifs : CRE, grille du ${date}. Aucune donnée n'est conservée sur le serveur.`,

  // The study results.
  "results.verdict.pertinente": "Pertinente",
  "results.verdict.aArbitrer": "À arbitrer",
  "results.verdict.nonPertinente": "Non pertinente",
  "results.verdict.defavorable": "Défavorable",
  "results.verdict.sans": "Sans batterie",
  "results.criterion.coverage": "la plus grande installation encore rentable",
  "results.criterion.npv": "la valeur créée sur la durée de vie",
  "results.criterion.payback": "le retour sur investissement le plus court",
  // The button that turns the finished study into a document the reader can keep, print or
  // send to their installer: the browser writes the PDF, so there is nothing to ship.
  "results.export.label": "Exporter en PDF",
  "results.recommendation.eyebrow": "Recommandation",
  "results.recommendation.titleWithBattery": ({
    kwc,
    battery,
  }: {
    readonly kwc: string;
    readonly battery: string;
  }) => `${kwc} kWc et ${battery} kWh de batterie`,
  "results.recommendation.titleNoBattery": ({ kwc }: { readonly kwc: string }) =>
    `${kwc} kWc, sans batterie`,
  "results.recommendation.hint": ({
    production,
    note,
  }: {
    readonly production: string;
    readonly note: string;
  }) => `${production} produits par an. Cette taille maximise ${note}.`,
  "results.recommendation.savings": "Économies",
  "results.recommendation.savingsHint": ({
    withInstallation,
    without,
  }: {
    readonly withInstallation: string;
    readonly without: string;
  }) => `par an, ${withInstallation} de facture au lieu de ${without}`,
  "results.recommendation.payback": "Retour",
  "results.recommendation.paybackHint": ({ capex }: { readonly capex: string }) =>
    `pour ${capex} investis`,
  "results.recommendation.netValue": "Valeur nette",
  "results.recommendation.netValueHint": ({
    years,
    rate,
  }: {
    readonly years: string;
    readonly rate: string;
  }) => `sur ${years} ans, à ${rate} %`,
  "results.recommendation.lcoe": "Coût du kWh",
  "results.recommendation.lcoeHint": "produit, sur la durée de vie",

  // The quote the reader holds, beside the recommendation.
  "results.quote.eyebrow": "Votre devis",
  "results.quote.title": ({ sizing, price }: { readonly sizing: string; readonly price: string }) =>
    `Ce que vaut ce devis : ${sizing} à ${price}`,
  "results.quote.hint": ({ best }: { readonly best: string }) =>
    `Le devis est simulé heure par heure à son propre prix, pas au modèle de coût de l'étude, puis mis en regard de la configuration recommandée : ${best}.`,
  "results.quote.sizingWithBattery": ({
    kwc,
    battery,
  }: {
    readonly kwc: string;
    readonly battery: string;
  }) => `${kwc} et ${battery} de batterie`,
  "results.quote.sizingNoBattery": ({ kwc }: { readonly kwc: string }) =>
    `${kwc}, sans batterie`,
  "results.quote.marketAtReference": "au prix de référence",
  "results.quote.marketAbove": ({ gap }: { readonly gap: string }) =>
    `${gap} plus cher que le prix de référence`,
  "results.quote.marketBelow": ({ gap }: { readonly gap: string }) =>
    `${gap} moins cher que le prix de référence`,
  "results.quote.price": "Prix du devis",
  "results.quote.priceHint": ({
    gap,
    capex,
  }: {
    readonly gap: string;
    readonly capex: string;
  }) => `${gap} par rapport au coût de la recommandation (${capex})`,
  "results.quote.pricePerKwc": "Prix par kWc",
  "results.quote.pricePerKwcHint": ({
    note,
    market,
  }: {
    readonly note: string;
    readonly market: string;
  }) => `${note} (${market}/kWc)`,
  "results.quote.netValueHint": ({
    quote,
    best,
    years,
  }: {
    readonly quote: string;
    readonly best: string;
    readonly years: string;
  }) =>
    `${quote} pour le devis, ${best} pour la recommandation, sur ${years} ans`,
  "results.quote.paybackIncomparable":
    "retour non comparable : l'une des deux configurations ne se rembourse pas dans l'horizon",
  "results.quote.paybackSame": ({ years }: { readonly years: string }) =>
    `le même retour que la recommandation (${years})`,
  "results.quote.paybackMore": ({
    years,
    reference,
  }: {
    readonly years: string;
    readonly reference: string;
  }) => `${years} de plus que la recommandation (${reference})`,
  "results.quote.paybackLess": ({
    years,
    reference,
  }: {
    readonly years: string;
    readonly reference: string;
  }) => `${years} de moins que la recommandation (${reference})`,
  "results.quote.coverage": "Couverture du devis",
  "results.quote.coverageHint": ({ kwh }: { readonly kwh: string }) =>
    `${kwh} de votre consommation`,
  "results.quote.selfConsumption": "Autoconsommation du devis",
  "results.quote.selfConsumptionHint": ({
    own,
    production,
  }: {
    readonly own: string;
    readonly production: string;
  }) => `${own} sur ${production} produits`,
  "results.calloutTitle": "Lecture",

  // Where a year of production goes.
  "results.energy.eyebrow": "Énergie",
  "results.energy.title": "Où va votre production",
  "results.energy.hint": ({
    consumed,
    injected,
  }: {
    readonly consumed: string;
    readonly injected: string;
  }) => `${consumed} consommés, ${injected} injectés sur le réseau.`,
  "results.energy.selfConsumption": "Autoconsommation",
  "results.energy.selfConsumptionHint": ({
    own,
    production,
  }: {
    readonly own: string;
    readonly production: string;
  }) => `${own} sur ${production} produits`,
  "results.energy.coverage": "Couverture",
  "results.energy.coverageHint": ({ kwh }: { readonly kwh: string }) =>
    `${kwh} de votre consommation`,
  "results.energy.surplus": ({ revenue }: { readonly revenue: string }) =>
    `Le surplus vendu rapporte ${revenue} par an ; la facture affichée en est nette.`,
  "results.energy.clipped": ({ kwh }: { readonly kwh: string }) =>
    `${kwh} écrêtés par l'onduleur.`,

  // The year, month by month.
  "results.year.eyebrow": "Saisonnalité",
  "results.year.title": "Une année de production, une année de consommation",
  "results.year.hint":
    "La surface garde ce qui est consommé sur place, la hachure montre ce qui part sur le réseau, la courbe rappelle la consommation. Survolez un mois — ou tabulez jusqu'au graphique et utilisez les flèches — pour lire ses chiffres.",
  "results.year.caption": ({ months }: { readonly months: string }) =>
    `Répartition mensuelle sur ${months} mois`,
  "results.year.detail": "Détail mois par mois",

  // One typical day.
  "results.day.eyebrow": "Journée type",
  "results.day.title": ({ month }: { readonly month: string }) => `24 heures moyennes en ${month}`,
  "results.day.hint":
    "Production, consommation, décharge de la batterie et appels au réseau, heure par heure. Survolez pour lire une heure précise, ou déplacez le curseur aux flèches du clavier.",
  "results.day.caption": ({ month }: { readonly month: string }) =>
    `Moyenne des journées de ${month}`,

  // The value of each size.
  "results.sizing.eyebrow": "Dimensionnement",
  "results.sizing.title": "La valeur créée selon la puissance",
  "results.sizing.hint": ({
    years,
    battery,
  }: {
    readonly years: string;
    readonly battery: string;
  }) =>
    `Valeur nette à ${years} ans${battery}. Le point entouré est celui retenu ; sous zéro, l'installation coûte plus qu'elle ne rapporte.`,
  "results.sizing.withBattery": ({ battery }: { readonly battery: string }) =>
    `, avec ${battery} de batterie`,
  "results.sizing.noBattery": ", sans batterie",

  // Storage.
  "results.battery.eyebrow": "Batterie",
  "results.battery.title": "Faut-il stocker ?",
  "results.battery.hint": ({ kwc }: { readonly kwc: string }) =>
    `Ce que chaque capacité ajoute à une installation de ${kwc} kWc, la puissance qui couvre votre consommation annuelle.`,
  "results.battery.none": "Sans",
  "results.battery.capacity": "Capacité",
  "results.battery.extraSavings": "Gain / an",
  "results.battery.extraCapex": "Prix",
  "results.battery.payback": "Retour",
  "results.battery.cycles": "Cycles",
  "results.battery.verdict": "Verdict",

  // The same installation on every tariff option.
  "results.tariff.eyebrow": "Tarif",
  "results.tariff.title": "La même installation, sur les trois options",
  "results.tariff.hint":
    "Un kWh autoconsommé vaut le prix qu'il évite : moins le kWh est cher, moins le solaire rapporte.",
  "results.tariff.savingsNote": ({ subscription }: { readonly subscription: string }) =>
    `d'économies par an · abonnement ${subscription}`,
  "results.tariff.bill": ({
    withInstallation,
    without,
  }: {
    readonly withInstallation: string;
    readonly without: string;
  }) => `facture ${withInstallation} au lieu de ${without}`,
  "results.tariff.yourOption": "Votre option",
  "results.tariff.cheapestAlready":
    "Votre option tarifaire laisse déjà la facture la plus basse pour cette installation.",
  "results.tariff.cheapestOther": ({
    label,
    bill,
    gap,
  }: {
    readonly label: string;
    readonly bill: string;
    readonly gap: string;
  }) =>
    `Avec cette installation, l'option « ${label} » laisserait une facture de ${bill}, soit ${gap} de moins par an.`,

  // Where the weather came from.
  "results.source.degradedTitle": "Production estimée localement",
  "results.source.title": "Source de production",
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
  }) => `${label} : ${tilt}° / ${azimuth}°, ${share} % de la puissance, ${perKwc} par kWc.`,
  "results.source.consumption": ({ kwh }: { readonly kwh: string }) =>
    `Consommation : ${kwh} par an`,
  "results.source.consumptionFile": ({ days }: { readonly days: string }) =>
    `, lue dans un export de ${days} jours.`,
  "results.source.consumptionProfile": ", profil reconstitué.",

  // The charts, whose titles are read out and whose legends label a series.
  "chart.production": "Production",
  "chart.consumption": "Consommation",
  "chart.injected": "Injectée",
  "chart.selfConsumed": "Autoconsommée",
  "chart.batteryDischarge": "Décharge batterie",
  "chart.gridImport": "Soutirage réseau",
  "chart.coverage": "Couverture solaire",
  "chart.solar": "Solaire",
  "chart.grid": "Réseau",
  "chart.netValue": "Valeur nette",
  "chart.savings": "Économies par an",
  "chart.tooltipLine": ({
    label,
    value,
  }: {
    readonly label: string;
    readonly value: string;
  }) => `${label} : ${value}`,
  "chart.monthly.title": ({ top }: { readonly top: string }) =>
    `Production et consommation mensuelles, axe gradué jusqu'à ${top}`,
  "chart.day.title": ({ top }: { readonly top: string }) =>
    `Profil horaire sur 24 heures, pic à ${top}`,
  "chart.year.title": ({
    production,
    selfConsumed,
    consumption,
  }: {
    readonly production: string;
    readonly selfConsumed: string;
    readonly consumption: string;
  }) =>
    `Production ${production}, dont ${selfConsumed} autoconsommés, consommation ${consumption}`,
  "chart.year.noun": "production",
  "chart.consumption.noun": "consommation",
  "chart.balance.title": ({
    production,
    consumption,
  }: {
    readonly production: string;
    readonly consumption: string;
  }) =>
    `Répartition de l'énergie : ${production} de la production autoconsommée, ${consumption} de la consommation couverte par le solaire`,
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
  }) => `${label} : ${value}, ${share} de la ${noun}`,
  "chart.sizing.empty": "Courbe de dimensionnement, aucune puissance simulée",
  "chart.sizing.title": ({ min, max }: { readonly min: string; readonly max: string }) =>
    `Valeur nette par puissance installée, de ${min} à ${max}`,
  "chart.payback.label": "Retour sur investissement",
  "chart.payback.title": ({ years, horizon }: { readonly years: string; readonly horizon: string }) =>
    `Retour sur investissement de ${years}, horizon de ${horizon}`,
  "chart.payback.unknown": ({ horizon }: { readonly horizon: string }) =>
    `Retour sur investissement inconnu, horizon de ${horizon}`,
  "chart.payback.point": ({
    years,
    horizon,
  }: {
    readonly years: string;
    readonly horizon: string;
  }) => `Retour sur investissement : ${years}, horizon ${horizon}`,

  // The address picker.
  "location.label": "Adresse, ville ou code postal",
  "location.hint":
    "La recherche se fait sur la base d'adresses française, puis OpenStreetMap hors de France.",
  "location.placeholder": "12 rue de la République, Lyon",
  "location.locate": "Ma position",
  "location.locating": "Localisation…",
  "location.searching": "Recherche d'adresses…",
  "location.title": "Localisation",
  "location.current": "Position actuelle",
  "location.errorUnknown":
    "Aucune adresse connue pour cette position : utilisez la latitude et la longitude.",
  "location.errorUnsupported": "Ce navigateur ne partage pas de position.",
  "location.errorDenied":
    "Position refusée ou indisponible : cherchez votre adresse, ou saisissez les coordonnées.",

  // The method page.
  "method.back": "Retour au simulateur",
  "method.chip": "Méthode",
  "method.title": "Comment le chiffre est obtenu",
  "method.intro":
    "Un dimensionnement n'est pas une règle de trois : c'est la rencontre heure par heure d'un ciel, d'un foyer et d'un contrat. Voici les cinq étapes, les hypothèses chiffrées, et ce que le calcul ne sait pas.",
  "method.stepEyebrow": ({ step }: { readonly step: string }) => `Étape ${step}`,
  "method.step.production.title": "La production, heure par heure",
  "method.step.production.body":
    "PVGIS 5.3 (Commission européenne) renvoie une année complète de puissance horaire pour 1 kWc dans le plan de votre toiture — base SARAH3 en Europe, ERA5 ailleurs. Chaque valeur est une puissance moyenne sur l'heure, que le calcul convertit en kWh. Une seule requête suffit : la production est linéaire en puissance installée, donc 3 kWc valent trois fois la série de 1 kWc. Un toit à plusieurs pans envoie une requête par pan, puis additionne les séries au prorata de la puissance posée sur chacune : un pan est et un pan ouest ne produisent pas aux mêmes heures, et leur somme ne ressemble à aucun des deux.",
  "method.step.consumption.title": "La consommation, ramenée à la même année",
  "method.step.consumption.body":
    "Un export de compteur est lu colonne par colonne : séparateur, en-tête, unité (W, kW, Wh, kWh par pas ou index cumulé) et pas de temps sont déduits du fichier, et signalés quand ils sont devinés. Les valeurs sont ensuite rangées par clé calendaire (mois, jour, heure) puis projetées sur l'année météo, ce qui conserve la saisonnalité et le rythme quotidien du foyer même si l'export date d'un autre millésime. Les heures manquantes reprennent le profil moyen des mêmes heures.",
  "method.step.price.title": "Le prix de chaque heure",
  "method.step.price.body":
    "La grille du Tarif Bleu en vigueur donne un prix par kWh et une partie fixe par kVA. En Heures creuses, les huit heures basses sont celles que vous déclarez (Enedis les fixe par point de raccordement). En Tempo, les couleurs suivent les règles officielles — 22 jours rouges entre le 1er novembre et le 31 mars, hors week-ends, 43 blancs, le reste en bleu — et les heures creuses sont fixées à 22 h – 6 h pour tous.",
  "method.step.dispatch.title": "Le dispatch, puis la facture",
  "method.step.dispatch.body":
    "Chaque heure, le solaire couvre d'abord la consommation, le surplus charge la batterie, le reste part sur le réseau ; ce qui manque sort de la batterie, puis du réseau. La batterie a un rendement aller-retour de 90 % réparti entre charge et décharge, et 90 % de sa capacité est utilisable. La facture est la somme des kWh soutirés prix par prix, plus l'abonnement, moins le surplus vendu.",
  "method.step.comparison.title": "La comparaison",
  "method.step.comparison.body":
    "Le calcul balaie toutes les puissances de 1 à 12 kWc et toutes les capacités de batterie demandées, puis retient celle qui répond à votre objectif : la valeur nette sur 25 ans, le retour sur investissement le plus court, ou la plus grande installation encore rentable. Chaque scénario est chiffré avec la même météo, la même consommation et les mêmes prix.",
  "method.assumptions.eyebrow": "Hypothèses",
  "method.assumptions.title": "Les valeurs retenues",
  "method.assumptions.hint":
    "Toutes sont modifiables depuis le formulaire, sauf celles qui décrivent le matériel.",
  "method.assumptions.losses": "Pertes système",
  "method.assumptions.lossesValue":
    "14 % (valeur PVGIS par défaut : câbles, onduleur, salissure, désaccord)",
  "method.assumptions.batteryYield": "Rendement batterie",
  "method.assumptions.batteryYieldValue": "90 % aller-retour, réparti entre charge et décharge",
  "method.assumptions.usableCapacity": "Capacité utilisable",
  "method.assumptions.usableCapacityValue":
    "90 % de la capacité nominale (profondeur de décharge)",
  "method.assumptions.degradation": "Dégradation des panneaux",
  "method.assumptions.degradationValue": "0,5 % de production par an",
  "method.assumptions.discount": "Actualisation",
  "method.assumptions.discountValue":
    "4 % par an, pour comparer des euros de 2026 à ceux de 2051",
  "method.assumptions.escalation": "Hausse du prix de l'électricité",
  "method.assumptions.escalationValue": "2 % par an au-dessus de l'inflation",
  "method.assumptions.maintenance": "Entretien",
  "method.assumptions.maintenanceValue": "1 % du prix de l'installation par an",
  "method.assumptions.surplus": "Surplus",
  "method.assumptions.surplusValue":
    "11 €/MWh (tarif EDF OA), indexé à 2 %/an, les jours de prix spot positif",
  "method.assumptions.prime": "Prime à l'autoconsommation",
  "method.assumptions.primeValue":
    "0 € : supprimée pour toute demande complète déposée depuis le 5 juin 2026",
  "method.assumptions.emissions": "Émissions évitées",
  "method.assumptions.emissionsValue": "52 g CO₂eq/kWh, intensité du mix français",
  "method.tariffs.eyebrow": "Tarifs",
  "method.tariffs.title": "La grille utilisée",
  "method.tariffs.loading": "Chargement…",
  "method.tariffs.hint": ({
    date,
    next,
  }: {
    readonly date: string;
    readonly next: string;
  }) => `Grille du ${date}, prochaine révision prévue le ${next}.`,
  "method.tariffs.nextRevision": "1er février",
  "method.tariffs.subscription": ({
    from,
    to,
  }: {
    readonly from: string;
    readonly to: string;
  }) => `abonnement de ${from} à ${to} par an`,
  "method.tariffs.injection": ({
    perMwh,
    perKwh,
    surcharge,
  }: {
    readonly perMwh: string;
    readonly perKwh: string;
    readonly surcharge: string;
  }) =>
    `Le surplus est valorisé ${perMwh} le MWh (soit ${perKwh} c€/kWh), et l'injection ajoute ${surcharge} par an à l'abonnement.`,
  "method.limits.eyebrow": "Limites",
  "method.limits.title": "Ce que le calcul ne sait pas",
  "method.limits.shading":
    "Pas d'ombrage local : PVGIS applique l'horizon du relief, pas le pignon du voisin ni un arbre.",
  "method.limits.gridCharge":
    "Pas de recharge réseau de la batterie, sauf l'option « pilotée sur les jours rouges », qui n'applique qu'une règle simple et non un arbitrage optimal.",
  "method.limits.tempoCalendar":
    "Le calendrier Tempo est simulé : les jours rouges sont les plus froids de l'année météo, pas ceux publiés par RTE.",
  "method.limits.lifetime":
    "Pas de dégradation de l'onduleur, pas de panne, pas de remplacement : la valeur nette suppose une installation qui dure 25 ans.",
  "method.limits.capexLine":
    "Un prix de l'installation linéaire, plus une part fixe : les devis réels comportent aussi des effets de gamme et de région.",
  "method.data.title": "Vos données",
  "method.data.body":
    "Le fichier de consommation est envoyé au serveur pour être lu, puis oublié : ni le fichier, ni le résultat ne sont conservés. Une année de relevés tient dans quelques centaines de kilooctets et se lit en une fraction de seconde.",

  // The printed study: a light sheet that names itself, its site, its day and its release, and the
  // line the app signs every page with.
  "print.site": ({ site }: { readonly site: string }) => `Site : ${site}`,
  "print.studyDate": ({ date }: { readonly date: string }) => `Étude du ${date}`,
  "print.release": ({ version }: { readonly version: string }) => `version ${version}`,
  "print.credit": "Made with <3 by Lasout and AI",

  // The root screens: the error pages and the not-found page, which render outside the layout.
  "root.missingChunkTitle": "L'application a été mise à jour",
  "root.missingChunk":
    "Cette page n'a pas pu se charger, sans doute parce que l'application a été mise à jour. Rechargez pour obtenir la dernière version.",
  "root.reload": "Recharger",
  "root.errorTitle": "Une erreur est survenue",
  "root.errorDescription":
    "Cette page a rencontré un problème inattendu. Réessayez, ou revenez dans un instant.",
  "root.retry": "Réessayer",
  "root.errorDetails": "Détails",
  "root.notFound": "Page introuvable",
  "root.notFoundDescription": "Rien ne se trouve à cette adresse.",
  "root.home": "Aller à l'accueil",
  "root.starterEyebrow": "Pour commencer",
  // Three fragments around the two paths the starter screen shows, which are elements and not text.
  "root.starterHint.edit": "Modifiez ",
  "root.starterHint.or": " ou ajoutez une route dans ",
  "root.starterHint.end": ".",
};

/** Every key and shape the app speaks, taken from the source language. */
export type Messages = typeof fr;
