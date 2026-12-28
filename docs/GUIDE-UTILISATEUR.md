# Guide utilisateur

Ce guide suit l'application dans l'ordre où on l'utilise : décrire le projet, lancer le calcul, lire
les résultats, puis juger le devis qu'on a reçu. Aucune connaissance technique n'est nécessaire ;
seuls les mots du photovoltaïque sont expliqués, et l'aide-mémoire de la fin les reprend tous.

_Français : cette page · [English](USER-GUIDE.md)_

## À qui s'adresse ce guide

À quelqu'un qui se demande s'il doit poser des panneaux sur son toit, et qui a déjà une facture
d'électricité sous les yeux et un devis dans un tiroir. L'application ne vend rien, ne connaît aucun
installateur et ne garde aucune donnée : elle calcule.

Avant de commencer, munissez-vous de :

- **une facture d'électricité**, ou mieux **un export de votre compteur** (fichier CSV téléchargé
  depuis votre espace Enedis ou l'application Linky). La facture suffit pour un premier calcul ;
  l'export donne un résultat bien plus juste, parce qu'il porte vos heures réelles ;
- **une adresse** : celle de la maison, pour savoir combien de soleil elle reçoit ;
- si vous en avez un, **le devis de l'installateur** : prix total, puissance proposée, batterie
  éventuelle.

Et, pour la lecture : quelques minutes pour le formulaire, le temps d'une requête pour le calcul.

## Installer l'application

