# User guide

_Français : [Guide utilisateur](GUIDE-UTILISATEUR.md) · English : this page_

This guide follows the application in the order you use it: describe the project, run the
calculation, read the results, then judge the quote you have received. No technical knowledge is
needed; only the words of photovoltaics are explained, and the cheat sheet at the end lists them all.

## Who this guide is for

For someone wondering whether they should put panels on their roof, with an electricity bill already
in front of them and a quote in a drawer. The application sells nothing, knows no installer and
keeps no data: it calculates.

Before you start, have to hand:

- **an electricity bill**, or better **an export from your meter** (a CSV file downloaded from your
  Enedis account or the Linky app). The bill is enough for a first calculation; the export gives a
  far more accurate result, because it carries your real hours;
- **an address**: the house's, to know how much sun it gets;
- if you have one, **the installer's quote**: total price, proposed power, battery if any.

And, for the reading: a few minutes for the form, the time of one request for the calculation.

## Installing the application

PVScale is downloaded from the [Releases](https://github.com/Lasout/PVScale/releases) page: one file
per system, nothing to install, no data sent to a server — the application is your computer.

- **Windows**: `PVScale.exe`, double-click. Windows shows "Windows protected your PC": click "More
  info", then "Run anyway". The warning comes from the absence of a code-signing certificate —
  SmartScreen warns for any file it has never seen — and it returns with every new version. That is
  normal and harmless; if your browser marked the file, right-click `PVScale.exe` → Properties →
  "Unblock" clears the mark.
- **Linux**: `PVScale-x86_64.AppImage`. Make it executable once (`chmod +x`), then double-click. If
  your system refuses to mount it, run it with
  `./PVScale-x86_64.AppImage --appimage-extract-and-run`.
- **macOS (Apple Silicon)**: `PVScale-macos-arm64.zip`. Unzip it, then **right-click → Open** on
  `PVScale.app` the first time: without a Developer ID, macOS refuses an ordinary double-click. If
  the message persists, `xattr -dr com.apple.quarantine PVScale.app` clears the quarantine flag.

Each file is published with its SHA-256 fingerprint, so you can check a download if you feel like it.
The first launch takes a few seconds — the application unpacks itself once into your session's cache
folder — then the browser opens on the form.

## 1. Describing the project

The form comes in five numbered sections, in the order the application expects them. Nothing is sent
until you click "Size my installation". The form fills in just as well on a phone as on a computer.

![The form on a phone](img/16-mobile.png)

### 1.1 Location and roof planes

![Location and roof planes](img/02-formulaire-localisation.png)

- **Address, town or postcode**: type three characters and pick from the list. The search queries
  the French address base, then OpenStreetMap outside France.
- **"My location"** asks your browser for your position, then turns it into an address. If you
  refuse, the application invites you to search for your address by hand; nothing is blocked.
- **Tilt**: in degrees from the horizontal. 30° is a standard pitched roof, 0° a flat roof, 60 to 70°
  a very steep plane.
- **Orientation**: five choices, from east to west, in the PVGIS sense where south is 0°. A
  south-west plane is chosen as "South-west", not as a number.
- **"+ Plane"** adds a roof plane, up to four: each plane has its own tilt, orientation and **share
  of the power** (the shares divide up the rest automatically). A two-plane roof is therefore
  described faithfully, and the two productions add up hour by hour.

### 1.2 Consumption

![Consumption](img/03-formulaire-consommation.png)

Three ways to describe what you consume, as you prefer:

- **Typical profile**: you give the yearly consumption and a few traits of your household (electric
  heating, someone at home during the day, hot water at night, number of occupants). The application
  reconstructs a plausible hourly year.
- **Annual figure**: the yearly consumption alone, spread evenly. It is the quickest, and the
  crudest: no evening peak, no night trough.
- **My file**: you drop in a RÉSÉDA, Enedis or Linky export. The application reads the separator, the
  header, the date column, the value column, the unit and the time step, then shows what it has
  understood: "4,500 kWh a year, 30-minute steps, unit read: energy in kWh per step. 365 days
  covered." If it had to guess something, it says so; "Unit of the values" lets you correct it by
  hand.

Two settings are worth a closer look:

- **Yearly consumption**: on a file import, the field is **optional** and follows the file's total.
  Only fill it in to rescale an export that covers part of the year only.
- **Shiftable consumption**: the share of your daily consumption you can move into the sunny hours
  (washing machine, dishwasher, hot water, charging). It is the most profitable lever an installation
  has, and the one most often forgotten.

### 1.3 Contract and subscription

![Tariff](img/04-formulaire-tarif.png)

- **Tariff option**: Base (a single price per kWh), Off-peak hours (eight cheap hours a day) or Tempo
  (300 blue days, 43 white, 22 red). Choose the one on your bill; the application compares all three
  at the end in any case.
- **Subscribed power**: from 3 to 36 kVA depending on the option. The yearly standing charge of each
  level is shown under the button, so that the choice is an informed one.
- **Off-peak window** (Off-peak hours option only): Enedis sets this window for each connection
  point; check it on your bill or on your meter, and take the matching preset from the list.

The Base option is no longer offered to a new connection above 6 kVA, but it is still billed to the
meters that keep it: the application therefore goes on offering it up to 15 kVA, with a warning.

### 1.4 What the quote costs

![Cost](img/05-formulaire-cout.png)

This section does not describe your quote, but **the market price** the study uses to cost each power
it tries:

- **Price per kWp**: installed, VAT included, battery excluded. Observed 2026 prices run from €1,400
  to €3,500 per kWp depending on size and region; the default value (€2,100 per kWp) falls in the
  middle of the range for 3, 6 and 9 kWp.
- **Fixed part**: what does not depend on the power (grid connection, paperwork, scaffolding).
  Without it, the calculation would always prefer the smallest possible installation.
- **Battery**: installed price per usable kWh.
- **Goal**: what the recommendation seeks to maximise — **Coverage** (the largest installation that
  still pays for itself), **Value** (the best gain over 25 years) or **Payback** (the fastest
  payback). The goal changes the answer, not the quality of the calculation: say what you want, the
  application says what to fit.

On the Tempo option a **"Battery steered on the red days"** box appears: the battery recharges from
the grid in the cheapest hours of a day whose expensive hours cost at least twice as much. That is
where a battery gains the most.

### 1.5 Evaluating an existing quote

![Quote](img/06-formulaire-devis.png)

This is the section that answers "is this quote right?". Tick **"I have received a quote"**, then
enter it as it stands:

- **Total price**: VAT included, installation and grid connection included;
- **Power**: the peak power of the quote's panels, in kWp;
- **Quote's battery**: its capacity in kWh, 0 if there is none.

The optimised grid is still computed alongside: so you get two answers in one calculation — what
this quote is worth, and what the study would have recommended in your place. Section 4 of this guide
works the exercise through in full.

## 2. Running the calculation

The **"Size my installation"** button is at the bottom of the right-hand column, under an "Instant
estimate" box that fills in as you type: production per kWp, consumption used, subscription, price of
a 3 kWp installation. This preview depends on production only: it knows neither your consumption nor
your prices, and it refreshes itself whenever you move a setting.

On the click, the application:

1. asks PVGIS for a year of production for each plane;
2. projects your consumption onto that same weather year;
3. applies the tariff grid hour by hour;
4. simulates every power and every battery capacity;
5. scrolls the page down to the results.

During the calculation, the button shows "Sizing…". The waiting time is essentially that of the PVGIS
requests: one per plane, 25 seconds at most before the application gives up. The rest is computed on
the machine, in a fraction of a second (8,760 hours times each scenario).

**"local estimate (PVGIS unavailable)"**: PVGIS is a unique public service, which sometimes closes for
maintenance or throttles requests. The application carries on regardless: it computes the
production with a local clear-sky model, shows this warning under "Production per kWp" and in an
orange box. The result remains usable, but it has to be read as an estimate (the model claims ±15% on
the yearly production) and not as satellite data. Run the calculation again later if you want the
PVGIS reference. The home screenshot in this repository was in fact taken on a day when PVGIS was not
answering.

## 3. Reading the results

The results stack up under the form, from the verdict towards the detail: recommendation, quote (when
you have entered one), energy, seasonality, typical day, sizing, battery, tariff, then the production
source. **Start with the first card**: it holds the answer. The rest explains and qualifies.

### Recommendation

![Recommendation](img/07-resultats-recommandation.png)

The title gives the answer plainly: "2 kWp, no battery", with the corresponding yearly production and
a reminder of the goal pursued. Four figures, then a gauge:

- **Savings**: how much the yearly bill falls, and the bill that results.
- **Payback**: the number of years needed for the savings to repay the outlay, and the outlay in
  question.
- **Net value**: what the installation brings in *in total* over 25 years, in today's euros. A saving
  in twenty years is worth less than the same saving today; the calculation allows for this by
  discounting at 4% a year. A positive net value means "it brings in more than it costs"; a negative
  one, "you pay to produce your electricity more expensively than the grid".
- **Cost per kWh**: the cost price of a kWh produced by the installation, over its lifetime. To be
  compared with the price of the kWh on your bill.

The gauge under the figures places the payback on the 25-year horizon: the green zone is the one
where the installation has repaid itself comfortably, the red zone the one where it does not repay
itself.

### Your quote

This card appears only if you ticked "I have received a quote". It is detailed in section 4.

### Energy — where your production goes

![Energy balance](img/09-resultats-bilan.png)

Two percentages not to be confused:

- **Self-consumption**: the share of what you *produce* and consume on site. The rest is exported to
  the grid.
- **Coverage**: the share of what you *consume* and that comes from solar. The rest is drawn from the
  grid.

The two bars on the right show the way there and the way back: the production splits between
self-consumed and exported, the consumption between solar and grid. The bottom line recalls that the
surplus sold brings in a few euros a year, and that the bill shown is already net of it.

### Seasonality — a year of production, a year of consumption

The large stacked curve shows, month by month, what is kept on site and what goes to the grid, with
your consumption as a dashed line. The evidence of a French roof reads straight off it: a wide
summer, a narrow winter. The month-by-month detail, in bars, gives the same figures for direct
reading.

### Typical day — 24 average hours

One average day per month, chosen in the row of buttons (the most productive month is selected by
default). It shows the hours when production exceeds consumption, those when the battery empties, and
the evening calls on the grid.

### Sizing — the value created against the size

![Sizing curve](img/12-resultats-rentabilite.png)

The curve gives the net value for each power tried, from 1 to 12 kWp. The ringed point is the one the
study recommends; anything below the zero line costs more than it brings. This is the card that
explains the recommendation: on a small consumption, the curve plunges quickly, because the surplus
goes at a very low price.

### Battery — is storage worth it?

![Battery](img/13-resultats-batterie.png)

A table, one row per capacity compared, with the yearly gain against the same installation without a
battery, the price of the battery, the payback, the cycles a year and a verdict. The table is computed
at the power "that covers your yearly consumption", recalled in the subtitle: a battery on an
installation that is too small would have no surplus to store.

The four possible verdicts read as follows:

- **Worth it**: the battery repays itself in 8 years or less.
- **To weigh up**: between 8 and 15 years, that is close to the lifetime of a battery: it is for you
  to see whether you are paying mainly for autonomy.
- **Not worth it**: more than 15 years, too long.
- **Unfavourable**: the battery does not reduce the bill at all, because the solar is already entirely
  consumed within the hour.

### Tariff — the same installation, on all three options

![Comparison of the tariff options](img/14-resultats-tarifs.png)

The same installation, with the same weather and the same consumption, tried on Base, Off-peak hours
and Tempo. Each box gives the yearly savings, the standing charge and the bill that remains. Your
option is boxed; the sentence at the bottom names the one that would leave the lowest bill, and the
yearly gap.

A self-consumed kWh is worth the price it avoids: the cheaper the kWh, the less solar brings in. So do
not compare the savings between options as if they started from the same point — look at the bill
that remains.

### Production source

The last card says where the figures come from: PVGIS, its database and its weather year, the
contribution of each plane (tilt, orientation, share of the power, kWh per kWp), the consumption used
and where it comes from. In the event of a fallback, it turns orange and explains why.

### Going further

The **"Method & sources"** button in the header opens a page that sets out the five steps of the
calculation, the figures assumed (system losses, battery efficiency, panel degradation, discounting,
price of the surplus) and what the calculation does not know. It also cites the CRE deliberations and
the grid used, with its date.

![The Method & sources page](img/15-methode.png)

## 4. Evaluating a quote you have received

The commonest case: an installer offers 6 kWp with a 5 kWh battery for €14,000 including VAT. Should
you sign?

**What you enter.** In section 5 of the form, tick "I have received a quote" and copy the quote in as
it stands — total price €14,000, power 6 kWp, battery 5 kWh. Sections 1 to 4 remain those of the
project: your address, your consumption, your tariff, and the market price you believe reasonable.

![The quote entered](img/06-formulaire-devis.png)

**What the application answers.** A "Your quote" card appears, just under the recommendation.

![The quote evaluated](img/08-resultats-devis.png)

1. **Quote price**: €14,000, and the gap against what the recommended configuration would cost — here
   +€8,600 against a recommendation at €5,400.
2. **Price per kWp**: €2,333/kWp, that is 21% *below* the model's reference price (€2,967/kWp). The
   quote is therefore not expensive for its size: that in itself tells you something.
3. **Net value**: −€4,957, that is the difference in value against the recommendation — the quote is
   worth −€3,997 over 25 years where the recommendation is worth +€960. Despite its correct price per
   kWp, it therefore brings in €4,957 less.
4. **Payback**: 21 years, that is 4.7 years more than the recommendation (16 years).
5. **Coverage** (82%, 3,700 kWh of your consumption) and **self-consumption** (50%, 3,873 kWh out of
   7,800 kWh produced) of the quote, with their bars.

**How to read the "Reading" sentence.** It is the verdict, in one sentence, and it is the one to take
to the installer. It always names the configuration it compares with:

> At this price, the quote does not repay itself over 25 years: −€3,997 of net value over the
> lifetime. €2,333/kWp, that is 21% less than the model's reference price (€2,967/kWp).

In other words: the price per kWp is good, but the size is not, for *this* consumption — too much of
the production goes to the grid at 1.1 c€/kWh instead of being consumed at 16 or 21 c€/kWh. The
"Unfavourable" verdict does not say "rip-off": it says "at this price, for this household, it does not
repay itself". A quote can also come out "Worth it" (at least as good as the recommendation, without
being dearer than the reference) or "To weigh up" (profitable, but less good than the recommendation,
or dearer than the reference at equal power).

