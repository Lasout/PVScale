import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { tariffsQuery } from "@/api/catalog";
import { formatEur } from "@/components/format";
import { Callout, Card, Chip, SectionTitle } from "@/components/ui";

const STEPS = [
  {
    title: "La production, heure par heure",
    body: "PVGIS 5.3 (Commission européenne) renvoie une année complète de puissance horaire pour 1 kWc dans le plan de votre toiture — base SARAH3 en Europe, ERA5 ailleurs. Chaque valeur est une puissance moyenne sur l'heure, que le calcul convertit en kWh. Une seule requête suffit : la production est linéaire en puissance installée, donc 3 kWc valent trois fois la série de 1 kWc. Un toit à plusieurs pans envoie une requête par pan, puis additionne les séries au prorata de la puissance posée sur chacune : un pan est et un pan ouest ne produisent pas aux mêmes heures, et leur somme ne ressemble à aucun des deux.",
  },
  {
    title: "La consommation, ramenée à la même année",
    body: "Un export de compteur est lu colonne par colonne : séparateur, en-tête, unité (W, kW, Wh, kWh par pas ou index cumulé) et pas de temps sont déduits du fichier, et signalés quand ils sont devinés. Les valeurs sont ensuite rangées par clé calendaire (mois, jour, heure) puis projetées sur l'année météo, ce qui conserve la saisonnalité et le rythme quotidien du foyer même si l'export date d'un autre millésime. Les heures manquantes reprennent le profil moyen des mêmes heures.",
  },
  {
    title: "Le prix de chaque heure",
    body: "La grille du Tarif Bleu en vigueur donne un prix par kWh et une partie fixe par kVA. En Heures creuses, les huit heures basses sont celles que vous déclarez (Enedis les fixe par point de raccordement). En Tempo, les couleurs suivent les règles officielles — 22 jours rouges entre le 1er novembre et le 31 mars, hors week-ends, 43 blancs, le reste en bleu — et les heures creuses sont fixées à 22 h – 6 h pour tous.",
  },
  {
    title: "Le dispatch, puis la facture",
    body: "Chaque heure, le solaire couvre d'abord la consommation, le surplus charge la batterie, le reste part sur le réseau ; ce qui manque sort de la batterie, puis du réseau. La batterie a un rendement aller-retour de 90 % réparti entre charge et décharge, et 90 % de sa capacité est utilisable. La facture est la somme des kWh soutirés prix par prix, plus l'abonnement, moins le surplus vendu.",
  },
  {
    title: "La comparaison",
    body: "Le calcul balaie toutes les puissances de 1 à 12 kWc et toutes les capacités de batterie demandées, puis retient celle qui répond à votre objectif : la valeur nette sur 25 ans, le retour sur investissement le plus court, ou la plus grande installation encore rentable. Chaque scénario est chiffré avec la même météo, la même consommation et les mêmes prix.",
  },
];

const ASSUMPTIONS = [
  ["Pertes système", "14 % (valeur PVGIS par défaut : câbles, onduleur, salissure, désaccord)"],
  ["Rendement batterie", "90 % aller-retour, réparti entre charge et décharge"],
  ["Capacité utilisable", "90 % de la capacité nominale (profondeur de décharge)"],
  ["Dégradation des panneaux", "0,5 % de production par an"],
  ["Actualisation", "4 % par an, pour comparer des euros de 2026 à ceux de 2051"],
  ["Hausse du prix de l'électricité", "2 % par an au-dessus de l'inflation"],
  ["Entretien", "1 % du prix de l'installation par an"],
  ["Surplus", "11 €/MWh (tarif EDF OA), indexé à 2 %/an, les jours de prix spot positif"],
  ["Prime à l'autoconsommation", "0 € : supprimée pour toute demande complète déposée depuis le 5 juin 2026"],
  ["Émissions évitées", "52 g CO₂eq/kWh, intensité du mix français"],
];

const LIMITS = [
  "Pas d'ombrage local : PVGIS applique l'horizon du relief, pas le pignon du voisin ni un arbre.",
  "Pas de recharge réseau de la batterie, sauf l'option « pilotée sur les jours rouges », qui n'applique qu'une règle simple et non un arbitrage optimal.",
  "Le calendrier Tempo est simulé : les jours rouges sont les plus froids de l'année météo, pas ceux publiés par RTE.",
  "Pas de dégradation de l'onduleur, pas de panne, pas de remplacement : la valeur nette suppose une installation qui dure 25 ans.",
  "Un prix de l'installation linéaire, plus une part fixe : les devis réels comportent aussi des effets de gamme et de région.",
];

