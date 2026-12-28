# PVScale

Dimensionnez votre installation solaire heure par heure, chiffres à l'appui.

PVScale répond à une question simple, posée en une soirée devant un devis : faut-il installer du
solaire, quelle puissance, avec ou sans batterie — et ce devis qu'on vous tend est-il correct ?
L'application croise votre toiture, votre consommation réelle, votre tarif EDF et le prix du devis
sur une année météo complète, heure par heure, puis compare chaque puissance et chaque capacité de
batterie.

![Accueil de PVScale](docs/img/01-accueil.png)

**[Télécharger PVScale.exe](https://github.com/Lasout/PVScale/releases/latest)** — Windows x64, un
seul fichier d'environ 125 Mo, rien à installer, à côté duquel la release publie son SHA-256.

## Ce que ça fait

- **Production heure par heure**, sur une année entière, par PVGIS 5.3 (Commission européenne) :
  base SARAH3 en Europe, ERA5 ailleurs.
- **Lecture des exports de compteur** : RÉSÉDA, Enedis, Linky. Séparateur, en-tête, unité (W, kW, Wh,
  kWh par pas, index cumulé), pas de temps et fuseau du site sont déduits du fichier, et signalés
  quand ils sont devinés.
- **Grille tarifaire officielle du 2026-08-01** (CRE) : option Base, option Heures Creuses, option
  Tempo, abonnements par kVA, prix de l'injection. Les sources et la date sont affichées à côté de
  chaque prix.
- **Toiture à plusieurs pans**, chacun avec son inclinaison, son orientation et sa part de la
  puissance installée ; les productions s'additionnent au prorata.
- **Grille de puissances × batteries** : de 1 à 12 kWc et 0, 2, 4, 6 ou 10 kWh de batterie comparés
  à météo, consommation et prix identiques.
- **Verdict batterie** chiffré : énergie déplacée, cycles par an, prix, valeur nette et retour sur
  investissement, avec un verdict par capacité.
- **Évaluation d'un devis existant** : le prix, la puissance et la batterie du devis sont saisis
  tels quels, simulés à leur propre prix, puis mis en regard de la configuration que l'étude
  recommande.
- **Graphiques interactifs** : réticule et légende flottante au survol, lecture au clavier, vue de
  l'année, journée type et courbe de dimensionnement.
- **Export PDF** d'une étude : un document clair et paginé, prêt à imprimer ou à envoyer à un
  installateur, produit par le composeur du navigateur, sans bibliothèque.
- **Français et anglais** : toute l'interface est traduite, la langue se choisit dans l'en-tête et se
  retient, nombres et dates compris ; les phrases que le calcul rédige suivent la même langue.

## Comment ça calcule

Les étapes sont celles de `apps/api/src/api/solar/study.py`, dans cet ordre.

1. **Production.** Une requête PVGIS par pan, en parallèle, pour 1 kWc : une année de kWh horaires et
   de températures. Si PVGIS ne répond pas, un modèle ciel clair local prend le relais et le calcul
   se déclare « estimation locale », jamais PVGIS.
2. **Consommation.** Un export de compteur, un total annuel ou un profil type est ramené sur la
   *même* année météo que la production, pour qu'une heure associe toujours une consommation, une
   production et un prix.
3. **Prix horaire.** La grille CRE donne un prix par heure (heures pleines, heures creuses, couleur
   Tempo du jour) et un abonnement par kVA.
4. **Dispatch heure par heure.** Le solaire couvre d'abord la consommation, le surplus charge la
   batterie puis part sur le réseau ; ce qui manque sort de la batterie, puis du réseau.
5. **Économies, valeur nette, retour.** La facture évitée, moins l'entretien, actualisée à 4 % sur
   25 ans, donne la valeur nette ; la dépense divisée par les économies annuelles donne le retour sur
   investissement.
6. **Verdicts.** La configuration retenue dépend de l'objectif choisi (couverture, valeur, retour) ;
   la batterie et le devis reçoivent chacun un verdict et une phrase qui l'explique.

## Démarrer

```bash
bun run install-all   # installe les deux espaces de travail (uv + bun) et régénère le client d'API
bun run dev           # lance l'application
bun run check         # build, puis les vérifications de chaque projet
```

L'interface répond sur <http://localhost:3001>, l'API sur <http://localhost:3000> (les routes sous
`/api`). `bun run install-all` est à relancer après avoir cloné et après tout changement de
dépendance.

`bun run dev` n'a besoin que de Bun et de Python : il démarre l'API et le serveur de développement du
front côte à côte, puis s'arrête sur Ctrl-C.