**What to ask the installer.** The calculation does not replace a negotiation; it guides it. Four
questions are enough:

- **What is the price per kWp?** It is the only way to compare two quotes of different sizes. Take the
  total price, divide by the power: the result should fall within the market range.
- **What is the fixed part?** Grid connection, paperwork, scaffolding, flat-rate labour: if it is
  high, a small installation is mechanically disadvantaged, and the quote should say so.
- **What is the inverter warranty?** Ask for its length and what it covers: it is the component most
  likely to be replaced during the life of the installation.
- **What happens to the surplus?** Sold to EDF OA (€11/MWh, that is 1.1 c€/kWh) or lost? An injection
  contract also adds €9.84 a year to the standing charge: that should appear in the proposal.

## 5. Charts on hover

Four charts respond to hover, to touch and to the keyboard: the view of the year, the month-by-month
detail, the typical day and the sizing curve.

![The year chart](img/10-graphique-annee.png)

**On hover** (or with a finger, on a phone), a dotted **crosshair** marks the month or the hour under
the cursor, and a **floating legend** appears beside it: it gives the values of that precise point, one
line per series, with the series' colour dot. On the view of the year it shows the month, the total
produced, what is self-consumed, what is exported, the consumption and the coverage rate. On the
typical day it gives the hour and the four flows: production, consumption, battery discharge, grid
draw. The legend shifts itself so as never to leave the frame.

