# Documentation technique

Pour qui reprend le dépôt : ce qu'il y a dedans, où chaque décision se prend, et comment ne pas se
tromper en le faisant tourner. Un monorepo Bun (JavaScript) et uv (Python) sous un seul graphe NX,
une API FastAPI, un front TanStack Start, et un domaine solaire en Python qui ne dépend d'aucun des
deux.

_Français : cette page · [English](DEVELOPMENT.md)_

## Architecture

Six projets dans le graphe NX (`bunx nx show projects`) :

| Projet | Rôle |
| --- | --- |
| `api` | L'API FastAPI (`apps/api`), servie sous `/api`. |
| `web` | Le front TanStack Start (`apps/web`), servi sous `/`. |
| `agent` | L'agent (`apps/agent`), déclaré comme module `agents`. |
| `worker` | Les workflows (`apps/worker`), déclarés comme module `workflows`. |
| `db` | Les migrations PostgreSQL (`packages/py/db`). |
| `fastapi-tanstack-start` | L'intégration qui possède le client d'API généré (`packages/ts/fastapi-tanstack-start`). |

Les autres paquets Python — `packages/py/cli`, `packages/py/env`, `packages/py/utils` — sont des
membres de l'espace de travail uv (`[tool.uv.workspace]` dans `pyproject.toml`), pas des projets NX :
ils n'ont pas de `project.json`, et s'utilisent par import ou par `bash tools/uv.sh run --all-packages
python -m cli`. Le domaine solaire, lui, vit dans l'API : `apps/api/src/api/solar/`.

**Les routes de l'API** sont déclarées dans `apps/api/src/api/routers/api/internal/`, un module par
famille :

- `tariffs.py` → `GET /api/tariffs`, le catalogue tarifaire que le formulaire lit pour dessiner ses
  listes ;
- `location.py` → `GET /api/location/search` et `GET /api/location/reverse` ;
- `consumption.py` → `POST /api/consumption/analyse`, la lecture d'un export avant tout calcul ;
- `studies.py` → `POST /api/studies` (l'étude complète) et `POST /api/studies/preview` (la production
  pour 1 kWc, celle des curseurs) ;
- `health.py` → les chemins `/health`, hors version et hors spécification OpenAPI.

Ce paquet ne nomme aucun segment d'URL (`segment = ""` dans son `__init__.py`) : ses modules
s'accrochent directement au préfixe de l'API, et `internal` n'apparaît pas dans les chemins. Il
déclare aussi une règle d'accès vide, qui veut dire « servi sans appelant » : le formulaire de
l'application appelle sa propre API, sans identité à propager. L'arbre est monté par
`create_api_router("api.routers")` dans `api/main.py` ; un sous-arbre qui omettrait la déclaration
d'accès échoue au démarrage.

Deux serveurs, deux usages : `api.main` est l'application déployée (tracing, métriques, sondes), et
`api.desktop` est celui de l'exécutable portable (voir « Le build de bureau »).

**Ce qui vit hors du graphe NX.** `tools/` porte les scripts qui ne sont pas des projets : `uv.sh` (le
seul chemin autorisé vers `uv`, avec les index configurés), `install.sh`, `gen-types.sh`, `db.sh`,
`release.sh` (voir « Versionner une release »), `dev.sh` et `desktop/` (le lanceur et le build de
l'exécutable).
`.github/workflows/release.yml` publie une version depuis un tag. `apps/web/src/i18n/` et
`apps/web/src/components/print-header.tsx` sont les deux modules transverses du front, décrits plus
bas.

## Le domaine solaire

`apps/api/src/api/solar/` contient tout le calcul, et ne connaît ni FastAPI ni le web. Chaque module a
une responsabilité, et une seule.

**`timeseries.py` — la grille horaire.** Une étude tient sur une année civile de 8 760 heures (8 784
les années bissextiles), exprimée en heure *standard* du site (UTC+1 en France métropolitaine), jamais
en heure civile : le changement d'heure ferait partager deux heures ou en perdrait une. Ce module
convertit les horodatages des deux sources — PVGIS en UTC, les exports de compteur en heure locale
avec ou sans décalage — vers cette grille unique, et fournit les découpages par mois dont les
graphiques ont besoin.

**`consumption.py` — l'export du compteur, ramené à une année horaire.** Plutôt qu'un analyseur par
fournisseur, le module renifle la forme du fichier : séparateur, en-tête, colonne de l'horloge,
colonne de la valeur, unité (W, kW, Wh, kWh par pas, index cumulé), pas de temps. Les lignes sont
ensuite rangées par clé calendaire (mois, jour, heure) puis projetées sur l'année météo de l'étude,
ce qui garde la saisonnalité et le rythme quotidien même si l'export date d'un autre millésime. Ce
qu'il a dû deviner part dans `warnings`, que le formulaire affiche. Il sait aussi fabriquer un profil
type (`synthetic_profile`) ou un profil uniforme (`flat_profile`) quand il n'y a pas de fichier.

**`tariffs.py` — la grille officielle, en données.** Tout est TTC et daté : `EFFECTIVE_DATE`
(2026-08-01), `NEXT_REVISION`, et les `SOURCES` — les délibérations CRE et les jeux de données
ODRÉ — affichées à côté de chaque prix dans l'interface. Le module expose les trois options (Base,
Heures creuses, Tempo), les abonnements par kVA, les préréglages d'heures creuses, le prix de
l'injection, et `hourly_prices()` qui rend un prix par heure de l'année. Le calendrier Tempo est
simulé : les 22 jours rouges sont les jours ouvrés les plus froids de l'année météo du site, hors
week-ends, ce qui est un scénario et non le calendrier publié par RTE — le module le dit.

