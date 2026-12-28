# Journal des versions

Toutes les versions notables de PVScale, de la plus récente à la plus ancienne. Le format suit
[Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet suit le
[versionnage sémantique](https://semver.org/lang/fr/).

Une version est un tag Git `vX.Y.Z` sur `master` ; `dist/desktop/PVScale.exe` est reconstruit à partir
de ce tag avec `bash tools/desktop/build.sh`.

## [Unreleased]

### Ajouté

- **Documentation bilingue.** Le README, le guide utilisateur et la documentation technique existent
  en anglais et en français : `README.md` (anglais, page d'accueil du dépôt) et `README.fr.md`,
  `docs/USER-GUIDE.md` et `docs/GUIDE-UTILISATEUR.md`, `docs/DEVELOPMENT.md` et
  `docs/DEVELOPPEMENT.md`. Chaque paire porte une ligne de bascule en tête, et les deux éditions se
  modifient dans le même commit.

- **Builds Linux et macOS.** `--target linux` produit une vraie AppImage (entrée de bureau, icône,
  `AppRun`) à côté du binaire auto-extractible, et `--target macos` un `PVScale.app` signé ad hoc et
  zippé, avec son `Info.plist` et son icône `.icns`. La release publie les trois systèmes avec leurs
  empreintes ; le workflow construit chacun sur un runner de son système, puisque Linux et macOS
  embarquent leur propre CPython.

### Corrigé

- **Le build de bureau compile avec le Bun épinglé.** `bun build --compile` embarque le runtime de
  Bun : compilé avec le Bun 1.4.0 de la machine au lieu du 1.4.4 de `packageManager`, l'exécutable
  pesait 100 Mo et ne correspondait pas à celui de la release (125 Mo). Le script prend désormais la
  copie vérifiée du cache et s'arrête si elle manque.

## [0.2.2] — 2026-12-28

### Ajouté

- **Lancement sans la CLI `mistral`.** `bun run dev` (ou `bash tools/dev.sh`) démarre l'API et le
  serveur de développement du front côte à côte, avec des ports au choix (`--api-port`, `--web-port`)
  et, sur demande seulement, les migrations de la base (`--migrate`). Ctrl-C arrête les deux, et
  l'arrêt de l'un arrête l'autre. `mistral dev` reste le lanceur complet, avec les modules `agent` et
  `worker`.
- **Téléchargement en un clic.** La page Releases publie `PVScale.exe` et son SHA-256, et le README
  y renvoie en tête.

### Corrigé

- **Le workflow de release n'allait plus jusqu'au bout.** Il installait les dépendances Bun mais pas
  l'espace de travail Python, alors que `bun run check` y lance des cibles en `uv run --no-sync` :
  `v0.2.0` et `v0.2.1` se sont arrêtés sur « Failed to spawn », sans jamais construire ni publier
  l'exécutable.

## [0.2.1] — 2026-12-28

### Corrigé

- La version portable ouvre l'application dans la langue du navigateur à la première visite : ses
  pages sont pré-rendues en français, et une négociation unique, côté navigateur, aligne la langue
  sur celle de la personne quand elle n'a encore rien choisi. Un choix explicite n'est jamais écrasé.

## [0.2.0] — 2026-12-28

### Ajouté

- **Export PDF d'une étude.** Un bouton dans les résultats imprime la simulation en un document clair
  et paginé — recommandation, devis évalué, chiffres mensuels et journée type, verdicts batterie et
  tarifs — sans capture d'écran ni bibliothèque : le composeur du navigateur s'en charge, avec une
  feuille de style d'impression et un en-tête daté.
- **Application bilingue, français et anglais.** Toute l'interface est traduite (339 clés par langue),
  la langue se choisit dans l'en-tête et se retient d'une visite à l'autre ; le serveur et la première
  image du navigateur s'accordent sur la langue, et `<html lang>` la suit. Les nombres, les mois et
  les heures suivent la même langue (`2 333` / `2,333`, `janv.` / `Jan`).
- **Phrases du calcul traduites.** Le serveur rédige ses verdicts, ses notes et ses avertissements
  dans la langue de la demande (`StudyRequest.locale`), via un catalogue de messages unique
  (`apps/api/src/api/solar/messages.py`).
- **Gestion des releases.** `bash tools/release.sh X.Y.Z` ferme la section du journal, incrémente la
  version, commite et pose le tag ; `.github/workflows/release.yml` construit l'exécutable portable
  sur un runner propre et publie la release GitHub avec son empreinte SHA-256.

### Modifié

- Le pied de page affiche la version publiée à côté de la ligne de crédit.

## [0.1.0] — 2026-12-27

Première version publiée : l'application complète, de la saisie du projet à l'évaluation du devis,
utilisable en ligne comme en fichier exécutable portable.

### Ajouté

- **Dimensionnement heure par heure.** Production PVGIS 5.3 (Commission européenne) croisée avec la
  consommation réelle sur une année météo complète, puis comparaison de 12 puissances et 5 tailles de
  batterie.
- **Lecture des exports de compteur.** RÉSÉDA (courbe de charge à la demi-heure, relève journalière
  avec préambule), Enedis, Linky : unités, séparateurs, pas de temps et fuseau du site détectés.
- **Tarifs réglementés officiels.** Grille CRE en vigueur au 2026-08-01 (Base, Heures Creuses, Tempo),
  abonnements par kVA, primes et prix d'injection, comparaison des trois options.
- **Toiture à plusieurs pans**, chacun avec son inclinaison, son orientation et sa part de puissance.
- **Batterie**, avec son verdict chiffré : énergie déplacée, cycles, valeur nette, retour sur
  investissement, et la possibilité de charger aux heures creuses (arbitrage Tempo).
- **Évaluation d'un devis existant** : prix total, puissance et batterie saisis tels quels, pour
  savoir ce que vaut le devis reçu au lieu de dimensionner une installation théorique.
- **Graphiques interactifs** : réticule et légende flottante au survol, lecture au clavier (flèches,
  Début, Fin, Échap), export visuel de l'année, de la journée type et de la courbe de rentabilité.
- **Application de bureau portable** : `bash tools/desktop/build.sh` produit un unique
  `PVScale.exe` (Windows x64) embarquant Python, l'API et les pages, sans rien à installer.
  `--target linux` construit le même paquet pour vérification locale.
- **Documentation** : [README](README.md), [guide utilisateur](docs/GUIDE-UTILISATEUR.md) illustré et
  [documentation technique](docs/DEVELOPPEMENT.md).
- **Licence** MIT avec clause d'attribution des forks ([LICENSE](LICENSE)).

### Notes

- PVGIS indisponible n'est pas une panne : le calcul bascule sur un modèle ciel clair local et
  l'interface le signale.
- Les tarifs sont ceux d'une grille datée ; une nouvelle délibération de la CRE demande une mise à
  jour du dépôt (`apps/api/src/api/solar/tariffs.py`).

[Unreleased]: https://github.com/Lasout/PVScale/compare/v0.2.2...master
[0.2.2]: https://github.com/Lasout/PVScale/releases/tag/v0.2.2
[0.2.1]: https://github.com/Lasout/PVScale/releases/tag/v0.2.1
[0.2.0]: https://github.com/Lasout/PVScale/releases/tag/v0.2.0
[0.1.0]: https://github.com/Lasout/PVScale/releases/tag/v0.1.0