![The day chart](img/11-graphique-journee.png)

**With the keyboard**: tab to the chart, then

- **left arrow** and **right arrow** move the crosshair by one month (or one hour);
- **Home** and **End** go to the first and the last point;
- **Escape** closes the legend.

The floating legend is also a region announced to screen readers: the value hovered is read out, not
only displayed. The other visuals (energy balance, payback gauge) respond to hover with a simple
tooltip.

## 6. Frequently asked questions

**Why does the yearly consumption change after importing the file?**
Because the file is authoritative: as soon as it is read, the field takes its total back, so that the
figure shown is exactly the one the calculation will use. If you had already typed a value by hand, it
is kept: that is what to do when the export covers only a few weeks and you want to rescale it to the
real year.

**PVGIS unavailable: is that serious?**
No, but it is no longer the same data. The application switches to a local clear-sky model, which
computes the course of the sun, an average cloud cover per month and the temperature, and claims ±15%
on the yearly production. A payback can move by a few months, not by an order of magnitude. Look at
the "Production source" card: it always says which of the two was used.

**Base, off-peak hours or Tempo?**
The one you already have, for the main calculation — then look at the "Tariff" card, which tries all
three on the same installation. A self-consumed kWh is worth the price it avoids: the dearer your peak
hours, the more solar brings in. On Tempo, the gap between off-peak and peak hours is such that a
steered battery can become worthwhile; on Base, far less so.