**`pvgis.py` — le client de la Commission européenne.** `seriescalc` renvoie une année de puissance
horaire pour un plan donné. Deux détails dicteront vos modifications : les horodatages sont en UTC
avec un décalage de minute lié au balayage satellite (`:0010`, jamais `:00`), et l'hôte répond une
redirection vers une page de maintenance quand il est fermé, donc un `Content-Type` absent est une
panne et non une année vide. Une petite antémémoire (96 entrées) évite de redemander la même série
quand l'utilisateur bouge un réglage ; l'année par défaut est 2021, dans la plage 2005-2023 couverte
par SARAH3 et ERA5.

**`estimate.py` — le repli ciel clair.** Quand PVGIS ne répond pas, ce module calcule lui-même une
série horaire : géométrie solaire, indice de clarté mensuel selon la latitude, ciel isotrope, et
dérating en température. Il annonce ±15 % sur la production annuelle, et l'interface étiquette tout
résultat qui en vient comme une « estimation locale », jamais comme PVGIS. C'est ce qui rend
l'application utilisable hors ligne.

**`simulation.py` — le dispatch, la facture, l'économie.** Une heure, dans cet ordre : le solaire
couvre la consommation, le surplus charge la batterie, le reste part sur le réseau ; ce qui manque
sort de la batterie, puis du réseau. La recharge réseau existe mais reste facultative, avec une règle
simple et reproductible (l'heure la moins chère d'une journée dont l'heure la plus chère coûte au
moins le double). Le module porte aussi l'économie — valeur nette actualisée, retour, coût du kWh,
CO₂ évité, remplacement de la batterie en cours d'horizon —, la grille de recommandation
(`recommend`), et les deux verdicts en une phrase, `battery_verdict` et `quote_verdict`.

**`messages.py` — les phrases que le calcul rédige.** Verdicts, notes de source, avertissements de
lecture : le domaine ne compose plus une phrase française à la volée, il demande une clé. Le catalogue
est un dictionnaire `message -> langue -> gabarit` (aujourd'hui `fr` et `en`, testés pour avoir
exactement les mêmes clés), et `num()` y range aussi les nombres à la mode de la langue. Un échec de
PVGIS porte un `code` à côté de sa phrase d'opérateur, pour que la phrase du lecteur ne soit jamais
retrouvée par comparaison de texte. Une clé sans traduction retombe sur le français : une traduction
manquante dégrade une phrase, jamais une étude.

**`study.py` — l'ordre d'une étude.** C'est le chef d'orchestre, et son ordre compte : la production
d'abord, parce que PVGIS décide de l'année météo ; la consommation et les prix sont ensuite projetés
sur *cette* année, pour qu'une heure associe toujours une charge, une production et un prix. Une
requête PVGIS par pan, en parallèle, puis pondération par les parts de puissance ; la grille de
puissances et de batteries ; la recommandation ; l'analyse de batterie à la puissance qui couvre la
consommation annuelle ; le devis s'il y en a un ; la comparaison des trois options tarifaires ; les
profils mensuels et les journées types des graphiques.

**`models.py` — le contrat.** Les modèles Pydantic de la requête et de la réponse. Ils ne sont pas
décoratifs : le document OpenAPI est le contrat du front, et `gen-types` en fait les types TypeScript
contre lesquels le formulaire et les graphiques sont écrits. Un champ renommé ici casse la
vérification de types du front au lieu de vider un graphique.

**`geo.py`** complète l'ensemble : recherche d'adresse (Base Adresse Nationale, puis Nominatim) et
géocodage inverse, avec son propre cache et son propre délai d'attente.

## Contrat d'API

Le front ne code pas ses appels à la main : ils sont générés depuis l'OpenAPI de l'API.

```bash
bunx nx run fastapi-tanstack-start:gen-types         # régénère
bunx nx run fastapi-tanstack-start:gen-types-check   # échoue si ça a dérivé
```

`gen-types` passe par `bash tools/gen-types.sh` : il écrit `apps/api/openapi.json` à partir des
routes, puis régénère `apps/web/src/api/generated/` (types et SDK) avec `openapi-ts`. `gen-types-check`
régénère les deux dans une copie de travail et échoue s'ils diffèrent de ce qui est sur le disque ;
il compare l'arbre de travail, pas l'index Git, et il réécrit au passage ce qui avait dérivé. Le
client généré se commite avec le reste : `bun run install-all` le régénère, et
`fastapi-tanstack-start:check` — donc `bun run check` — vérifie qu'il est à jour.

## Commandes

```bash
bun run install-all
bun run dev          # ou : mistral dev
bun run check
```