```bash
bash tools/dev.sh --api-port 4000 --web-port 4001   # d'autres ports
bash tools/dev.sh --migrate                         # passe aussi les migrations de la base
```

Si vous avez la CLI `mistral`, `mistral dev` reste le lanceur complet : il démarre en plus les modules
`agent` et `worker`, et donne à l'API un port qu'aucun autre processus n'occupe.

## Version portable Windows

La version à utiliser est celle de la page [Releases](https://github.com/Lasout/PVScale/releases) :
elle est construite par la CI depuis le tag, sur un runner propre, et publiée avec son empreinte.

Pour la construire soi-même :

```bash
bash tools/desktop/build.sh
```

Le résultat est `dist/desktop/PVScale.exe` : un seul fichier d'environ 125 Mo (l'essentiel est le
runtime de Bun, compilé dedans), rien à installer. Il
embarque un Python 3.12, les sources de l'API et les pages déjà rendues ; au premier lancement il se
décompresse dans `%LOCALAPPDATA%\PVScale\<build>`, démarre le serveur sur `127.0.0.1:8722` et ouvre le
navigateur. Les lancements suivants partent directement du dossier décompressé.

```bash
bash tools/desktop/build.sh --target linux
```

construit le même paquet pour la machine qui le fabrique (`dist/desktop/linux-x64/PVScale`) : c'est
la vérification de bout en bout, puisque l'exécutable Windows est compilé ici mais ne peut être lancé
que sous Windows.

## Documentation

- [Guide utilisateur](docs/GUIDE-UTILISATEUR.md) — de la saisie du projet à la lecture des résultats,
  écran par écran.
- [Documentation technique](docs/DEVELOPPEMENT.md) — architecture, domaine solaire, contrat d'API,
  commandes, build de bureau, release.
- [Journal des versions](CHANGELOG.md) — ce qui a changé, version par version.
- [Contribuer une langue](apps/web/src/i18n/README.md) — un dictionnaire par langue, et rien d'autre à
  toucher.
- [AGENTS.md](AGENTS.md) — les règles de la maison, pour un agent ou un humain qui reprend le dépôt :
  commandes, invariants, pièges. `CLAUDE.md` en est le pendant pour Claude Code.

## Releases

Une version est un numéro, un paragraphe de journal, un commit et un tag :

```bash
bash tools/release.sh 0.2.1 --push
```

Le script ferme la section « Unreleased » du journal, incrémente la version du `package.json`
racine, commit, tague et pousse. Le tag déclenche `.github/workflows/release.yml`, qui reconstruit
l'exécutable portable sur un runner propre et publie la release GitHub avec son empreinte SHA-256.

## Sources et limites

**Sources.** La production vient de PVGIS 5.3, Commission européenne, Joint Research Centre (bases
SARAH3 et ERA5). Les prix sont ceux du Tarif Bleu réglementé, grille de la CRE en vigueur au
2026-08-01 ; les délibérations exactes sont citées dans
`apps/api/src/api/solar/tariffs.py`. Les adresses viennent de la Base Adresse Nationale
(`api-adresse.data.gouv.fr`) pour la France et d'OpenStreetMap (Nominatim) ailleurs.

**Limites, dites franchement.**

- C'est une estimation, pas un devis d'installateur : le prix d'une installation est un modèle
  (€/kWc plus une part fixe), pas une offre.
- La grille tarifaire est datée : une nouvelle délibération de la CRE demande une mise à jour du
  dépôt, et l'application affiche la date qu'elle utilise.
- Le calcul suppose une consommation future proche de la passée, une météo moyenne et une
  installation sans panne pendant 25 ans ; l'ombrage local d'un arbre ou d'un pignon n'y entre pas.

## Licence

MIT, avec une clause d'attribution pour les forks : la réutilisation est libre, y compris
commerciale, à condition de citer l'origine du fork. Le texte de la clause, tel quel dans
[LICENSE](LICENSE) :

> **Attribution (the addition to MIT).** Any redistribution of the Software, of a modified version of
> it, or of a work built from it — including a fork published on any platform — must state, in a
> place its users can see (a README, an "about" screen, a credits page or the source distribution),
> that it is derived from PVScale, and name its origin:
>
> ```
> PVScale — https://github.com/Lasout/PVScale
> Made with <3 by Lasout and AI
> ```
>
> Keeping the credit line the project ships in its interface satisfies this. Removing it, or
> presenting the work as original, does not.

Made with <3 by Lasout and AI