const MethodePage = () => {
  const catalog = useQuery(tariffsQuery);

  return (
    <div className="min-h-full text-slate-100">
      <header className="sticky top-0 z-20 border-b border-white/5 bg-[#070b16]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <span className="text-[15px] font-semibold tracking-tight">PVScale</span>
          <a
            href="/"
            className="rounded-xl border border-white/10 px-3 py-1.5 text-[12px] text-slate-300 transition-colors hover:border-amber-300/40 hover:text-amber-100 focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:outline-none"
          >
            Retour au simulateur
          </a>
        </div>
      </header>

      <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10 sm:px-6">
        <div className="flex flex-col gap-3">
          <Chip tone="solar">Méthode</Chip>
          <h1 className="text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
            Comment le chiffre est obtenu
          </h1>
          <p className="text-[15px] leading-relaxed text-slate-400">
            Un dimensionnement n'est pas une règle de trois : c'est la rencontre heure par heure
            d'un ciel, d'un foyer et d'un contrat. Voici les cinq étapes, les hypothèses chiffrées,
            et ce que le calcul ne sait pas.
          </p>
        </div>

        <div className="flex flex-col gap-4">
          {STEPS.map((step, index) => (
            <Card key={step.title}>
              <SectionTitle eyebrow={`Étape ${index + 1}`} title={step.title} />
              <p className="mt-3 text-[13px] leading-relaxed text-slate-400">{step.body}</p>
            </Card>
          ))}
        </div>

        <Card>
          <SectionTitle
            eyebrow="Hypothèses"
            title="Les valeurs retenues"
            hint="Toutes sont modifiables depuis le formulaire, sauf celles qui décrivent le matériel."
          />
          <dl className="mt-4 flex flex-col divide-y divide-white/5">
            {ASSUMPTIONS.map(([label, value]) => (
              <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2.5">
                <dt className="text-[13px] text-slate-300">{label}</dt>
                <dd className="text-right text-[13px] tabular-nums text-slate-400">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card>
          <SectionTitle
            eyebrow="Tarifs"
            title="La grille utilisée"
            hint={
              catalog.data === undefined
                ? "Chargement…"
                : `Grille du ${catalog.data.effective_date}, prochaine révision prévue le ${catalog.data.next_revision ?? "1er février"}.`
            }
          />
          <div className="mt-4 flex flex-col gap-3">
            {catalog.data?.options.map((option) => (
              <div key={option.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-[13px] font-medium text-slate-100">{option.label}</p>
                <p className="mt-1 text-[12px] text-slate-400">{option.description}</p>
                <p className="mt-2 text-[12px] tabular-nums text-slate-500">
                  {option.kva.join(" · ")} kVA — abonnement de{" "}
                  {formatEur(option.subscription[String(option.kva[0] ?? 9)] ?? 0)} à{" "}
                  {formatEur(option.subscription[String(option.kva[option.kva.length - 1] ?? 9)] ?? 0)} par an
                </p>
              </div>
            ))}
            {catalog.data === undefined ? null : (
              <p className="text-[13px] leading-relaxed text-slate-400">
                Le surplus est valorisé {formatEur(catalog.data.injection.eur_per_kwh * 1000)} le MWh
                (soit {(catalog.data.injection.eur_per_kwh * 100).toFixed(1).replace(".", ",")} c€/kWh),
                et l'injection ajoute {formatEur(catalog.data.injection.surcharge_eur_per_year)} par an
                à l'abonnement.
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
          <SectionTitle eyebrow="Limites" title="Ce que le calcul ne sait pas" />
          <ul className="mt-4 flex flex-col gap-2.5">
            {LIMITS.map((limit) => (
              <li key={limit} className="flex gap-2 text-[13px] leading-relaxed text-slate-400">
                <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-amber-300/70" />
                {limit}
              </li>
            ))}
          </ul>
        </Card>

        <Callout tone="info" title="Vos données">
          Le fichier de consommation est envoyé au serveur pour être lu, puis oublié : ni le fichier,
          ni le résultat ne sont conservés. Une année de relevés tient dans quelques centaines de
          kilooctets et se lit en une fraction de seconde.
        </Callout>
      </main>
    </div>
  );
};

export const Route = createFileRoute("/methode")({
  component: MethodePage,
});