- **`bun run install-all`** → `bash tools/install.sh`. Vérifie le Bun épinglé dans `packageManager`,
  le télécharge et le vérifie si besoin, puis lance `uv sync --all-packages` et `bun install`, et
  enfin `bash tools/gen-types.sh`. À relancer après un clone et après tout changement de dépendance
  ou de capacité.
- **`bun run dev`** → `bash tools/dev.sh` : l'API et le serveur de développement du front, côte à
  côte, dans le terminal, jusqu'à Ctrl-C. C'est le lanceur qui ne demande ni la CLI `mistral` ni
  compte sur elle : Bun et Python suffisent. Options `--api-port`, `--web-port` et `--migrate`
  (voir juste après).
- **`mistral dev`** lance les modules déclarés dans `mistral.json` : le web sur le port 3001, l'API sur
  le port 3000 (les routes sous `/api`), plus les modules `agent` et `worker`. Prenez-le quand vous
  touchez à ces deux-là, ou quand vous voulez que la CLI choisisse elle-même un port libre.
- **`bun run check`** → `nx run-many --target=build`, puis `nx run-many --target=check`. Concrètement :
  le build des pages, le test de fumée des routes (`bun scripts/smoke.ts`, c'est-à-dire `web:check`),
  la vérification de types et les tests de l'agent et du worker, et `gen-types-check` pour le client.
  C'est la commande à passer avant de dire qu'un changement est fait.

Les tests, projet par projet :

```bash
bash tools/uv.sh run --all-packages pytest apps/api/tests -q   # l'API et son domaine
cd apps/web && bun run test                                    # les composants, en jsdom
bunx nx run web:check                                          # le build, puis chaque route rendue
```

Le premier lance la suite Python de l'API — le domaine solaire et les routes — avec l'environnement
de l'espace de travail uv. Le deuxième lance les tests Bun du front (`bun test --preload
./src/test/setup.js`) : composants, curseurs de graphiques, écrans racine. Le troisième démarre le
serveur bâti et rend chaque route sans paramètre pour attraper ce que ni jsdom ni le bundler ne
voient : un module qui jette au chargement, un rendu serveur qui échoue.

> État constaté : `bash tools/uv.sh run --all-packages pytest apps/api/tests -q` passe **74 tests** et
> laisse 3 erreurs de collecte dans `apps/api/tests/test_metrics.py` (fixture `metric_reader`
> introuvable dans cet environnement ; `--ignore=apps/api/tests/test_metrics.py` les écarte et donne
> alors 68 tests au vert). Côté front, `bun run test` passe **59 tests** et laisse un échec
> préexistant, décrit dans « Pièges connus ».

### Le lanceur sans la CLI

```bash
bash tools/dev.sh                                  # API :3000, web :3001
bash tools/dev.sh --api-port 4000 --web-port 4001  # d'autres ports
bash tools/dev.sh --migrate                        # passe aussi `python -m cli pre-start`
```

Le script démarre `bash tools/uv.sh run --no-sync python -m api.dev` (l'API, qui se recharge à chaque
changement) puis attend que `/api/health/live` réponde avant de démarrer `bun run dev` dans
`apps/web`. Il exporte `BACKEND_PORT` pour le front — la variable que lit
`apps/web/vite-plugins/fastapi-tanstack-start.ts` pour envoyer `/api` vers l'API — et `PORT` pour
l'API, exactement comme le fait `mistral dev`. Chaque serveur tourne dans son propre groupe de
processus (`setsid` là où il existe) : Ctrl-C les arrête tous les deux, et l'arrêt de l'un arrête
l'autre, pour qu'aucun ne survive au terminal qui l'a lancé.

Deux différences assumées avec `mistral dev` :

- les modules `agent` et `worker` ne sont pas démarrés : ils servent l'application déployée, et rien
  de ce que le navigateur appelle ne passe par eux ;
- l'étape `python -m cli pre-start` (migrations) est facultative, derrière `--migrate`. Un premier
  lancement ne doit pas exiger un PostgreSQL pour afficher un formulaire qui ne le lit pas.

Le script refuse de démarrer si `.venv` ou `apps/web/node_modules` manquent (`bun run install-all`
d'abord), et si l'un des deux ports est déjà occupé : l'API ne dérive pas vers un port que le proxy du
front ne connaît pas.

## Mettre à jour la grille tarifaire

Tout est dans `apps/api/src/api/solar/tariffs.py`, et nulle part ailleurs :

- `EFFECTIVE_DATE` (et `EFFECTIVE_FROM`), la date d'entrée en vigueur affichée dans l'en-tête ;
- `NEXT_REVISION`, qui fait passer `is_current()` à `False` et permet à l'interface de dire « grille à
  mettre à jour » plutôt que de présenter des prix périmés comme courants ;
- `SOURCES`, la liste des délibérations citées, affichée sur la page « Méthode & sources » ;
- les trois `Option` (`BASE`, `HPHC`, `TEMPO`) : prix de l'énergie, abonnement par kVA, puissances
  proposées ;
- si besoin `INJECTION_EUR_PER_KWH`, `INJECTION_SURCHARGE_EUR_PER_YEAR`, `PRIME_AUTOCONSO_EUR_PER_KWC`
  et `CAPEX_HINT`.

Deux tests épinglent la grille et tomberont avec elle, ce qui est leur travail :
`test_the_tariff_grid_refuses_what_does_not_exist` (un abonnement Base 12 kVA vaut 286,86 €/an, et
Base s'arrête à 15 kVA) et
`test_a_custom_heures_creuses_window_must_have_eight_hours`, tous deux dans
`apps/api/tests/test_solar_domain.py`. `test_the_tariff_route_serves_the_grid_in_force`, dans
`test_solar_routes.py`, vérifie que `GET /api/tariffs` sert exactement `tariffs.catalog()`. Mettez à
jour la grille, puis ces valeurs, puis `CHANGELOG.md`.

## Langues

L'interface parle français et anglais. Le français est la langue par défaut ; l'anglais est une
traduction complète, pas un repli.

**Où vivent les mots.** `apps/web/src/i18n/` :

| Fichier | Rôle |
| --- | --- |
| `locale.ts` | `LOCALES`, `DEFAULT_LOCALE` (`fr`), `resolveLocale()`, le nom et la valeur du cookie. N'importe rien. |
| `fr.ts` | Le dictionnaire français ; son type (`Messages`) est la forme que toute autre langue doit avoir. |
| `en.ts` | Le dictionnaire anglais, `satisfies Messages` : une clé manquante ou en trop casse `tsc`. |
| `index.ts` | `t(locale, clé, params)`, `formatters(locale)` (nombres, euros, kWh, pourcentages, années, mois, heures, dates), `createI18n()`. |
| `provider.tsx` | `I18nProvider` et `useI18n()` ; le contexte par défaut est le français, pour un rendu hors application. |
| `request-locale.ts` | La résolution serveur/navigateur, et l'écriture du cookie quand le lecteur n'en a pas. |
| `i18n.test.ts` | Parité des clés, résolution, et la forme française figée au caractère près. |
| `README.md` | Comment ajouter une langue, pour un contributeur. |

**Comment la langue est choisie.** `routes/__root.tsx` appelle `resolveRequestLocale()` dans son
`beforeLoad` : sur le serveur, cookie `PVSCALE_LOCALE` puis en-tête `Accept-Language` ; dans le
navigateur, le même cookie puis `navigator.languages`. La réponse voyage dans le contexte du routeur
(champ `locale`), donc le serveur et la première image du navigateur s'accordent. Le sélecteur
`components/locale-switch.tsx` écrit le cookie et appelle `router.invalidate()` : pas de rechargement,
le formulaire reste rempli. `<html lang>` suit.

**Les phrases du serveur.** Le domaine ne compose pas de français à la volée : il demande une clé à
`apps/api/src/api/solar/messages.py`, avec la langue de la requête (`StudyRequest.locale`,
`ProductionRequest.locale`, `ConsumptionAnalyseRequest.locale`). Un échec de PVGIS porte un `code`
(`maintenance`, `unreachable`, `throttled`, …) et le catalogue le traduit ; un code inconnu retombe
sur la phrase d'origine. Les messages d'erreur d'un fichier illisible restent en français : ils
s'adressent à la personne qui corrige le fichier.

**Ajouter une troisième langue.** Copier `fr.ts`, traduire, ajouter la langue à `LOCALES` dans
`locale.ts`, lui donner ses formatrices dans `formatters()`, ajouter sa colonne dans
`messages.py` pour les phrases du serveur, et lancer `bunx tsc --noEmit -p apps/web/tsconfig.json`,
`bun run test` et `bash tools/uv.sh run --all-packages pytest apps/api/tests -q`. `i18n/README.md`
détaille la même chose côté interface.

**Le piège du paquet portable.** Ses pages sont pré-rendues au build, donc en français, sans lecteur
devant elles. Une négociation unique côté navigateur (`NegotiateLocale` dans `__root.tsx`) aligne la
langue sur celle du navigateur quand aucun cookie n'existe ; un choix explicite n'est jamais écrasé.
Conséquence assumée : la première image est en français, puis bascule.

## Export PDF

Il n'y a pas de bibliothèque PDF, et c'est volontaire : l'application imprime. `Exporter en PDF`,
dans les résultats, appelle `window.print()` ; le composeur du navigateur produit le fichier. Cela
fonctionne à l'identique depuis un déploiement et depuis l'exécutable portable, sans rien embarquer.

- `apps/web/src/index.css` porte la feuille `@media print` : fond blanc, textes slate, accents à
  contraste lisible, encadrés sans ombre, `@page { size: A4; margin: 14mm 12mm }`.
- `.pv-card` (posée par `Card`) et les `svg` ne se coupent pas entre deux pages ; les titres restent
  avec leur contenu (`break-after: avoid`).
- `.no-print` retire du papier ce qui n'est pas l'étude : en-tête, héros, formulaire, colonne latérale,
  sélecteur de langue, devtools, infobulles des graphiques ; `.print-only` ajoute ce qui n'existe que
  sur papier (`components/print-header.tsx` : nom, version, site, date de l'étude, ligne de crédit).
- Une étude complète tient en 8 pages A4 ; la première porte à elle seule la recommandation, ce qui
  est la page qu'on garde.

Pour vérifier une modification du rendu papier : construire (`PVSCALE_DESKTOP=1 bunx nx run
web:build`), servir (`python -m api.desktop --web apps/web/.output/public`), puis imprimer avec un
navigateur piloté et compter les pages du fichier obtenu.

## Le build de bureau

```bash
bash tools/desktop/build.sh                    # dist/desktop/PVScale.exe (Windows x64, cross-compilé)
bash tools/desktop/build.sh --target linux     # dist/desktop/linux-x64/PVScale
                                               # + dist/desktop/PVScale-x86_64.AppImage
bash tools/desktop/build.sh --target macos     # dist/desktop/PVScale-macos-<arch>.zip (sur macOS)
bash tools/desktop/build.sh --no-appimage      # Linux : le binaire seul, sans l'AppImage
bash tools/desktop/build.sh --keep             # garde l'étape de travail pour inspecter
```

Trois cibles, et une règle qui explique les deux dernières : **chaque cible assemble le CPython de la
machine qui la fabrique**. Windows fait exception, son runtime étant le zip `embeddable` de
python.org, identique partout et donc cross-compilable. `--target linux` et `--target macos` refusent
donc de s'exécuter ailleurs que sur leur système, avec un message qui dit pourquoi plutôt qu'un échec
de résolution de roues. Le workflow de release lance chacun sur un runner de son système.

Le script (`tools/desktop/build.sh`) assemble quatre choses :

1. **Les pages** : `PVSCALE_DESKTOP=1 bunx nx run web:build` rend chaque route une fois dans
   `.output/public`. Sans ce drapeau, le build continue de rendre à la demande, ce que fait
   l'application déployée ; avec lui, une page sort du disque au lieu d'un rendu serveur. Les copies
   précompressées (`.br`, `.gz`) sont supprimées, puisque le serveur de bureau sert les fichiers
   simples.
2. **Les sources de l'API** : `api/__init__.py`, `api/desktop.py`, `api/solar/` en entier, et les
   quatre modules de routes (`tariffs`, `location`, `consumption`, `studies`) avec leurs `__init__`.
   `health.py` reste dehors : il importe l'environnement du déploiement et le tracing. Un petit
   `app/pvscale.py` sert de point d'entrée, pour que le paquet voisin soit trouvé sans `-m`.
3. **Le runtime Python** : la distribution embarquable de CPython 3.12.10 (téléchargée une fois dans
   `.cache/desktop/`), plus quatre roues installées dans `Lib/site-packages` — `fastapi`, `uvicorn`,
   `httpx`, `pydantic` — en `--only-binary :all:`, parce qu'une cible n'a pas de compilateur. Rien de
   l'environnement de l'espace de travail n'est copié : le paquet ne peut pas grossir d'une
   dépendance que seul le déploiement utilise.
4. **L'exécutable** : `bun build --compile --target=bun-windows-x64` sur `launcher.ts`. Le runtime de
   Bun est compilé dedans et pèse l'essentiel du fichier : environ 125 Mo au total. C'est aussi
   pourquoi le script refuse de compiler avec un autre Bun que celui épinglé dans `packageManager` —
   il prend la copie vérifiée que `tools/install.sh` a mise en cache, et s'arrête sinon. Deux Bun
   différents donnent deux tailles, donc deux binaires pour le même tag.

**Le fichier `python312._pth`.** La distribution embarquable est isolée : `python312._pth` est le seul
endroit où elle cherche ses modules, et `import site` y est désactivé tant que le fichier ne le
demande pas. Le script l'écrit donc explicitement — le zip de la bibliothèque standard, `.`,
`Lib\site-packages`, `..\app`, puis `import site`. Sans cette dernière ligne, aucun paquet installé
ne serait importable ; sans `..\app`, `api.desktop` serait introuvable.

**Le payload.** Les trois dossiers (`app`, `python`, `web`) partent dans `payload.tar.gz`, construit
avec `tar --sort=name --owner=0 --group=0` pour être reproductible. Son empreinte SHA-256, tronquée à
12 caractères, devient le `BUILD_ID` — c'est-à-dire le nom du dossier de cache : deux builds du même
arbre se décompressent au même endroit, un nouveau build se décompresse ailleurs. `build-info.ts` est
écrit à côté du lanceur avec cet identifiant, la version lue dans `package.json`, le nom et le port.

**Le lanceur** (`tools/desktop/launcher.ts`) est le programme que la personne double-clique : il
décompresse le payload dans `%LOCALAPPDATA%\PVScale\<build>` — ou `~/.cache/PVScale/<build>` ailleurs,
`PVSCALE_HOME` forçant le chemin — via un dossier `.unpacking` renommé à la fin, pour qu'une
interruption ne laisse jamais un runtime à moitié rempli. Puis il lance `python app/pvscale.py --web …
--port 8722 --open` et relaie les signaux. Le serveur ouvre le navigateur quand `/api/tariffs`
répond, sur le premier port libre à partir de 8722.

**Pourquoi `api.desktop` est séparé de `api.main`.** Le déployé est composé derrière une passerelle :
`/api` va vers FastAPI, `/` vers le serveur web, et le bundle navigateur appelle sa propre origine
(`VITE_API_URL` vide). Un exécutable n'a pas de passerelle : `desktop.py` fait donc son travail — il
monte les mêmes modules de routes aux mêmes chemins, sert les pages sur la même origine, et reste
délibérément nu (ni tracing, ni métriques, ni sondes). C'est aussi ce qui garde l'exécutable petit :
quatre paquets suffisent.

**Les types MIME explicites.** Le serveur de bureau déclare lui-même les types des extensions qu'il
sert (`.js`, `.css`, `.webmanifest`, `.woff2`…). La raison est concrète : `mimetypes` lit le registre
Windows, où `.js` est assez souvent enregistré comme texte brut pour qu'un script de module soit
refusé. Le reste retombe sur la déduction habituelle. `desktop.py` répond aussi le manifeste quand
le build n'en a pas laissé (route serveur impossible à prérendre), et refuse tout chemin qui
remonterait hors du dossier web.

**L'exécutable Windows est cross-compilé.** Il est assemblé, compilé et inspecté depuis n'importe
quelle machine, mais seul Windows peut le lancer. C'est la raison d'être de `--target linux` : il
exerce la même archive, le même lanceur et le même serveur, avec le même jeu de quatre paquets, pour
attraper un paquet cassé avant de l'envoyer à quelqu'un. Les tests de
`apps/api/tests/test_desktop.py` couvrent le serveur lui-même (pages, actifs hachés, chemins d'API,
404, remontée de chemin, manifeste, port libre).

**L'AppImage Linux.** Le binaire compilé est déjà autonome ; l'AppImage ajoute ce qu'un fichier posé
au hasard n'a pas : une entrée de bureau, un nom dans le menu des applications et une icône.
`make_appimage` assemble un AppDir (`usr/bin/PVScale`, `pvscale.desktop`, `pvscale.png`, `.DirIcon`,
`AppRun` qui fait `exec "$APPDIR/usr/bin/PVScale" "$@"`) puis appelle `appimagetool`, téléchargé une
fois dans `.cache/desktop/`. Deux choses à savoir :

- `appimagetool` est lui-même une AppImage : il est lancé avec `--appimage-extract-and-run`, comme
  l'image produite peut l'être, parce que FUSE manque sur les systèmes minimaux et dans les
  conteneurs. Une personne dont la distribution n'a pas FUSE utilise le même drapeau.
- si le téléchargement ou la fabrication échoue, le script le dit et **laisse le binaire seul**, qui
  est un build complet. Une AppImage en moins n'est pas un build en moins.

L'image est en lecture seule une fois montée ; le payload se décompresse donc dans
`~/.cache/PVScale/<build>`, comme pour le binaire nu.

**Le bundle macOS.** macOS ne lance pas un Mach-O posé dans un dossier : il lui faut un `.app`, avec
`Contents/MacOS/PVScale`, un `Contents/Info.plist` (identifiant, version, exécutable, `LSMinimum
SystemVersion` 11.0) et `Contents/Resources/AppIcon.icns`. L'icône se fabrique avec `sips` et
`iconutil` à partir des deux PNG que l'application web embarque déjà (`apps/web/src/assets/`). Le
bundle est ensuite signé **ad hoc** (`codesign --sign -`) : un binaire arm64 doit porter au moins
cela pour démarrer, et Gatekeeper inspecte le bundle, pas le fichier nu. Ce n'est pas une signature
Developer ID, donc au premier lancement d'une copie téléchargée il faut un clic droit → Ouvrir, ou
`xattr -dr com.apple.quarantine PVScale.app`. Le `.app` est distribué dans un zip, parce qu'un
téléchargement doit conserver le bit exécutable et la forme du dossier.

`--target macos` construit pour l'architecture de la machine (`arm64` sur Apple Silicon, `x64` sur
Intel) et nomme le fichier en conséquence : `PVScale-macos-arm64.zip`.

**L'iconographie vit dans `icons/`.** Un seul jeu, six dossiers, et chaque surface y prend son icône :
`icons/desktop/pvscale.ico` pour l'exécutable Windows, `pvscale.icns` pour le bundle macOS,
`icons/png/pvscale-512.png` pour l'AppImage et son entrée de bureau, `icons/web/` pour le favicon,
l'icône de téléphone et le manifeste. `icons/ios/` et `icons/android/` ne servent pas — cette
application n'a pas de build mobile — et restent dans le dépôt tels que le jeu les a fournis. Deux
consommateurs du web ont besoin des pixels *dans* le bundle : `apps/web/src/assets/app-icon-*.png`
sont les PNG d'`icons/web/`, incorporés en `data:` dans la route du manifeste, et `build.sh` copie
`icons/web/icon-*.png` dans `web/icons/` du payload.

## Signer l'exécutable Windows

Un `PVScale.exe` tout neuf fait apparaître **« Windows a protégé votre ordinateur »**. C'est
SmartScreen, et ce n'est pas un défaut du build : le fichier n'est pas signé, et SmartScreen avertit
pour tout exécutable qu'il n'a jamais vu, signé ou non, tant que cet exécutable n'a pas acquis une
réputation. Deux choses changent l'issue, et deux seulement :

1. **une signature Authenticode** délivrée par une autorité de certification, qui dit à Windows qui
   publie le fichier ;
2. **la réputation**, que Microsoft accumule à partir des téléchargements et des exécutions sans
   incident. Un certificat OV part de zéro, l'avertissement peut donc survivre un moment ; un
   certificat EV obtient sa réputation immédiatement. Un certificat auto-signé n'aide à rien — il est
   non fiable par définition, et Windows le traite plus mal que pas de signature du tout.

Le workflow de release est prêt pour la première : deux secrets de dépôt, et le job Windows signe
chaque build avant d'en calculer l'empreinte, puis vérifie la signature avec `signtool verify /pa`.

| Secret | Contenu |
| --- | --- |
| `WINDOWS_SIGNING_PFX` | le certificat et sa clé privée, en `.pfx` encodé en base64 (`base64 -w0 cert.pfx`) |
| `WINDOWS_SIGNING_PASSWORD` | le mot de passe du `.pfx` |

Sans eux, l'étape est ignorée et la note de version continue de dire que le fichier n'est pas signé.
Où trouver un certificat :

- **gratuit pour les projets libres** : [SignPath Foundation](https://signpath.org/) signe les projets
  à dépôt public dont la licence est éligible (le MIT de PVScale l'est) ; la signature passe alors par
  leur action GitHub plutôt que par `signtool` ;
- **payant, à l'année** : un certificat de signature de code OV ou EV chez une AC commerciale. Depuis
  juin 2023, la clé privée doit vivre dans un jeton matériel ou un HSM en ligne : une CI signe donc
  par le service de l'AC (DigiCert KeyLocker, Azure Key Vault) plutôt qu'avec un `.pfx` — les deux
  secrets ci-dessus deviennent alors les identifiants de ce service ;
- **Azure Trusted Signing**, pour une organisation établie depuis trois ans.

Rien d'autre n'aide. Gonfler l'exécutable, le renommer ou le construire autrement aggrave
l'avertissement, parce que ce sont les formes que prend un logiciel malveillant.

`--windows-icon` est la seule chose qui ne se cross-compile pas : Bun n'écrit de ressources PE que
lorsqu'il compile *sous* Windows, et la release construit donc l'exécutable sur un runner
`windows-latest` — c'est ce qui donne au `.exe` son icône dans l'Explorateur et la barre des tâches.
Un cross-build depuis Linux fonctionne toujours et dit en une ligne qu'il a gardé l'icône de Bun.

## Versionner une release

Une version est un numéro, un paragraphe de journal, un commit et un tag ; le script fait les quatre
d'un coup, et le tag déclenche la publication.

```bash
# 1. Décrire ce qui change, sous la section déjà présente en haut du journal
$EDITOR CHANGELOG.md        # ## [Unreleased]

# 2. Vérifier ce que le script ferait
bash tools/release.sh 0.2.0 --dry-run

# 3. Publier : version, journal, commit, tag, push du commit et du tag
bash tools/release.sh 0.2.0 --push
```

Ce que `tools/release.sh` fait, dans l'ordre :

1. Refuse un arbre de travail sale, une version qui n'est pas `X.Y.Z`, et un tag déjà existant.
2. Ferme la section `## [Unreleased]` du journal en `## [X.Y.Z] — AAAA-MM-JJ`, en ouvre une neuve, et
   met à jour les liens de comparaison en bas de fichier.
3. Écrit la version dans `package.json` à la racine — le seul endroit où elle vit : `vite.config.ts`
   la lit au build, `tools/desktop/build.sh` l'inscrit dans l'exécutable, et le pied de page de
   l'application l'affiche.
4. Commite (`chore(release): vX.Y.Z`) et pose un tag annoté `vX.Y.Z`.
5. Avec `--push`, pousse le commit et le tag.

Le tag prend la suite, en deux temps.

Une matrice de construction, une entrée par système (`ubuntu-latest` pour Windows et Linux,
`macos-latest` pour macOS) : chaque job installe l'espace de travail, vérifie le commit
(`bun run check`), construit sa cible (`bash tools/desktop/build.sh --target …`) et dépose ses
fichiers en artefact de run, avec `sha256sum` ou `shasum` selon ce que la machine a. Le job macOS
n'est pas une formalité : c'est la seule machine capable d'assembler le `.app` et de le signer.

Puis le job `publish`, déclenché seulement sur un tag : il télécharge les trois artefacts côte à côte,
rédige la note de version à partir de l'entrée du journal, et crée la release avec les six fichiers.
Rien n'est téléversé depuis la machine qui prépare la version, et ce qui est publié vient toujours du
commit tagué.

Le déploiement de l'application en ligne reste distinct : `mistral deploy` déploie le commit poussé,
donc commitez et poussez avant de déployer.

## Licence et attribution

Le dépôt est sous MIT, avec une clause d'attribution pour les forks (voir `LICENSE`). Ce qu'un fork
doit garder :

- le fichier `LICENSE`, avec son texte et sa clause ;
- une mention visible par ses utilisateurs — README, écran « à propos », page de crédits ou
  distribution des sources — disant que le travail dérive de PVScale, avec l'origine :

  ```text
  PVScale — https://github.com/Lasout/PVScale
  Made with <3 by Lasout and AI
  ```

La ligne de crédit que l'application affiche déjà (`apps/web/src/routes/__root.tsx`) suffit à
remplir cette obligation. La retirer, ou présenter le travail comme original, ne le remplit pas. Les
tarifs réglementés (CRE) et les données PVGIS gardent leurs propres termes.

## Pièges connus

- **Le port 8722 peut être pris.** `api.desktop` cherche alors le premier port libre dans les vingt
  suivants (8723, 8724…) et l'affiche au démarrage : si deux copies tournent, elles n'écoutent pas au
  même endroit. Le numéro réel est écrit dans la console (« PVScale — http://127.0.0.1:8723/ »).
- **PVGIS en maintenance.** L'hôte public ferme pour entretien et répond une redirection au lieu
  d'une erreur. L'API ne rend pas 503 pour autant : l'étude bascule sur `estimate.py`, `source.degraded`
  passe à `true` et l'interface le signale. Un résultat « estimation locale » n'est pas une panne de
  l'application, seulement une précision moindre.
- **`bun install` seul ne suffit pas.** Il n'installe qu'un des deux espaces de travail et ne
  régénère pas le client d'API : passez par `bun run install-all`. De même, `uv sync` sans
  `--all-packages` laisse les membres de l'espace de travail de côté ; utilisez `tools/uv.sh`.
- **La première image du paquet portable est en français.** Ses pages sont pré-rendues sans lecteur ;
  une négociation côté navigateur bascule ensuite sur la langue du navigateur. C'est un choix, pas un
  bug : une page pré-rendue ne peut pas connaître celui qui la reçoit.
- **`tools/release.sh` refuse un arbre sale, et il a raison.** Le tag doit pointer sur un commit qui
  contient exactement ce qui est publié ; commitez avant, ou lancez `--dry-run` pour voir le plan.
- **Le Bun qui compile décide du binaire.** `bun build --compile` embarque le runtime de Bun :
  compiler avec un Bun 1.4.0 quand `packageManager` épingle 1.4.4 donne un exécutable de 100 Mo au
  lieu de 125, sans qu'aucune ligne de code ne change. `tools/desktop/build.sh` prend donc la copie
  épinglée du cache (`~/.cache/mistral/bun/<version>/bin`) et refuse de continuer si elle manque —
  `bun run install-all` la télécharge et la vérifie.
- **L'exécutable Windows n'est jamais exécuté ici.** Il est cross-compilé et inspecté ; `--target
  linux` construit le même paquet pour la vérification de bout en bout. Ne dites pas qu'un
  changement du lanceur est vérifié s'il n'a été vérifié que sur Linux.
- **Le build macOS n'est jamais lancé ici.** Il se construit sur un runner macOS, et son `.app` n'a
  été ni ouvert ni notarié : la CI prouve que le bundle est assemblé et signé ad hoc, pas qu'il
  démarre sur un Mac. Dites-le ainsi.
- **Un test du front échoue déjà.** `bun run test` dans `apps/web` laisse un échec préexistant dans
  `src/root-screens.test.tsx` : « a source's own screens replace the plain ones, given the words and
  the paths ». Le reste de la suite passe ; ne le prenez pas pour la conséquence de votre changement,
  et ne le corrigez pas au passage.

## Tenir cette documentation à jour

Trois documents, chacun en deux langues, et chacun vérifie des choses différentes :

| Fichiers | À revoir quand… |
| --- | --- |
| `README.md` · `README.fr.md` | une fonctionnalité apparaît ou disparaît ; la taille de l'exécutable change ; une commande est renommée. |
| `docs/USER-GUIDE.md` · `docs/GUIDE-UTILISATEUR.md` | l'écran change (libellé, section du formulaire, carte de résultat, bouton) : les captures sont refaites avec le paquet de bureau. |
| `docs/DEVELOPMENT.md` · `docs/DEVELOPPEMENT.md` | un module apparaît dans `apps/api/src/api/solar/`, une commande change, les nombres de tests ou de pages bougent. |

Les deux éditions d'un même document se modifient **dans le même commit** : une phrase ajoutée d'un
côté et pas de l'autre est une documentation fausse dans une langue. Les captures de `docs/img/`
montrent l'interface française ; le guide anglais le dit plutôt que d'entretenir une seconde série
d'images.

Les règles qui lient les trois, elles, vivent dans `AGENTS.md` (et son pendant `CLAUDE.md`) : lecture
obligatoire avant de toucher au dépôt, par un agent comme par un humain.

Les chiffres qui vieillissent le plus vite, et qu'il faut recompter plutôt que recopier :
`bash tools/uv.sh run --all-packages pytest apps/api/tests -q` (tests Python), `cd apps/web && bun run
test` (tests du front), et le nombre de pages d'un export PDF. Un état daté se présente comme un état
constaté, jamais comme une règle.

Les captures de `docs/img/` se refont depuis le paquet de bureau : `PVSCALE_DESKTOP=1 bunx nx run
web:build`, puis `bash tools/uv.sh run --all-packages python -m api.desktop --web
apps/web/.output/public`, puis un navigateur piloté qui remplit le formulaire, lance une étude et
photographie chaque carte.

Made with <3 by Lasout and AI