**Do I need a battery?**
The "Battery" card answers figure by figure, and its "Reading" sentence concludes. Remember the logic:
a battery is only worth it if it shifts a lot of energy. On an installation where all the solar is
already consumed within the hour, it is "Unfavourable"; if it repays itself in more than 15 years, it
is "Not worth it". In between, it is a question of comfort as much as of money.

**Why is the recommended power smaller than what my installer proposes?**
Because the calculation costs what each kWh brings in. A kWh consumed on site avoids 16 to 21 c€; a
kWh exported sells for 1.1 c€. Beyond the size at which your consumption absorbs the production, you
add panels that produce almost nothing, while paying their full price. Choose the "Coverage" goal if
you want the largest installation that still pays for itself, "Value" if you want the best total gain,
"Payback" if you want to repay as quickly as possible.

**My tariff is not in the list.**
The application knows only the regulated Tarif Bleu — Base, Off-peak hours, Tempo — in its grid of
2026-08-01. Market offers, local utility tariffs and business contracts are not there. Take the option
closest to your contract for the hourly structure, and bear in mind that the prices shown are those of
the regulated grid, not those of your supplier.

**Can I use the app without the internet?**
In part. The application itself runs on your machine (portable version), but the production comes from
PVGIS and the address search from an online service: without a network, the calculation falls back on
the local model and the address search no longer answers. The best approach is to prepare the project
online, then re-read the results offline.

