# i18n — les langues de l'interface

_Français : cette page · [English](README.en.md)_

L'application parle français et anglais, français par défaut. Aucun composant ne lit de cookie et
aucune chaîne visible ne vit dans un `.tsx` : tout passe par ce module.

## Ce que contient le module

| Fichier | Rôle |
| --- | --- |
| `locale.ts` | `LOCALES`, `DEFAULT_LOCALE`, le type `Locale`, `resolveLocale` (cookie, `Accept-Language`), le nom du cookie et ses écritures. N'importe rien et ne formate rien : utilisable partout, y compris dans un test. |
| `fr.ts` | Le dictionnaire français, et le type `Messages` qui en découle. C'est la langue source : `export type Messages = typeof fr`. |
| `en.ts` | Le dictionnaire anglais, typé `satisfies Messages` : une clé manquante, une clé inventée ou des paramètres différents ne compilent pas. |
| `index.ts` | `MESSAGES`, `t` / `translate`, les formateurs liés à une langue (`Formatters`), `createI18n`. Réexporte `locale.ts`. |
| `provider.tsx` | `I18nProvider` et `useI18n()` : la langue, ses mots (`t`) et ses formateurs (`format`). |
| `request-locale.ts` | La résolution côté requête : le cookie sur le serveur, `document.cookie` dans le navigateur. Écrit le cookie quand le lecteur n'en a pas, pour que le serveur et le premier rendu du navigateur répondent la même langue. |

Les formateurs vivent dans `components/format.ts` : chaque fonction prend la langue en **dernier
argument**, avec le français par défaut. Un appel qui ne passe pas de langue garde donc exactement la
sortie française d'avant (espace fine insécable, virgule décimale, `−`, `janv.`, `13 h`), et c'est
`i18n/index.ts` qui les lie à une langue dans `Formatters`.

## Comment fonctionne la résolution

1. `routes/__root.tsx` appelle `contributedRootScreens.resolveLocale()` dans son `beforeLoad`. C'est
   `root-screens/pvscale.tsx`, donc `resolveRequestLocale()`, qui lit la requête : le cookie
   `PVSCALE_LOCALE`, sinon l'en-tête `Accept-Language`, sinon le français.
2. La réponse voyage dans le contexte du routeur comme le champ `locale` existant ; le document
   prend sa langue (`<html lang>`) dans `texts(locale)`.
3. `routes/__root.tsx` fournit `I18nProvider` à partir de ce contexte, donc le serveur et le premier
   rendu du navigateur ne peuvent pas diverger. Rien n'est lu pendant le rendu.
4. Le sélecteur (`components/locale-switch.tsx`) écrit le cookie puis appelle
   `router.invalidate()` : `beforeLoad` rejoue, la page se réaffiche dans l'autre langue sans
   rechargement.

## Ajouter une troisième langue

1. **Copier** `fr.ts` en `xx.ts`, et tout traduire. Les clés sont à points et suivent la page
   (`form.location.title`, `results.quote.verdict.pertinente`, `chart.year.noun`). Une valeur est une
   chaîne, ou une fonction des valeurs que la phrase fait varier ; ces valeurs arrivent **déjà
   formatées** (`format.kwh(x)`, pas `x`) : un dictionnaire ne formate jamais un nombre, c'est le
   formateur que la langue change.
2. **Déclarer la langue** dans `locale.ts` : ajouter `"xx"` à `LOCALES`. Rien d'autre à toucher là :
   `resolveLocale` accepte alors `xx`, `xx-YY` et `xx;q=0.8`. Laisser `DEFAULT_LOCALE` à `"fr"`.
3. **Enregistrer le dictionnaire** dans `index.ts` : `export const MESSAGES: Record<Locale, Messages>
   = { fr, en, xx };`. Le typage `Record<Locale, …>` refuse un dictionnaire oublié.
4. **Ajouter ses formateurs** dans `components/format.ts` :
   - `INTL_LOCALE` : la locale `Intl` (groupes de chiffres, séparateur décimal) ;
   - `formatEur` : la position du symbole `€` (après le chiffre en français, avant en anglais) ;
   - `formatPct` : l'espace avant `%` ou son absence ;
   - `formatYears` : le mot « an/ans » et son pluriel ;
   - `formatKw` : `kWc` ou `kWp` ;
   - `MONTHS` : les abréviations de mois ;
   - `hourLabel` : l'heure sur 24 h (`13 h`) ou sur 12 h (`1 pm`).
5. **Rien à faire pour les écrans racine** : `root-screens/pvscale.tsx` lit les clés `root.*` du
   dictionnaire, donc la page introuvable, la page d'erreur et la page de redéploiement suivent.
6. **Les unités** : `unit.kwc`, `unit.kwh` et `unit.eur` sont dans le dictionnaire, puisque « kWc »
   devient « kWp » en anglais. Une langue qui garde `kWc` recopie la valeur française.

### Vérifications à lancer

```bash
cd apps/web && bunx tsc --noEmit -p tsconfig.json   # les dictionnaires se comparent entre eux
cd apps/web && bun run test                         # graphiques et écrans racine, en français
cd /home/lasout/DEV/PVScale && bunx nx run web:check # construit, sert, rend chaque page
```

Pour voir la langue obtenue côté serveur, avec le serveur construit qui tourne
(`node .output/server/index.mjs`) :

```bash
curl -s -H 'Accept-Language: en-GB' http://localhost:3000/ | grep -o 'lang="en"' | head -1
curl -s -H 'Cookie: PVSCALE_LOCALE=en' http://localhost:3000/ | grep -o 'Size your solar installation' | head -1
```

## Ce qui n'est pas encore traduit

Le calcul Python rédige lui-même quelques phrases : verdicts de batterie et de devis, notes de repli
PVGIS, avertissements de lecture d'un fichier de consommation. Le formulaire envoie `locale` dans
`ConsumptionAnalyseRequest`, `ProductionRequest` et `StudyRequest`, et le domaine demande la clé
correspondante à `apps/api/src/api/solar/messages.py` dans cette langue. Deux choses restent en
français :

- les deux avertissements de série PVGIS (`pvgis.py` : heures vides dans la série, année demandée non
  couverte — composés sur place, sans passer par `messages.py`) ;
- les messages d'un fichier de consommation illisible (levés par `ConsumptionError`, rendus tels quels
  par l'API), qui s'adressent à la personne qui corrige le fichier, pas à celle qui lit la page.

Deux libellés restent en français sur la page anglaise, et c'est voulu : le nom du site par défaut
(`Lyon, Rhône`) et l'exemple d'adresse (`12 rue de la République, Lyon`), qui décrivent une base
d'adresses française.

Made with <3 by Lasout and AI
