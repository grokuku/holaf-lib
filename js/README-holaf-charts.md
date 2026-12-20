# HolafCharts — doc d'usage (brique holaf-lib v0.6.0)

Graphiques **SVG natifs** (`createElementNS`), **zéro dépendance runtime**, aucun
`<canvas>`, un seul fichier (`holaf-charts.js`). **Six** constructeurs, tous
réutilisables par n'importe quel projet : la brique **ne connaît rien du métier**
(pas d'endpoint, pas de fuseau, pas de libellé implicite — l'hôte fournit tout).

```js
HolafCharts.barsStacked(el, { labels, series })   // barres empilées
HolafCharts.barsGrouped(el, { labels, series, yCap })   // barres groupées (0.6.0)
HolafCharts.stackedArea(el, { labels, series })   // aires empilées (1..2 séries)
HolafCharts.lines(el,       { labels, series, axes })   // courbes
HolafCharts.hbars(el,       { labels, values })   // barres horizontales
HolafCharts.pie(el,         { labels, values })   // camembert / anneau (`donut`)
```

Les six acceptent `colors` (couleur par barre / part), `legend` (légende
HTML, **0.5.0** : `position` `"left"` / `"right"` = colonne à côté du
graphique), `tooltip` (infobulle au survol, **0.3.0**) et `fontSizePx` (texte en
pixels réels). `lines` accepte en plus **`area`**, **`points`** et **`smooth`**
(aire sous la courbe, marqueurs de points, lissage — **0.5.0**, cf. §9 bis).
`barsGrouped` accepte **`yCap`** (plafond d'échelle, cf. §9 ter).

---

## 1. Inclure la brique

**Option A — global (script classique) :**

```html
<script src="vendor/holaf/holaf-charts.js"></script>
<script>
    HolafCharts.barsStacked(document.getElementById("chart"), { … });
</script>
```

**Option B — module ES :**

```js
import { HolafCharts } from "./vendor/holaf/holaf-charts.js";
```

Installation pinnée depuis la lib : `scripts/holaf install charts <projet>/vendor/holaf`.

---

## 2. Utilisation minimale

```html
<div id="chart"></div>
```

```js
const chart = HolafCharts.barsStacked(document.getElementById("chart"), {
    labels: ["lun", "mar", "mer"],
    series: [
        { name: "succès", tone: "ok",     values: [120, 90, 140] },
        { name: "erreurs", tone: "danger", values: [4, 12, 0] },
    ],
    unit: "appels",
});
```

Le graphique occupe la largeur du conteneur et se met à l'échelle tout seul
(`viewBox` + `preserveAspectRatio="xMidYMid meet"` + `width:100%` / `height:auto`).

---

## 3. Le handle (identique aux 6 constructeurs)

| Membre | Rôle |
| --- | --- |
| `el` | le conteneur fourni (la brique n'y met QUE son `<svg>`) |
| `svg` | l'élément `<svg>` — **jamais recréé** par `update()` |
| `update(next)` | re-rend avec les options **fusionnées** (`next` prime), **même `<svg>`** → aucun clignotement |
| `destroy()` | retire le `<svg>` (conteneur vidé), libère le `<style>` partagé ; idempotent |
| `invalid` / `invalidCount` | `true` si au moins une valeur a été **ramenée à 0** (négative) ou était **non finie** |
| `type` / `version` | `"bars" \| "area" \| "lines" \| "hbars" \| "pie"`, `"0.2.0"` |
| `spec` / `scale` / `geometry` / `xLabels` | état du dernier rendu (inspection, légende maison, tests) |
| `renderCount` | nombre de rendus effectués (diagnostic : prouve qu'un `ResizeObserver` ne boucle pas) |
| `observer` | le `ResizeObserver` interne, `null` hors mode pixels (cf. §4, `fontSizePx`) |
| `legend` | l'élément HTML de la légende, `null` si `legend` n'est pas demandé (cf. §8) |

```js
chart.update({ series: [{ name: "succès", tone: "ok", values: [1, 2, 3] }] });
chart.destroy();
```

`update(next)` fait une **fusion de surface** : les clés absentes de `next` sont
conservées (`labels`, `unit`, `format`, `height`…), les tableaux sont remplacés.

---

## 4. Options

Communes aux constructeurs (les options propres à `pie` sont signalées) :

| Option | Type | Défaut | Rôle |
| --- | --- | --- | --- |
| `labels` | `string[]` | `[]` | libellés de l'axe X, **dans l'ordre des données**. Absents → dérivés des données (`"1"`, `"2"`, …) |
| `series` | `[{ name, tone, values, dashed? }]` | `[]` | `tone` ∈ `"ok" \| "warn" \| "danger" \| "accent"` (défaut `accent`) ; `dashed` = courbe en pointillés (`lines` seulement) |
| `values` | `number[]` | `[]` | (`hbars` uniquement) une valeur par libellé |
| `unit` | `string` | `""` | libellé d'axe affiché en sur-titre + repris dans l'`aria-label` |
| `format` | `(n) => string` | fr-FR compact | format des graduations / valeurs |
| `ticks` | `number` | `4` | nombre d'**intervalles** de l'axe Y ⇒ `ticks + 1` graduations (0 compris) |
| `labelEvery` | `number` | auto | un libellé X tous les *n* points ; auto = viser **≤ 8** libellés |
| `aria` | `string` | dérivé | description d'accessibilité ; à défaut, calculée depuis les données |
| `height` | `number` | `220` | hauteur du repère en **unités viewBox** (bornée 60…4000) |
| `fontSizePx` | `number` | absent (opt-in ; valeur recommandée **11**) | taille du **texte** en **PIXELS RÉELS** (libellés d'axes, catégories, valeurs de bout de barre, sur-titres) — bornée 8…48, cf. ci-dessous |
| `className` | `string` | — | classe(s) ajoutée(s) au `<svg>` |
| `max` | `number` | auto | (`hbars` uniquement) maximum de l'échelle : largeur ∝ `valeur / max` |
| `axes` | `{ left, right }` | — | (`lines` uniquement) `left` = sur-titre gauche ; **`right` active un SECOND axe** : `series[1]` reçoit sa propre échelle |
| `colors` | `(ToneName \| string)[]` | absent | **couleur par barre / part** (`hbars`, `pie`) : un **nom de ton** (`ok`/`warn`/`danger`/`accent`) **ou** une **couleur CSS brute** — cf. §8 |
| `legend` | `false \| true \| { position }` | `false` | **légende HTML** dans le conteneur (`position`: `"top"` \| `"bottom"` \| `"left"` \| `"right"`, défaut `bottom` ; `left`/`right` = **colonne** à côté du graphique, cf. §9) — cf. §9 |
| `area` | `boolean \| number` | `false` | (`lines` uniquement) **aire sous la courbe** : `true` ⇒ opacité `0,15` ; un nombre ⇒ cette opacité, **bornée 0…1** (`0` ⇒ aucune aire) — cf. §9 bis |
| `points` | `boolean \| number` | `false` | (`lines` uniquement) **marqueur par point** : `true` ⇒ rayon `3` unités ; un nombre ⇒ ce rayon, **borné 0…10** ; **espacement automatique au-delà de 60 points** — cf. §9 bis |
| `smooth` | `boolean \| number` | `false` | (`lines` uniquement) **lissage** : `true` ⇒ tension `0,4` ; un nombre ⇒ tension, **bornée 0…1** (`0` = segments droits) ; absent ⇒ **segments droits** — cf. §9 bis |
| `tooltip` | `false \| true \| { format, mode }` | `false` | **infobulle au survol / au clavier** (0.3.0) — cf. §10 bis. `false`/absente ⇒ **aucun nœud, aucun écouteur** |
| `donut` | `boolean \| number` | `false` | (`pie` uniquement) `true` = anneau (épaisseur 42 % du rayon) ; un nombre = **épaisseur relative** bornée 5…95 % — cf. §10 |
| `showPercent` | `boolean` | `true` | (`pie` uniquement) écrit les pourcentages (masqués sous **5 %** de la surface) |
| `injectStyles` | `boolean` | `true` | `false` = n'injecte aucun `<style>` (l'hôte sert `getCss()`) |
| `nonce` | `string` | — | nonce CSP du `<style>` injecté (prime sur `setStyleNonce`) |

**Format par défaut** : `Intl.NumberFormat("fr-FR", { notation: "compact" })`
(1 234 → `1,2 k`) ; repli numérique simple si `Intl` compact est absent.

### Taille du texte : `fontSizePx` (0.1.1)

Le repère fait **1000 unités** de large et le navigateur le met à l'échelle :
un texte de **10 unités** rendu dans une carte de **640 px** ne mesure que
**6,4 px réels** — illisible. La brique ne peut pas connaître cette échelle
sans mesurer, d'où l'option :

```js
HolafCharts.barsStacked(el, { labels, series, fontSizePx: 11 });
```

- **Unité : pixels RÉELS.** Conversion interne
  `unités = fontSizePx × 1000 / largeurRendue` — par exemple 11 px dans 640 px
  ⇒ `17,19 unités` (rendu : 11 px).
- **Défaut : absent** (opt-in). Sans `fontSizePx`, les tailles historiques en
  unités (`10 / 9 / 10`) sont conservées **à l'identique** et **aucune mesure
  de layout n'est faite**. Valeur recommandée : `11` (exposée par
  `HolafCharts.defaultFontSizePx`).
- **`ResizeObserver` interne, optionnel** : créé **uniquement** si `fontSizePx`
  est fourni **et** si l'environnement expose `ResizeObserver`. Il observe le
  **conteneur**, jamais le `<svg>` (sinon le re-rendu relancerait
  l'observation → boucle) ; il recalcule les polices quand la largeur change de
  plus de **0,5 px** et re-rend dans le **même `<svg>`** (comme `update()`).
  Même largeur ⇒ **aucun** re-rendu.
- **Largeur utilisée = celle du `<svg>`, jamais celle du conteneur** (0.5.0) :
  la brique mesure le `<svg>` en premier et ne retombe sur le conteneur que si
  le `<svg>` n'a pas de largeur mesurable. C'est indispensable dès que
  `legend.position` vaut `"left"` / `"right"` : le conteneur est alors **plus
  large** que le graphique (la colonne de légende occupe la différence), et
  convertir sur la largeur du conteneur donnerait un texte **trop petit**. Un
  **rattrapage** borné (au plus **2** re-rendus) refait le rendu quand la
  colonne fait rétrécir le `<svg>` **après** la mesure — cas nominal du premier
  rendu, où la colonne naît avec le graphique.
- **Repli sans mesure** (`ResizeObserver` absent — jsdom, vieux runtime — ou
  largeur non mesurable : `display:none`, conteneur à 0 px) : largeur implicite
  de **1000 unités**, donc `unités = fontSizePx`. La brique reste utilisable.
- **Ce qui NE devient PAS des pixels** : la géométrie (bandes, barres, tracés,
  coordonnées) reste en unités `viewBox`, et le `<svg>` conserve
  `viewBox="0 0 1000 …"`. Seules les **tailles de police** sont converties.
  Les **gouttières** (`pad`) suivent la police **en unités** (plafonnées ×2,6 ;
  ×1,5 à gauche pour `hbars`) afin qu'un texte plus grand ne sorte pas du
  repère.
- **`labelEvery` auto s'adapte** : le pas minimal tient compte de la largeur
  occupée par le libellé en unités (longueur du libellé le plus long, plafonnée
  à 6 caractères) ⇒ les libellés ne se chevauchent pas non plus en grand. Un
  `labelEvery` explicite reste **prioritaire**.

### Échelles

Le maximum de l'axe est **« rond »** : pas de la forme
1 / 2 / 2,5 / 5 / 10 × 10ⁿ, `max = pas × ticks`, donc **toujours ≥ aux données**
et multiple du pas. Sans donnée : l'axe reste fini (`0…ticks`), jamais `NaN`.

---

## 5. Cas de données

| Entrée | Comportement |
| --- | --- |
| `null` / `undefined` / `""` | **TROU** : aucune barre / aucun segment — jamais une barre à 0 trompeuse |
| `0` | valeur réelle : barre de hauteur 0 dans le DOM (distincte d'un trou) |
| `< 0` | ramenée à **0**, signalée par `handle.invalid` / `invalidCount` |
| `NaN`, `Infinity`, texte non numérique | traité comme un **trou**, signalé `invalid` |
| moins de valeurs que de libellés | les points manquants sont des trous, `n` suit les libellés |
| plus de valeurs que de libellés | les valeurs en trop sont ignorées (`n` suit les libellés) |

---

## 6. Densité : le cas 168 points (7 jours × 24 h)

La brique est dimensionnée pour des séries **denses** :

- **largeur de barre** = `bande × 0,72` ; dès que ce résultat descend sous
  **1 unité viewBox**, la **gouttière tombe à zéro** (`largeur = bande`), puis un
  plancher garantit une largeur **strictement positive** — jamais de largeur
  négative, nulle ou `NaN`. À 168 points sur 1000 unités : bande ≈ 5,54,
  barre ≈ 3,99 unités, gouttière ≈ 1,55.
- **`labelEvery` auto** = `ceil(n / 8)` ⇒ **8 libellés maximum** (168 → 1 sur 21).
  Une valeur explicite de `labelEvery` est respectée telle quelle. En mode
  `fontSizePx`, le pas s'élargit si le texte occupe plus de place (il ne
  rétrécit jamais sous `ceil(n / 8)`).
- **libellés tronqués** à la largeur de leur emplacement (calculée en unités,
  sans mesurer le texte), le libellé **complet** restant dans un `<title>`
  (infobulle native) ⇒ aucun chevauchement possible.

---

## 7. Couleurs et surcharge

Toute couleur passe par une chaîne de variables **avec repli hex obligatoire** :

```
var(--hc-<tone>, var(--holaf-<tone>, <hex de repli>))
```

Replis : `ok #34d399`, `warn #fbbf24`, `danger #f87171`, `accent #f29a2d`.
Le repli n'est pas décoratif : **les thèmes holaf ne définissent pas
`--holaf-ok`** (les clés standard sont `surface…`, `border`, `text…`, `accent…`,
`danger…`, plus `warn`/`info` sur certains presets) — sans lui, les barres
seraient invisibles.

Surcharge côté hôte, du plus local au plus global :

```css
.holaf-chart { --hc-ok: #22c55e; --hc-danger: #ef4444; }  /* toute la brique */
#mon-graphique { --hc-accent: #6366f1; }                   /* une instance      */
```

Autres couleurs : `--hc-text`, `--hc-text-muted`, `--hc-border`
(replis `--holaf-text`, `--holaf-text-muted`, `--holaf-border`).

Camembert / anneau : `--hc-pie-text` (encre des pourcentages, repli `#ffffff`) et
`--hc-pie-halo` (halo du pourcentage, repli `rgba(12, 14, 17, 0.72)`).

**Libellés (0.1.1)** : libellés d'axes, libellés de catégories, valeurs de bout
barre et sur-titres utilisent la chaîne

```
var(--hc-text, var(--holaf-text, #8a9199))
```

soit le **texte** du thème (rampe holaf : ≥ 4,5:1 sur les 4 paliers de surface,
en thème **clair comme sombre** — mesuré 13,5:1 en `neutre-dark` et 15,3:1 en
`neutre-light`), surchargeable par `--hc-text`, avec un repli hex
**obligatoire** `#8a9199` : assez sombre pour rester lisible sur une carte
**blanche** (3,19:1) et assez clair sur une carte **sombre** (5,68:1 sur
`#161616`). L'ancien gris de libellé (`--holaf-text-muted`, repli `#9aa0a6`) se
distinguait à peine sur les cartes sombres.

---

## 8. `colors` — une couleur par barre / par part (0.2.0)

`hbars` et `pie` acceptent un **tableau de couleurs**, une entrée par barre ou
par part :

```js
HolafCharts.hbars(el, {
    labels: ["deepseek", "qwen", "llama"],
    values: [1840, 960, 420],
    colors: ["danger", "#7c5cff", "ok"],   // ton + couleur CSS brute + ton
});

HolafCharts.pie(el, {
    labels: ["succès", "erreurs", "annulés"],
    values: [720, 180, 70],
    colors: ["ok", "danger", "warn"],
});
```

Deux familles de valeurs, deux comportements — c'est la règle :

| Valeur d'une entrée | Ce qui est écrit dans `fill` / `background` |
| --- | --- |
| **Nom de ton** : `ok`, `warn`, `danger`, `accent` | la chaîne de variables **avec repli hex** : `var(--hc-ok, var(--holaf-ok, #34d399))` (cf. §7) — donc thème-aware et surchargeable |
| **Toute autre chaîne** : `#7c5cff`, `rgb(56, 189, 248)`, `oklch(…)`, `currentColor`… | la chaîne **telle quelle** (l'hôte assume sa valeur) |

**Longueur du tableau** (cas de bord testés) :

- **absent / `null` / `[]`** ⇒ **ton `accent` partout** : c'est le rendu 0.1.1,
  **strictement identique** (aucun hôte existant ne change de couleur) ;
- **une seule entrée** ⇒ appliquée à **toutes** les barres / parts ;
- **plus court que les données** ⇒ les dernières barres / parts **retombent sur
  `accent`** ;
- **plus long que les données** ⇒ les entrées en trop sont **ignorées**.

Une valeur `null` de `hbars` (trou) garde le **gris de grille** : `colors` ne
s'applique qu'aux barres réellement dessinées.

---

## 9. `legend` — légende de séries, en HTML (0.2.0)

```js
HolafCharts.barsStacked(el, { labels, series, legend: true });              // en bas (défaut)
HolafCharts.lines(el,      { labels, series, legend: { position: "top" } }); // en haut
HolafCharts.pie(el,        { labels, values, legend: true });
```

Valeurs acceptées : `false` (**défaut** : rien n'est produit, DOM inchangé),
`true` (en bas) ou `{ position: "top" | "bottom" | "left" | "right" }` (toute
autre position vaut `"bottom"`).

**Où elle vit, et pourquoi pas dans le `<svg>`.** La légende est du **HTML dans
le conteneur fourni par l'hôte** :

```html
<div class="holaf-chart__legend holaf-chart__legend--bottom" data-position="bottom">
    <span class="holaf-chart__legend-item">
        <span class="holaf-chart__legend-swatch" style="background: var(--hc-ok, …)"></span>
        <span class="holaf-chart__legend-label">succès</span>
    </span>
</div>
```

Elle est **délibérément hors du `<svg>`** : dans le repère, elle hériterait du
`viewBox` (1000 unités de large) et serait **mise à l'échelle** avec le dessin —
un texte de 12 unités rendu dans une carte de 640 px ne mesurerait que 7,7 px
réels, exactement le défaut que `fontSizePx` a corrigé (§4). En HTML, sa taille
est en **pixels réels** : `font-size: 12px` par défaut, et **`fontSizePx` s'y
applique directement** quand l'option est fournie (`style.fontSize` en ligne).

- **Contenu** : une entrée par **série** (nom + couleur du ton) pour
  `barsStacked` / `stackedArea` / `lines` ; une entrée par **rangée** (libellé +
  couleur de la barre) pour `hbars` ; une entrée par **part** pour `pie`. La
  pastille porte **la couleur réellement peinte** (même chaîne que le `fill`).
- **Position** : `top` insère la légende **avant** le `<svg>` dans le conteneur,
  `bottom` **après**. `left` **avant** et `right` **après**, mais en **colonne**
  (cf. ci-dessous).
- **`left` / `right` : colonne à côté du graphique (0.5.0).** Le conteneur reçoit
  la classe **`.holaf-chart-host--legend-side`** et devient un **flex
  horizontal** (`display: flex; flex-direction: row`) — **uniquement** pour ces
  deux positions : pour `top` / `bottom`, **rien ne change** (conteneur en bloc,
  `<svg>` sur 100 % de la largeur, aucune classe posée). La légende reçoit en
  plus `.holaf-chart__legend--side` (colonne, `flex-direction: column`).
  Répartition et bornes :

  | Élément | Règle | Pourquoi |
  | --- | --- | --- |
  | `<svg>` (`.holaf-chart`) | `width: 100%` conservé + `flex: 1 1 auto` + **`min-width: 55 %`** | il **se rétrécit** de la largeur de la colonne sans jamais être écrasé |
  | colonne (`.holaf-chart__legend`) | `flex: 0 0 auto` + **`max-width: 40 %`** + `min-width: 0` + `margin-left: 10px` | largeur **bornée** ; les libellés trop longs sont **tronqués en ellipse** |
  | colonne | `overflow-y: auto` + `overflow-x: hidden` + `align-self: stretch` + **`scrollbar-gutter: stable`** | retour à la ligne / **défilement vertical de la colonne** quand elle a trop d'items ; la gouttière réservée **stabilise la largeur** de la colonne (sinon l'apparition de la barre élargit la colonne de ~15 px, rétrécit le `<svg>` **après** la mesure de police ⇒ police fausse de ~3 %) |
  | conteneur | **aucun `overflow`** | la légende ne provoque **jamais** de défilement du conteneur |

  La somme **55 % + 40 % + 10 px < 100 %** ⇒ aucun défilement horizontal dans
  le cas normal. **La police reste juste** : la conversion de `fontSizePx`
  utilise la largeur du **`<svg>`** (mesurée en premier), pas celle du
  conteneur élargi (cf. §4), et un **rattrapage** borné (≤ 2 rendus) intervient
  lorsque la colonne apparaît et fait rétrécir le `<svg>` après la mesure.
  **Défilement effectif** : la colonne défile quand sa hauteur est **bornée** —
  c'est le cas d'un conteneur à hauteur définie par l'hôte (`.holaf-chart-host`
  avec `height`) ; sur un conteneur à hauteur automatique, la colonne s'allonge
  avec le graphique (aucune barre de défilement, aucun débordement).
- **Aucune entrée** (données vides) ⇒ **aucun bloc de légende vide** n'est laissé
  dans le conteneur.
- **Mise à jour** : `update()` réconcilie le **contenu** de la légende ; l'élément
  `.holaf-chart__legend` et le `<svg>` sont **conservés** (aucun clignotement).
  `update({ legend: false })` la retire.
- **Destruction** : `destroy()` retire la légende **avec** le `<svg>` (le
  conteneur est vidé).
- **NON CLIQUABLE** (hors périmètre) : aucun écouteur, aucun `role` interactif,
  aucun `tabindex`, `cursor: default`. Une légende filtrante reste à composer
  par l'hôte s'il en a besoin.
- Le CSS (`.holaf-chart__legend*`) fait partie de `getCss()` : il est extrait en
  fichier `.css` par les hôtes comme le reste.

---

## 9 bis. `lines` — aire, marqueurs de points, lissage (0.5.0)

```js
HolafCharts.lines(el, {
    labels, series,
    area: true,        // remplissage sous la courbe, opacité 0,15
    points: true,      // un marqueur par point (rayon 3 unités)
    smooth: true,      // courbe lissée, tension modérée (0,4)
});
```

### `area` — aire sous la courbe

| Valeur | Effet |
| --- | --- |
| `false` / **absent** | **aucun** chemin d'aire (comportement 0.4.0, rigoureusement inchangé) |
| `true` | remplissage à l'opacité **par défaut `0,15`** |
| nombre | cette opacité, **bornée 0…1** (`3` ⇒ `1`) ; `0` ⇒ **aucune** aire |

- L'aire est le **même chemin** que la courbe (lissée ou non), **refermé sur la
  ligne de base du tracé** (`geo.y1`) : elle reste donc **sous** la ligne et
  **dans le cadre** — elle ne peut pas déborder.
- **Toutes les aires sont dessinées AVANT toutes les courbes** (groupes
  `.holaf-chart__areas` puis `.holaf-chart__series`) : l'aire d'une série ne
  masque **jamais** une autre série.
- Elle porte la couleur du **ton de sa série** et `data-s`.
- Sur un **trou** (`null`), la courbe est coupée : chaque segment d'**un seul
  point** n'a **pas** d'aire (rien à remplir).

### `points` — un marqueur par point

| Valeur | Effet |
| --- | --- |
| `false` / **absent** | **aucun** marqueur (comportement 0.4.0) |
| `true` | un marqueur par point, **rayon `3`** unités viewBox |
| nombre | ce rayon, **borné 0…10** (`50` ⇒ `10`) ; `0` ⇒ **aucun** marqueur |

- Élément : `<circle class="holaf-chart__point" r cx cy data-i data-s>`, couleur
  du ton de la série.
- **Les marqueurs restent sur les points RÉELS**, jamais sur la courbe lissée
  (leur `cy` est l'ordonnée du point de donnée).
- **`null` ⇒ aucun marqueur** à cet index : le trou reste un trou.
- **ESPACEMENT AUTOMATIQUE au-delà du seuil `60` points finis par série**
  (`spec.pointSpacingThreshold`, exposé sur le handle) : un marqueur tous les
  `ceil(n / 60)`. Exemples mesurés : **60** points ⇒ 60 marqueurs ; **61** ⇒ 31
  (pas de 2) ; **168** points (7 j × 24 h) ⇒ **56** (pas de 3). Sans cela, 168
  points sur une courbe seraient une bouillie.

### `smooth` — lissage optionnel

| Valeur | Effet |
| --- | --- |
| `false` / **absent** | **segments droits**, commandes `L` seules — chemin **rigoureusement identique** à la 0.4.0 |
| `true` | lissage **modéré**, tension **`0,4`** |
| nombre | cette **tension**, bornée **0…1** (`0` ⇒ segments droits, `1` ⇒ maximum) |

- Commandes produites : `M` puis des **cubiques `C`** de Catmull-Rom (contrôles
  `p₁ + t·(p₂ − p₀)/6` et `p₂ − t·(p₃ − p₁)/6`, extrémités dupliquées) — donc
  `C`, jamais `Q`.
- **Le lissage ne sort pas du cadre** : les points de contrôle sont **clampés**
  dans `[x₀, x₁] × [y₀, y₁]` du tracé. Une cubique restant dans l'enveloppe
  convexe de ses quatre points de contrôle, la courbe **ne peut pas** dépasser
  le cadre (le débordement naturel de Catmull-Rom est donc borné, pas supprimé
  à l'intérieur du cadre).
- **Les marqueurs restent sur les points réels** ; l'aire suit la courbe
  lissée.
- Un **trou** (`null`) coupe la courbe : pas de lissage **au travers** du trou.
- Un point **isolé** conserve sa sous-commande de longueur nulle
  (`linecap: round`) quelle que soit la tension.

---

## 9 ter. `barsGrouped` — barres groupées + plafond d'échelle (0.6.0)

Plusieurs séries **côte à côte** dans la bande de chaque catégorie (séries[0] à
gauche, puis à droite) — l'axe X porte les catégories (ex. les heures).

```js
HolafCharts.barsGrouped(el, {
    labels: ["08h", "09h", "10h"],
    series: [
        { name: "moyenne", tone: "ok",   values: [4200, 5600, 3900] },
        { name: "maximum", tone: "warn", values: [6100, 9200, 5400] },
    ],
    yCap: 60000,     // plafond d'échelle (optionnel)
    ticks: 6,        // graduations régulières : yCap / ticks
    unit: "ms",
    legend: true,
    tooltip: true,
    fontSizePx: 11,
});
```

- **`null` = trou** : aucune barre n'est dessinée pour cette série à cette
  catégorie — **jamais une barre de 0** (une heure sans appel n'a rien à
  montrer).
- **`yCap`** (nombre > 0) : l'axe s'arrête **exactement** à cette valeur et les
  graduations sont régulières (`yCap / ticks`). Toute valeur qui la dépasse est
  **tronquée** : la barre devient un polygone à **sommet en dents de scie**, sa
  **valeur réelle** est écrite au-dessus (`format(v) + " ↑"`) dans la couleur de
  sa série, et une **entrée de légende** dit que l'échelle est plafonnée. Un pic
  hors échelle reste donc lisible **et** honnête : il n'écrase plus l'axe, et sa
  valeur réelle n'est jamais confondue avec le plafond.
- **Sans `yCap`** : échelle « ronde » habituelle, aucune troncature.
- Deux étiquettes de troncature ne se chevauchent jamais (la suivante est omise
  si sa place est prise ; la donnée reste dans l'infobulle et l'aria-label).
- `aria-label` : type + nombre de séries + maximum + plafond éventuel.

---

## 10. `pie` — camembert et anneau (0.2.0)

```js
const chart = HolafCharts.pie(el, {
    labels: ["succès", "erreurs", "annulés", "timeout"],
    values: [720, 180, 70, 30],
    colors: ["ok", "danger", "warn", "accent"],   // même règle que §8
    donut: true,                                   // false (défaut) = camembert
    unit: "appels",                                // repris dans l'aria-label
    format: (n) => n.toLocaleString("fr-FR"),      // total central (anneau)
    showPercent: true,                             // défaut
    legend: true,                                  // défaut false
    fontSizePx: 11,                                // défaut : unités viewBox (9)
    height: 320,                                   // hauteur du repère (défaut 320)
    aria: "…",                                     // remplace la description dérivée
});
```

**Rendu** : un `<path>` par part, arcs SVG (`A`), angles **strictement
proportionnels** à `valeur / total` (départ à midi, sens horaire). Disque
**CARRÉ par construction** : `cx = 500`, `cy = hauteur / 2`,
`rayon = min(1000, hauteur) / 2 − 10` unités, donc il **ne se déforme jamais**
quelle que soit la largeur réelle du conteneur (`preserveAspectRatio`
`xMidYMid meet`). C'est la **plus petite dimension** qui contraint le rayon.

**Anneau** (`donut`) : `true` ⇒ épaisseur **42 %** du rayon (rayon intérieur
`0,58 × rayon`) ; un **nombre** ⇒ épaisseur relative bornée à **5…95 %** (0 ou
1 dégénéreraient le tracé). Le **total** est écrit **au centre**, formaté par
`format`, avec une taille **plafonnée** pour tenir dans le trou (approximation
`0,62 × police × caractères`, aucune mesure de texte).

**Pourcentages** : affichés par défaut, positionnés au milieu de l'arc (ou de
l'anneau) et écrits en **blanc avec un halo sombre** (`paint-order: stroke`,
surchargeable par `--hc-pie-text` / `--hc-pie-halo`) — seule combinaison lisible
sur un ton clair (thème sombre) **comme** sur un ton foncé (thème clair, où
`ok` vaut `#15803d`). **Seuil de masquage : `MIN_PERCENT_SHARE = 5 %`** — une
part de moins de 5 % de la surface **n'affiche pas** son pourcentage (l'arc est
trop court pour le libellé), mais la part **reste dessinée**, **légendée** et
présente dans `data-share`. Le pourcentage est arrondi à l'entier au-dessus de
10 %, au dixième en dessous (`8,3 %`).

**Cas limites gérés et testés** :

| Entrée | Comportement |
| --- | --- |
| somme **nulle** (`[0, 0]`, vide) | **état vide** : aucun arc, libellé centré « aucune donnée », `aria-label` « aucune donnée » — **aucune division par zéro**, aucun `NaN` |
| **une seule part** | **cercle plein** en **deux demi-arcs** (un arc de 2π serait dégénéré : même point de départ et d'arrivée) ; en anneau, le trou est ajouté en sens inverse |
| **valeur négative** | ramenée à **0** (aucune part) et signalée `handle.invalid` / `invalidCount` |
| `null` / `undefined` / `""` / `NaN` / `Infinity` | **ignorés** (aucune part) ; `NaN`/`Infinity` sont en plus signalés `invalid`. `data-i` conserve l'indice d'origine |
| **part < 0,5 %** | dessinée (arc minuscule), **pourcentage masqué** |
| **beaucoup de parts** (ex. 12) | un arc par part, 12 pourcentages, somme des angles ≈ 2π |
| `showPercent: false` | aucun pourcentage, arcs inchangés |
| **`colors` plus court / plus long** | mêmes règles que §8 (repli `accent` / entrées ignorées) |

**Accessibilité** : `<svg role="img">` + `aria-label` **dérivé** — par exemple
« Anneau — 4 parts (appels) : total 1 000, part dominante « succès » (72 %). » —
et **tous les arcs sont décoratifs** (`aria-hidden="true"` +
`focusable="false"`). `aria` fourni par l'hôte remplace la description.

---

## 10 bis. `tooltip` — infobulle au survol (0.3.0)

**Opt-in.** Sans l'option, **rien** n'est créé et **aucun écouteur** n'est posé :
le comportement des hôtes existants est **strictement** celui de la 0.2.0.

```js
HolafCharts.barsStacked(el, {
    labels, series, unit: "appels", format: (n) => n.toLocaleString("fr-FR"),
    tooltip: true,              // ou { format, mode }
});
```

| Forme | Effet |
| --- | --- |
| `false` / absente | **aucun nœud**, **aucun écouteur**, aucun `tabindex` — comportement 0.2.0 |
| `true` | infobulle par défaut : `format` du graphique, `mode: "index"` |
| `{ format(value, seriesName, label) }` | format **propre à l'infobulle** (prime sur celui du graphique) |
| `{ mode: "index" }` | **défaut** : le libellé + **une ligne par série** de l'index survolé |
| `{ mode: "nearest" }` | **une seule ligne** : la série la plus proche du curseur **verticalement** (approximation assumée ; sur un empilement, la position verticale d'une série dépend du cumul — le mode `index` reste le bon choix pour `barsStacked` / `stackedArea`) |

**Contenu** : libellé de l'abscisse (ou de la catégorie) + nom de série + valeur
formatée + **unité** (`format` puis `unit`, jamais dupliquée). Pour `pie` :
libellé de la part, valeur et **pourcentage** (`750 appels · 75 %`).
La valeur affichée est celle **du spec** (données déjà nettoyées) : un trou
(`null`) ne produit **ni 0 ni « — »**, la ligne est **absente** ; si toutes les
valeurs de l'index sont des trous, l'infobulle **reste fermée**.

### Pourquoi du HTML et pas du SVG

Le panneau est un `<div>` **absolu dans le CONTENEUR**, jamais dans le `<svg>` :
dans le repère (1000 unités de large) il serait **mis à l'échelle du `viewBox`**
— exactement le défaut que `fontSizePx` a corrigé (§4). En HTML, sa taille de
texte est en **pixels réels** : `12px` par défaut, et **`fontSizePx` s'y applique
tel quel** quand l'option est fournie.

Le conteneur reçoit la classe **`.holaf-chart-host--tooltip`**
(`position: relative`) — **et seulement si** son `position` calculé est
`static` : un hôte qui a déjà `absolute` / `sticky` / `relative` **n'est jamais
touché** (le test le vérifie). Aucune propriété n'est écrite en style en ligne.

**Positionnement** — le panneau reste **dans les bornes de la carte** :

1. placement par défaut **à droite et en bas** du curseur, à `12 px` du point
   (il ne doit **jamais masquer** le point survolé) ;
2. **bascule à gauche** si le bord droit de la carte est dépassé, **en haut** si
   le bord bas est dépassé ;
3. **clamp** final dans le conteneur (marge `4 px`) — y compris dans un
   conteneur minuscule où aucune des deux positions ne tient.

**Indépendant du `zoom` / `transform: scale()` de l'hôte (0.4.0).** Le panneau
est positionné en **pixels LOCAUX** (`style.left` / `style.top`), alors que
`getBoundingClientRect()` renvoie des pixels **écran** (zoom de l'hôte déjà
appliqué). La brique convertit donc par le **rapport de taille** — elle ne lit
**jamais** la propriété `zoom` (qui vaut `normal` hors zoom et ne voit pas
`transform`) :

```js
const rect = container.getBoundingClientRect();
const scaleX = container.offsetWidth  ? rect.width  / container.offsetWidth  : 1;
const scaleY = container.offsetHeight ? rect.height / container.offsetHeight : 1;
const localX = (ev.clientX - rect.left) / scaleX;   // px LOCAUX
const localY = (ev.clientY - rect.top)  / scaleY;
```

Le **clamp** est calculé dans le **même espace local** : bornes
`container.offsetWidth` / `container.offsetHeight`, taille du panneau
`tooltip.offsetWidth` / `tooltip.offsetHeight` (ses `offset*` sont déjà en px
locaux — **jamais** son `getBoundingClientRect()`). Conséquence : sous un hôte
zoomé (`zoom: 1.33333` par exemple) l'écart curseur ↔ panneau reste de **12 px**,
comme à zoom 1, et le panneau **ne sort plus** de la carte. À zoom 1 le
résultat est **rigoureusement identique** à la 0.3.0 (mêmes positions, mêmes
bascules).

`pointer-events: none` : il **n'intercepte pas la souris** (les événements
continuent d'atteindre le graphique). **Aucune animation** : apparition
instantanée (contrainte §13).

### Accessibilité : clavier obligatoire

Une infobulle souris-seule exclut les utilisateurs au clavier. Quand `tooltip`
est actif :

- le **conteneur** devient focusable (`tabindex="0"`, jamais posé si l'hôte en
a déjà un) et affiche un anneau de focus (`:focus-visible`) ;
- **`focus`** affiche le point courant (index mémorisé, `0` au départ) ;
- **flèche droite / gauche** parcourent les points (butée aux extrémités),
  **`Home` / `End`** vont au premier / dernier ;
- une région **`aria-live="polite"`** (`.holaf-chart__live`, visuellement
  masquée mais **pas** `display:none`) annonce à chaque mouvement
  « `jeu 14h — succès : 1 234 appels` » ;
- **`ÉCHAP`** ferme l'infobulle et vide la région d'annonce ; `blur` la ferme
  aussi ;
- le panneau lui-même est `role="tooltip"` + `aria-hidden="true"` : la valeur
  est annoncée **une seule fois** (par la région live), sans doublon.

### Cycle de vie

- **`update()`** rafraîchit **le contenu** de l'infobulle (données de l'index
  affiché, `fontSizePx`, position) **sans recréer** ni le `<svg>` ni le panneau ;
  si l'index n'existe plus, elle se ferme proprement. `update({ tooltip: false })`
  retire tout.
- **`destroy()`** retire le panneau, la région `aria-live`, **tous** les
  écouteurs (`pointermove`, `pointerleave`, `keydown`, `focus`, `blur`), le
  `tabindex` (restauré à sa valeur antérieure) et la classe de positionnement.
  Après destruction, un `pointermove` **ne déclenche rien**.

### CSS surchargeable

Tout est dans `getCss()` (classes `.holaf-chart__tooltip*`, `.holaf-chart__live`,
`.holaf-chart__hit`, `.holaf-chart-host--tooltip`) :

| Variable | Repli | Rôle |
| --- | --- | --- |
| `--hc-tooltip-bg` | `var(--holaf-surface-raised, #313233)` | fond du panneau |
| `--hc-tooltip-border` | `var(--holaf-border, #494a4d)` | bordure |
| `--hc-tooltip-text` | `var(--holaf-text, #eff2f6)` | texte des valeurs |
| `--hc-tooltip-label` | `var(--holaf-text, #eff2f6)` | libellé (gras) |
| `--hc-tooltip-name` | `var(--holaf-text-muted, #babec4)` | nom de série |
| `--hc-tooltip-shadow` | `0 4px 14px rgba(0, 0, 0, 0.36)` | ombre |

**Comment la donnée est retrouvée** : les primitives portent déjà `data-i`
(et `data-s`), et une **couche de survol transparente** (`.holaf-chart__hit`,
un rectangle `data-i` par index, **toute la hauteur du tracé** — ou toute la
largeur pour `hbars`) est ajoutée **seulement** quand `tooltip` est actif. Le
survol **relit le DOM** (`data-i`) : **aucune géométrie n'est recalculée** depuis
les coordonnées du curseur. `pie` n'a pas besoin de cette couche : ses parts
portent déjà `data-i`.

### Cas limites

| Entrée | Comportement |
| --- | --- |
| **168 points** | la cible est la **bande entière** (≈ 5,2 unités) et non la barre (≈ 1,4) : le survol reste utilisable ; le clavier parcourt les 168 index |
| valeur `null` (trou) | ligne **absente** de l'infobulle (aucun 0, aucun « — » fabriqué) ; index entièrement en trou ⇒ panneau **fermé** |
| série vide / graphique vide | panneau présent mais **jamais rempli**, `aria-label` inchangé |
| point hors du cadre | impossible : la cible est la bande, `data-i` ne sort jamais de `[0, n-1]` |
| très petit conteneur | coordonnées **clampées** dans le conteneur (marge 4 px), aucun débordement |
| index invalide après `update()` | infobulle **fermée** (pas d'index fantôme) |


---

## 11. CSS : injection / nonce / mode externe

- Le CSS est **scopé** `.holaf-chart*`, **sans `@layer`**, et ne contient **ni
  `zoom` ni `transform: scale`** (ils casseraient la netteté chez l'hôte).
- `HolafCharts.getCss()` renvoie la chaîne complète, à servir comme fichier
  `.css` statique (`holaf-charts.css`) quand on ne veut aucune injection :

```js
HolafCharts.configure({ injectStyles: false });   // global
HolafCharts.barsStacked(el, { …, injectStyles: false });  // par appel
```

- CSP stricte (`style-src 'self'` sans `'unsafe-inline'`) :
  `HolafCharts.setStyleNonce("<nonce>")` ou `configure({ nonce })`.
- Le `<style>` (`id="holaf-chart-style"`) est partagé et **retiré quand la
  dernière instance est détruite**.

Le CSS ne porte que la **mise en page** ; les couleurs et les tailles de police
sont des **attributs** des éléments, pour que le SVG reste lisible même sans
feuille de style.

---

## 12. Accessibilité

- `<svg role="img">` + **`aria-label` dérivé de la tendance** :
  « Barres empilées — 168 points (appels) : total 12,3 k, de 0 à 412 ;
  maximum sur « jeu 14h ». » (nombre de points, total, min, max, point
  remarquable, unité).
- Tout l'intérieur (barres, axes, libellés) est **décoratif** :
  `aria-hidden="true"` + `focusable="false"`.
- Fournir `aria` remplace intégralement la description dérivée.
- **Infobulle** (0.3.0, §10 bis) : quand `tooltip` est actif, le **conteneur**
  devient focusable (`tabindex="0"`) avec un anneau `:focus-visible`, les
  **flèches** parcourent les points, une région `aria-live="polite"` annonce
  « libellé — série : valeur unité », **ÉCHAP** ferme. L'intérieur du `<svg>`
  reste **entièrement décoratif** (la couche de survol est
  `aria-hidden` + `focusable="false"`) : les lecteurs d'écran n'y voient
  toujours qu'**une image** décrite.
- **Zoom / `transform` de l'hôte** (0.4.0) : le panneau de l'infobulle est
  positionné en **pixels locaux** (conversion par **rapport de taille**, jamais
  par la propriété `zoom`) et **clampé** dans le conteneur en px locaux : à
  `zoom: 1.33333` l'écart curseur ↔ panneau reste de **12 px** et le panneau
  **reste dans la carte**. À zoom 1, aucune différence avec la 0.3.0.

---

## 13. Mouvement

**v1 : aucune animation, aucune transition, aucun `@keyframes`.** C'est une
exigence, pas un oubli : un graphique ne doit pas « pousser ». Toute évolution
future qui introduirait du mouvement devra rester **désactivée par défaut** et
être neutralisée sous `@media (prefers-reduced-motion: reduce)`.

---

## 14. Hors périmètre

- ~~survol / infobulles~~ : **LIVRÉ en 0.3.0** (`tooltip`, cf. §10 bis) ; le
  `<title>` natif reste par ailleurs utilisé pour les libellés tronqués ;
- zoom / pan ;
- ~~aire sous la courbe, marqueurs de points, lissage (`lines`)~~ et ~~légende en
  **colonne** (`left` / `right`)~~ : **LIVRÉS en 0.5.0** (cf. §9 et §9 bis) ;
- **légendes cliquables / filtrantes** : la légende est rendue (cf. §9) mais
  volontairement **non interactive** (aucun écouteur, aucun rôle de bouton) ;
- export image (PNG/SVG) ;
- animations, transitions, apparition progressive ;
- recalcul JS au `resize` **de la géométrie** — inutile (`viewBox` fait le
  travail) ; seules les **polices** sont recalculées, et uniquement en mode
  `fontSizePx` ;
- **double axe automatique** — celui de `lines` doit être demandé
  explicitement (`axes.right`) ;
- conversion de **fuseau horaire** : les libellés sont des chaînes fournies
  brutes par l'hôte ;
- **séries négatives** (valeurs < 0 ramenées à 0 et signalées `invalid`) ;
- barres groupées côte à côte (seul l'empilement est proposé) ;
- **surbrillance** du point survolé (réticule, point mis en avant, série
  atténuée) : l'infobulle de 0.3.0 **n'ajoute aucun décor** au tracé ; les
  **marqueurs** de `points` (0.5.0) sont des symboles **statiques**, pas une
  mise en avant du point courant ;
- **infobulle unique partagée entre graphiques** : chaque instance a la sienne
  (aucun `<style>` de position globale, aucun `document`-level listener).

---

## 15. Notes

- **Écouteurs** : **aucun** sans `tooltip` ni `fontSizePx` (comportement 0.1.0).
  Les seuls possibles sont (a) le `ResizeObserver` du mode `fontSizePx`, posé sur
  le **conteneur** (jamais le `<svg>`), qui ne re-rend que si la largeur a
  réellement changé, et (b) depuis 0.3.0 les écouteurs de l'infobulle
  (`pointermove`, `pointerleave`, `keydown`, `focus`, `blur`) — **seulement**
  quand `tooltip` est demandé. `destroy()` débranche les uns et les autres
  (un `pointermove` après destruction ne déclenche plus rien).
  Hors mode `fontSizePx`, `destroy()` n'a rien à désabonner, et un conteneur de
  1×1 px ne change pas la géométrie.
- Le repère interne fait **1000 unités de large** ; `height` en fixe la hauteur.
  Un `height` plus grand = un graphique plus haut **et** un texte
  proportionnellement plus petit (d'où `fontSizePx`).
- `update()` est **idempotent** : mêmes options ⇒ même DOM (aucun diff parasite).
- La **légende** (0.2.0) est du HTML du **conteneur**, hors du `<svg>`, donc elle
  est mise à l'échelle en **pixels réels** (comme `fontSizePx`) et jamais
  déformée par le `viewBox` ; `update()` la réconcilie sans recréer ni le
  `<svg>` ni son élément, `destroy()` la retire.
- L'**infobulle** (0.3.0) suit exactement la même règle : HTML du **conteneur**,
  hors du `<svg>`, en **pixels réels**, sans animation ; elle est la seule à
  poser des **écouteurs**, et seulement quand elle est demandée.
- La **colonne de légende** (0.5.0) change la **largeur du `<svg>`** sans changer
  la géométrie (repère fixe de 1000 unités) : seule la conversion des **polices**
  en dépend, d'où la mesure du `<svg>` et le rattrapage borné (≤ 2 rendus).
  `destroy()` et `update({ legend: false })` **retirent** la classe de mise en
  page du conteneur (aucune trace laissée à l'hôte).