**Where is my data?**
On your machine. The consumption file is read to be turned into an hourly profile, and nothing is
kept: neither the file nor the result. Only two things leave your home — the production request to
PVGIS and the address search — and neither contains your file. In the portable version, the whole
calculation happens in the local process, on `127.0.0.1`.

## 7. Changing the language

![The language choice in the header](img/17-langue.png)

The application speaks French and English. The **FR | EN** button, at the top right, changes the
language of the whole interface: labels, hints, chart legends, month names, thousands separators. Your
choice is remembered for later visits, and it does not reload the page: the form stays filled in and
the scroll position does not move. On the first visit, the application follows your browser's
language: an English browser opens the page in English, a French browser in French.

The screenshots in this guide were taken on the French interface; the FR | EN switch turns the whole
page into English.

The sentences the calculation writes itself — battery verdict, quote verdict, notes on the production
source, warnings when reading a file — follow the same language, because the application asks for them
in the chosen language. The error messages for an unreadable file, however, stay in French: they are
addressed to the person who fixes the file.

![The same page in English](img/18-anglais.png)

## 8. Exporting to PDF

![The export button in the results](img/19-export-pdf.png)

The **Export to PDF** button, at the top of the results, prepares a printable version of the study:
light background, one card per block with no break in the middle of a page, the charts resized to the
width of the paper, a dated header that recalls the site, the application version and the credit line.
The form, the menus and the hover hints disappear: the study remains.

The browser then opens its own print window; choose "Save as PDF" as the printer. On a full study,
allow four to eight A4 pages. The resulting file contains only figures and drawings: no resource is
loaded remotely, so it opens offline and can be archived without depending on the application.

## Cheat sheet

| Term | What it means here |
| --- | --- |
| **kWp** | Peak kilowatt: the power of the panels under standard test conditions. It is the size of the installation, not what it produces at a given instant. |
| **kWh** | Kilowatt-hour: the energy, that is what one consumes and what one is billed for. The yearly production per kWp installed is shown in "Instant estimate" and in the "Production source" card: that is the figure you multiply by the power. |
| **Self-consumption** | The share of the production consumed on site rather than exported to the grid. |
| **Coverage** | The share of the consumption met by solar. It is the complement of the grid draw. |
| **Export to the grid** | The sending of the surplus to the grid, sold at a very low price: €11/MWh at EDF OA, that is 1.1 c€/kWh. |
| **Net value** | What the installation brings in in total over 25 years, in today's euros: the discounted savings less the outlay, the maintenance and the replacement of the battery. |
| **Payback** | The number of years after which the savings have repaid the outlay. |
| **kVA** | The unit of the power subscribed with the supplier, the one that sets the standing charge. |
| **Off-peak hours** | The eight hours a day when the kWh is cheaper. Enedis sets the window for each meter; on Tempo, they run 10 pm – 6 am for everyone. |

Made with <3 by Lasout and AI