PVScale se télécharge depuis la page [Releases](https://github.com/Lasout/PVScale/releases) : un
fichier par système, rien à installer, aucune donnée envoyée à un serveur — l'application est votre
ordinateur.

- **Windows** : `PVScale.exe`, double-clic. Windows affiche « Windows a protégé votre ordinateur » :
  cliquez sur « Informations supplémentaires », puis « Exécuter quand même ». L'alerte vient de
  l'absence de certificat de signature de code — SmartScreen prévient pour tout fichier qu'il n'a
  jamais vu — et elle revient à chaque nouvelle version. C'est normal et sans risque ; si votre
  navigateur a marqué le fichier, un clic droit sur `PVScale.exe` → Propriétés → « Débloquer » fait
  disparaître la marque.
- **Linux** : `PVScale-x86_64.AppImage`. Rendez-le exécutable une fois (`chmod +x`), puis double-clic.
  Si votre système refuse de le monter, lancez-le avec
  `./PVScale-x86_64.AppImage --appimage-extract-and-run`.
- **macOS (Apple Silicon)** : `PVScale-macos-arm64.zip`. Décompressez-le, puis faites un **clic droit
  → Ouvrir** sur `PVScale.app` la première fois : sans Developer ID, macOS refuse un double-clic
  ordinaire. Si le message persiste, `xattr -dr com.apple.quarantine PVScale.app` lève la marque de
  quarantaine.

Chaque fichier est publié avec son empreinte SHA-256, pour vérifier un téléchargement si le cœur vous
en dit. Le premier lancement prend quelques secondes — l'application se décompresse une fois dans le
dossier de cache de votre session — puis le navigateur s'ouvre sur le formulaire.

## 1. Décrire le projet

Le formulaire tient en cinq sections numérotées, dans l'ordre où l'application les attend. Rien
n'est envoyé tant que vous n'avez pas cliqué sur « Calculer mon dimensionnement ». Le formulaire se
remplit aussi bien sur un téléphone que sur un ordinateur.

![Le formulaire sur téléphone](img/16-mobile.png)

### 1.1 Localisation et pans

![Localisation et pans](img/02-formulaire-localisation.png)

- **Adresse, ville ou code postal** : tapez trois caractères et choisissez dans la liste. La
  recherche interroge la base d'adresses française, puis OpenStreetMap hors de France.
- **« Ma position »** demande la position de votre navigateur, puis la convertit en adresse. Si vous
  refusez, l'application vous invite à chercher votre adresse à la main ; rien n'est bloqué.
- **Inclinaison** : en degrés depuis l'horizontale. 30° correspond à une toiture en pente courante,
  0° à un toit plat, 60 à 70° à un pan très pentu.
- **Orientation** : cinq choix, de l'est à l'ouest, au sens PVGIS où le sud vaut 0°. Un pan sud-ouest
  se choisit « Sud-ouest », pas un chiffre.
- **« + Un pan »** ajoute un pan, jusqu'à quatre : chaque pan a sa pente, son orientation et sa
  **part de la puissance** (les parts se répartissent le reste automatiquement). Un toit à deux pans
  est donc décrit fidèlement, et les deux productions s'additionnent heure par heure.

### 1.2 Consommation

![Consommation](img/03-formulaire-consommation.png)

Trois façons de décrire ce que vous consommez, au choix :

- **Profil type** : vous donnez la consommation annuelle et quelques traits de votre foyer
  (chauffage électrique, présence en journée, ballon d'eau chaude la nuit, nombre d'occupants).
  L'application reconstitue une année horaire plausible.
- **Au forfait** : la seule consommation annuelle, répartie uniformément. C'est le plus rapide, et le
  plus grossier : aucun pic du soir, aucun creux de la nuit.
- **Mon fichier** : vous déposez un export RÉSÉDA, Enedis ou Linky. L'application lit le séparateur,
  l'en-tête, la colonne de date, la colonne de valeur, l'unité et le pas de temps, puis affiche ce
  qu'elle a compris : « 4 500 kWh par an, pas de 30 min, unité lue : énergie en kWh par pas. 365
  jours couverts. » Si elle a dû deviner quelque chose, elle le dit ; « Unité des valeurs » permet de
  corriger à la main.

Deux réglages valent le détour :

- **Consommation annuelle** : sur un import de fichier, le champ est **facultatif** et suit le total
  du fichier. Ne le remplissez que pour recaler un export qui ne couvre qu'une partie de l'année.
- **Consommation déplaçable** : la part de votre consommation quotidienne que vous pouvez lancer aux
  heures ensoleillées (lave-linge, lave-vaisselle, ballon, recharge). C'est le levier le plus
  rentable d'une installation solaire, et celui qu'on oublie le plus souvent.

### 1.3 Contrat et abonnement

![Tarif](img/04-formulaire-tarif.png)

- **Option tarifaire** : Base (un seul prix du kWh), Heures creuses (huit heures basses par jour) ou
  Tempo (300 jours bleus, 43 blancs, 22 rouges). Choisissez celle qui figure sur votre facture ;
  l'application comparera de toute façon les trois à la fin.
- **Puissance souscrite** : de 3 à 36 kVA selon l'option. L'abonnement annuel de chaque niveau est
  affiché sous le bouton, pour que le choix soit éclairé.
- **Plage heures creuses** (option Heures creuses seulement) : Enedis fixe cette plage pour chaque
  point de raccordement ; vérifiez-la sur votre facture ou votre compteur, et prenez le réglage
  correspondant dans la liste.

L'option Base n'est plus proposée à un nouveau raccordement au-delà de 6 kVA, mais elle reste
facturée aux compteurs qui la conservent : l'application continue donc de la proposer jusqu'à
15 kVA, avec un avertissement.

### 1.4 Ce que coûte le devis

![Coût](img/05-formulaire-cout.png)

Cette section ne décrit pas votre devis, mais **le prix du marché** que l'étude utilise pour chiffrer
chaque puissance qu'elle essaie :

- **Prix par kWc** : installation posée, TTC, hors batterie. Les prix 2026 observés vont de
  1 400 à 3 500 €/kWc selon la taille et la région ; la valeur par défaut (2 100 €/kWc) tombe au
  milieu de la fourchette pour 3, 6 et 9 kWc.
- **Part fixe** : ce qui ne dépend pas de la puissance (raccordement, démarches, échafaudage). Sans
  elle, le calcul préférerait toujours la plus petite installation possible.
- **Batterie** : prix posé par kWh utile.
- **Objectif** : ce que la recommandation cherche à maximiser — **Couverture** (la plus grande
  installation encore rentable), **Valeur** (le meilleur gain sur 25 ans) ou **Retour** (le
  remboursement le plus rapide). L'objectif change la réponse, pas la qualité du calcul : dites ce
  que vous voulez, l'application dit quoi poser.

En option Tempo apparaît une case **« Batterie pilotée sur les jours rouges »** : la batterie se
recharge sur le réseau aux heures les moins chères d'une journée dont les heures chères coûtent au
moins le double. C'est là qu'une batterie gagne le plus.

### 1.5 Évaluer un devis existant

![Devis](img/06-formulaire-devis.png)

C'est la section qui répond à « ce devis est-il correct ? ». Activez **« J'ai reçu un devis »**, puis
saisissez-le tel qu'il est :

- **Prix total** : TTC, pose et raccordement compris ;
- **Puissance** : la puissance crête des panneaux du devis, en kWc ;
- **Batterie du devis** : sa capacité en kWh, 0 s'il n'y en a pas.

La grille optimisée reste calculée à côté : vous obtenez donc deux réponses en un calcul — ce que
vaut ce devis, et ce que l'étude aurait recommandé à votre place. La section 4 de ce guide fait
l'exercice en entier.

## 2. Lancer le calcul

Le bouton **« Calculer mon dimensionnement »** est en bas de la colonne de droite, sous un encadré
« Estimation immédiate » qui se remplit au fil de la saisie : production par kWc, consommation
retenue, abonnement, prix d'une installation de 3 kWc. Cet aperçu n'attend que la production : il ne
connaît ni votre consommation, ni vos prix, et il se rafraîchit tout seul quand vous bougez un
réglage.

Au clic, l'application :

1. demande à PVGIS une année de production pour chaque pan ;
2. projette votre consommation sur cette même année météo ;
3. applique la grille tarifaire heure par heure ;
4. simule chaque puissance et chaque capacité de batterie ;
5. fait défiler la page jusqu'aux résultats.

Pendant le calcul, le bouton affiche « Calcul du dimensionnement… ». Le temps d'attente est
essentiellement celui des requêtes PVGIS : une par pan, 25 secondes au plus avant que l'application
ne renonce. Le reste se calcule sur la machine, en une fraction de seconde (8 760 heures fois chaque
scénario).

**« estimation locale (PVGIS indisponible) »** : PVGIS est un service public unique, qui ferme
parfois pour maintenance ou limite le débit. L'application ne s'arrête pas pour autant : elle calcule
la production avec un modèle ciel clair local, affiche cet avertissement sous « Production par kWc »
et dans un encadré orange. Le résultat reste utilisable, mais il faut le lire comme une estimation
(le modèle annonce ±15 % sur la production annuelle) et non comme une donnée satellite. Relancez le
calcul plus tard si vous voulez la référence PVGIS. La capture d'accueil de ce dépôt a justement été
prise un jour où PVGIS ne répondait pas.

## 3. Lire les résultats

Les résultats s'empilent sous le formulaire, du verdict vers le détail : recommandation, devis
(quand vous en avez saisi un), énergie, saisonnalité, journée type, dimensionnement, batterie,
tarif, puis la source de production. **Commencez par la première carte** : elle contient la réponse.
Le reste explique et nuance.

### Recommandation

![Recommandation](img/07-resultats-recommandation.png)

Le titre donne la réponse en clair : « 2 kWc, sans batterie », avec la production annuelle
correspondante et le rappel de l'objectif poursuivi. Quatre chiffres, puis une jauge :

- **Économies** : ce que la facture baisse par an, et la facture annuelle qui en résulte.
- **Retour** : le nombre d'années nécessaires pour que les économies remboursent la dépense, et la
  dépense en question.
- **Valeur nette** : ce que l'installation rapporte *au total* sur 25 ans, en euros d'aujourd'hui.
  Une économie dans vingt ans vaut moins que la même économie aujourd'hui ; le calcul en tient
  compte en actualisant à 4 % par an. Une valeur nette positive veut dire « ça rapporte plus que ça
  ne coûte » ; négative, « vous payez pour produire votre électricité plus cher que le réseau ».
- **Coût du kWh** : le prix de revient d'un kWh produit par l'installation, sur sa durée de vie. À
  comparer au prix du kWh de votre facture.

La jauge sous les chiffres place le retour sur investissement sur l'horizon de 25 ans : la zone
verte est celle où l'installation s'est remboursée largement, la zone rouge celle où elle ne se
rembourse pas.

### Votre devis

Cette carte n'apparaît que si vous avez coché « J'ai reçu un devis ». Elle est détaillée à la
section 4.

### Énergie — où va votre production

![Bilan énergétique](img/09-resultats-bilan.png)

Deux pourcentages à ne pas confondre :

- **Autoconsommation** : la part de ce que vous *produisez* et consommez sur place. Le reste est
  injecté sur le réseau.
- **Couverture** : la part de ce que vous *consommez* et qui vient du solaire. Le reste est soutiré
  au réseau.

Les deux barres de droite montrent l'aller et le retour : la production se partage entre autoconsommée
et injectée, la consommation entre solaire et réseau. La ligne du bas rappelle que le surplus vendu
rapporte quelques euros par an, et que la facture affichée en est déjà nette.

### Saisonnalité — une année de production, une année de consommation

La grande courbe empilée montre, mois par mois, ce qui est gardé sur place et ce qui part sur le
réseau, avec votre consommation en pointillés. On y lit l'évidence d'un toit français : un été
large, un hiver étroit. Le détail mois par mois, en barres, donne les mêmes chiffres en lecture
directe.

### Journée type — 24 heures moyennes

Une journée moyenne par mois, choisie dans la rangée de boutons (le mois le plus productif est
sélectionné d'office). On y voit les heures où la production dépasse la consommation, celles où la
batterie se vide, et les appels au réseau du soir.

### Dimensionnement — la valeur créée selon la puissance

![Courbe de dimensionnement](img/12-resultats-rentabilite.png)

La courbe donne la valeur nette pour chaque puissance essayée, de 1 à 12 kWc. Le point entouré est
celui que l'étude recommande ; tout ce qui passe sous la ligne du zéro coûte plus que ça ne rapporte.
C'est la carte qui explique la recommandation : sur une petite consommation, la courbe plonge vite,
parce que le surplus part à un prix très bas.

### Batterie — faut-il stocker ?

![Batterie](img/13-resultats-batterie.png)

Un tableau, une ligne par capacité comparée, avec le gain annuel par rapport à la même installation
sans batterie, le prix de la batterie, le retour sur investissement, les cycles par an et un verdict.
Le tableau est calculé à la puissance « qui couvre votre consommation annuelle », rappelée dans le
sous-titre : une batterie sur une installation trop petite n'aurait aucun surplus à stocker.

Les quatre verdicts possibles se lisent ainsi :

- **Pertinente** : la batterie se rembourse en 8 ans ou moins.
- **À arbitrer** : entre 8 et 15 ans, c'est-à-dire proche de la durée de vie d'une batterie : à vous
  de voir si vous payez surtout pour l'autonomie.
- **Non pertinente** : plus de 15 ans, trop long.
- **Défavorable** : la batterie ne réduit pas la facture du tout, parce que le solaire est déjà
  entièrement consommé dans l'heure.

### Tarif — la même installation, sur les trois options

![Comparaison des options tarifaires](img/14-resultats-tarifs.png)

La même installation, avec la même météo et la même consommation, essayée sur Base, Heures creuses
et Tempo. Chaque encadré donne les économies annuelles, l'abonnement et la facture restante. Votre
option est encadrée ; la phrase du bas nomme celle qui laisserait la facture la plus basse, et
l'écart annuel.

Un kWh autoconsommé vaut le prix qu'il évite : moins le kWh est cher, moins le solaire rapporte. Ne
comparez donc pas les économies entre options comme si elles partaient du même point — regardez la
facture qui reste.

### Source de production

La dernière carte dit d'où viennent les chiffres : PVGIS, sa base et son année météo, l'apport de
chaque pan (inclinaison, orientation, part de puissance, kWh par kWc), la consommation retenue et son
origine. En cas de repli, elle devient orange et explique pourquoi.

### Pour aller plus loin

Le bouton **« Méthode & sources »** de l'en-tête ouvre une page qui reprend les cinq étapes du
calcul, les hypothèses chiffrées (pertes système, rendement de la batterie, dégradation des
panneaux, actualisation, prix du surplus) et ce que le calcul ne sait pas. Elle cite aussi les
délibérations de la CRE et la grille utilisée, avec sa date.

![La page Méthode & sources](img/15-methode.png)

## 4. Évaluer un devis reçu

Le cas le plus fréquent : un installateur propose 6 kWc avec 5 kWh de batterie pour 14 000 € TTC.
Faut-il signer ?

**Ce qu'on saisit.** Dans la section 5 du formulaire, on active « J'ai reçu un devis » et on recopie
le devis tel quel — prix total 14 000 €, puissance 6 kWc, batterie 5 kWh. Les sections 1 à 4 restent
celles du projet : votre adresse, votre consommation, votre tarif, et le prix du marché que vous
croyez raisonnable.

![Le devis saisi](img/06-formulaire-devis.png)

**Ce que l'application répond.** Une carte « Votre devis » apparaît, juste sous la recommandation.

![Le devis évalué](img/08-resultats-devis.png)

1. **Prix du devis** : 14 000 €, et l'écart avec ce que coûterait la configuration recommandée —
   ici +8 600 € pour une recommandation à 5 400 €.
2. **Prix par kWc** : 2 333 €/kWc, soit 21 % *moins cher* que le prix de référence du modèle
   (2 967 €/kWc). Le devis n'est donc pas cher pour sa taille : c'est déjà une information.
3. **Valeur nette** : −4 957 €, c'est-à-dire la différence de valeur avec la recommandation — le
   devis vaut −3 997 € sur 25 ans là où la recommandation en vaut +960 €. Malgré son prix au kWc
   correct, il rapporte donc 4 957 € de moins.
4. **Retour** : 21 ans, soit 4,7 ans de plus que la recommandation (16 ans).
5. **Couverture** (82 %, 3 700 kWh de votre consommation) et **autoconsommation** (50 %, 3 873 kWh
   sur 7 800 kWh produits) du devis, avec leurs barres.

**Comment lire la phrase « Lecture ».** C'est le verdict, en une phrase, et c'est elle qu'il faut
emporter chez l'installateur. Elle nomme toujours la configuration à laquelle elle compare :

> À ce prix, le devis ne se rembourse pas sur 25 ans : −3 997 € de valeur nette sur la durée de vie.
> 2 333 €/kWc, soit 21 % de moins que le prix de référence du modèle (2 967 €/kWc).

Autrement dit : le prix au kWc est bon, mais la taille ne l'est pas pour *cette* consommation — trop
de production part sur le réseau à 1,1 c€/kWh au lieu d'être consommée à 16 ou 21 c€/kWh. Le verdict
« Défavorable » ne dit pas « arnaque » : il dit « à ce prix, pour ce foyer, ça ne se rembourse pas ».
Un devis peut aussi sortir « Pertinente » (au moins aussi bien que la recommandation, sans être plus
cher que la référence) ou « À arbitrer » (rentable, mais moins bon que la recommandation, ou plus cher
que la référence à puissance égale).

**Ce qu'il faut demander à l'installateur.** Le calcul ne remplace pas une négociation ; il la guide.
Quatre questions suffisent :

- **Quel est le prix au kWc ?** C'est la seule façon de comparer deux devis de tailles différentes.
  Sortez le prix total, divisez par la puissance : le résultat doit tomber dans la fourchette du
  marché.
- **Quelle est la part fixe ?** Raccordement, démarches, échafaudage, main-d'œuvre forfaitaire : si
  elle est élevée, une petite installation est mécaniquement désavantagée, et le devis doit le dire.
- **Quelle est la garantie de l'onduleur ?** Demandez sa durée et ce qu'elle couvre : c'est le
  composant le plus susceptible d'être remplacé pendant la vie de l'installation.
- **Que devient le surplus ?** Vendu à EDF OA (11 €/MWh, soit 1,1 c€/kWh) ou perdu ? Un contrat
  d'injection ajoute par ailleurs 9,84 €/an à l'abonnement : cela doit figurer dans la proposition.

## 5. Les graphiques au survol

Quatre graphiques répondent au survol, au doigt et au clavier : la vue de l'année, le détail mois par
mois, la journée type et la courbe de dimensionnement.

![Graphique de l'année](img/10-graphique-annee.png)

**Au survol** (ou au doigt, sur un téléphone), un **réticule** pointillé marque le mois ou l'heure
sous le curseur, et une **légende flottante** apparaît à côté : elle donne les valeurs de ce point
précis, une ligne par série, avec la pastille de couleur de la série. Sur la vue de l'année, elle
affiche le mois, le total produit, ce qui est autoconsommé, ce qui est injecté, la consommation et le
taux de couverture. Sur la journée type, elle donne l'heure et les quatre flux : production,
consommation, décharge de la batterie, soutirage réseau. La légende se décale d'elle-même pour ne
jamais sortir du cadre.

![Graphique de la journée](img/11-graphique-journee.png)

**Au clavier** : tabulez jusqu'au graphique, puis

- **flèche gauche** et **flèche droite** déplacent le réticule d'un mois (ou d'une heure) ;
- **Début** et **Fin** vont au premier et au dernier point ;
- **Échap** referme la légende.

La légende flottante est aussi une zone annoncée aux lecteurs d'écran : la valeur survolée est lue,
pas seulement affichée. Les autres visuels (bilan énergétique, jauge de retour) répondent au survol
par une infobulle simple.

## 6. Questions fréquentes

**Pourquoi la consommation annuelle change-t-elle après l'import du fichier ?**
Parce que le fichier fait autorité : dès qu'il est lu, le champ reprend son total, pour que le
chiffre affiché soit exactement celui que le calcul utilisera. Si vous aviez déjà tapé une valeur à
la main, elle est conservée : c'est ce qu'il faut faire quand l'export ne couvre que quelques
semaines et qu'on veut le recaler sur la vraie année.

**PVGIS indisponible, est-ce grave ?**
Non, mais ce n'est plus la même donnée. L'application bascule sur un modèle ciel clair local, qui
calcule la course du soleil, une nébulosité moyenne par mois et la température, et annonce ±15 % sur
la production annuelle. Un retour sur investissement peut bouger de quelques mois, pas d'un ordre de
grandeur. Regardez la carte « Source de production » : elle dit toujours laquelle des deux a servi.

**Base, Heures creuses ou Tempo ?**
Celle que vous avez déjà, pour le calcul principal — puis regardez la carte « Tarif », qui essaie les
trois sur la même installation. Un kWh autoconsommé vaut le prix qu'il évite : plus vos heures
pleines sont chères, plus le solaire rapporte. En Tempo, l'écart entre heures creuses et heures
pleines est tel qu'une batterie pilotée peut devenir intéressante ; en Base, beaucoup moins.

**Faut-il une batterie ?**
La carte « Batterie » répond chiffre par chiffre, et sa phrase « Lecture » conclut. Retenez la
logique : une batterie ne vaut que si elle déplace beaucoup d'énergie. Sur une installation dont tout
le solaire est déjà consommé dans l'heure, elle est « Défavorable » ; si elle se rembourse en plus de
15 ans, elle est « Non pertinente ». Entre les deux, c'est une question de confort autant que
d'argent.

**Pourquoi la puissance recommandée est-elle plus petite que ce que propose mon installateur ?**
Parce que le calcul chiffre ce que chaque kWh rapporte. Un kWh consommé sur place évite 16 à 21 c€ ;
un kWh injecté se vend 1,1 c€. Au-delà de la taille où votre consommation absorbe la production, on
ajoute des panneaux qui produisent presque pour rien, tout en payant leur prix plein. Choisissez
l'objectif « Couverture » si vous voulez la plus grande installation encore rentable, « Valeur » si
vous voulez le meilleur gain total, « Retour » si vous voulez rembourser au plus vite.

**Mon tarif n'est pas dans la liste.**
L'application ne connaît que le Tarif Bleu réglementé — Base, Heures creuses, Tempo — dans sa grille
du 2026-08-01. Les offres de marché, les tarifs de régie locale et les contrats professionnels n'y
sont pas. Prenez l'option la plus proche de votre contrat pour la structure horaire, et gardez en
tête que les prix affichés sont ceux de la grille réglementée, pas ceux de votre fournisseur.

**Puis-je utiliser l'app sans Internet ?**
En partie. L'application elle-même tourne sur votre machine (version portable), mais la production
vient de PVGIS et la recherche d'adresse d'un service en ligne : sans réseau, le calcul se rabat sur
le modèle local et la recherche d'adresse ne répond plus. Le mieux reste de préparer le projet
connecté, puis de relire les résultats hors ligne.

**Où sont mes données ?**
Sur votre machine. Le fichier de consommation est lu pour être transformé en profil horaire, et rien
n'est conservé : ni le fichier, ni le résultat. Seules deux choses sortent de chez vous — la requête
de production vers PVGIS et la recherche d'adresse — et aucune ne contient votre fichier. En version
portable, tout le calcul se fait dans le processus local, sur `127.0.0.1`.

## 7. Changer de langue

![Le choix de la langue dans l'en-tête](img/17-langue.png)

L'application parle français et anglais. Le bouton **FR | EN**, en haut à droite, change la langue de
toute l'interface : libellés, aides, légendes des graphiques, noms des mois, séparateurs de milliers.
Votre choix est mémorisé pour les visites suivantes, et il ne recharge pas la page : le formulaire
reste rempli et le défilement ne bouge pas. À la première visite, l'application suit la langue de
votre navigateur : un navigateur en anglais ouvre la page en anglais, un navigateur en français en
français.

Les phrases que le calcul rédige lui-même — verdict de la batterie, verdict du devis, notes sur la
source de production, avertissements de lecture d'un fichier — suivent la même langue, parce que
l'application les demande dans la langue choisie. Les messages d'erreur d'un fichier illisible, eux,
restent en français : ils s'adressent à la personne qui corrige le fichier.

![La même page en anglais](img/18-anglais.png)

## 8. Exporter en PDF

![Le bouton d'export dans les résultats](img/19-export-pdf.png)

Le bouton **Exporter en PDF**, en haut des résultats, prépare une version imprimable de l'étude : fond
clair, une carte par bloc sans coupure au milieu d'une page, les graphiques redimensionnés à la
largeur du papier, un en-tête daté qui rappelle le site, la version de l'application et la ligne de
crédit. Le formulaire, les menus et les aides de survol disparaissent : il reste l'étude.

Le navigateur ouvre alors sa propre fenêtre d'impression ; choisissez « Enregistrer au format PDF »
comme imprimante. Sur une étude complète, comptez quatre à huit pages A4. Le fichier obtenu ne
contient que des chiffres et des dessins : aucune ressource n'est chargée à distance, il s'ouvre donc
hors ligne et s'archive sans dépendre de l'application.

## Aide-mémoire

| Mot | Ce qu'il veut dire ici |
| --- | --- |
| **kWc** | Kilowatt-crête : la puissance des panneaux dans des conditions de test standard. C'est la taille de l'installation, pas ce qu'elle produit à un instant donné. |
| **kWh** | Kilowatt-heure : l'énergie, c'est-à-dire ce qu'on consomme et ce qu'on facture. La production annuelle par kWc installé est affichée dans « Estimation immédiate » et dans la carte « Source de production » : c'est elle qu'on multiplie par la puissance. |
| **Autoconsommation** | La part de la production consommée sur place plutôt qu'injectée sur le réseau. |
| **Couverture** | La part de la consommation assurée par le solaire. C'est le complément du soutirage réseau. |
| **Injection** | L'envoi du surplus sur le réseau, vendu à un prix très bas : 11 €/MWh chez EDF OA, soit 1,1 c€/kWh. |
| **Valeur nette** | Ce que l'installation rapporte au total sur 25 ans, en euros d'aujourd'hui : les économies actualisées moins la dépense, l'entretien et le remplacement de la batterie. |
| **Retour sur investissement** | Le nombre d'années au bout desquelles les économies ont remboursé la dépense. |
| **kVA** | L'unité de la puissance souscrite auprès du fournisseur, celle qui détermine l'abonnement. |
| **Heures creuses** | Les huit heures par jour où le kWh est moins cher. Enedis fixe la plage de chaque compteur ; en Tempo, elles sont à 22 h – 6 h pour tout le monde. |

Made with <3 by Lasout and AI
