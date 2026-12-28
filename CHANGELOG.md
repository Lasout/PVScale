# Journal des versions

Toutes les versions notables de PVScale, de la plus récente à la plus ancienne. Le format suit
[Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet suit le
[versionnage sémantique](https://semver.org/lang/fr/).

Une version est un tag Git `vX.Y.Z` sur `master` ; `dist/desktop/PVScale.exe` est reconstruit à partir
de ce tag avec `bash tools/desktop/build.sh`.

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

[0.1.0]: https://github.com/Lasout/PVScale/releases/tag/v0.1.0
