# HolafCharts — doc d'usage (brique holaf-lib v0.1.0)

Graphiques **SVG natifs** (`createElementNS`), **zéro dépendance runtime**, aucun
`<canvas>`, un seul fichier (`holaf-charts.js`). Quatre constructeurs, tous
réutilisables par n'importe quel projet : la brique **ne connaît rien du métier**
(pas d'endpoint, pas de fuseau, pas de libellé implicite — l'hôte fournit tout).

```js
HolafCharts.barsStacked(el, { labels, series })   // barres empilées
HolafCharts.stackedArea(el, { labels, series })   // aires empilées (1..2 séries)
HolafCharts.lines(el,       { labels, series, axes })   // courbes
HolafCharts.hbars(el,       { labels, values })   // barres horizontales
```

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

## 3. Le handle (identique aux 4 constructeurs)

| Membre | Rôle |
| --- | --- |
| `el` | le conteneur fourni (la brique n'y met QUE son `<svg>`) |
| `svg` | l'élément `<svg>` — **jamais recréé** par `update()` |
| `update(next)` | re-rend avec les options **fusionnées** (`next` prime), **même `<svg>`** → aucun clignotement |
| `destroy()` | retire le `<svg>` (conteneur vidé), libère le `<style>` partagé ; idempotent |
| `invalid` / `invalidCount` | `true` si au moins une valeur a été **ramenée à 0** (négative) ou était **non finie** |
| `type` / `version` | `"bars" \| "area" \| "lines" \| "hbars"`, `"0.1.0"` |
| `spec` / `scale` / `geometry` / `xLabels` | état du dernier rendu (inspection, légende maison, tests) |

```js
chart.update({ series: [{ name: "succès", tone: "ok", values: [1, 2, 3] }] });
chart.destroy();
```

`update(next)` fait une **fusion de surface** : les clés absentes de `next` sont
conservées (`labels`, `unit`, `format`, `height`…), les tableaux sont remplacés.

---

## 4. Options

Communes aux constructeurs cartésiens :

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
| `className` | `string` | — | classe(s) ajoutée(s) au `<svg>` |
| `max` | `number` | auto | (`hbars` uniquement) maximum de l'échelle : largeur ∝ `valeur / max` |
| `axes` | `{ left, right }` | — | (`lines` uniquement) `left` = sur-titre gauche ; **`right` active un SECOND axe** : `series[1]` reçoit sa propre échelle |
| `injectStyles` | `boolean` | `true` | `false` = n'injecte aucun `<style>` (l'hôte sert `getCss()`) |
| `nonce` | `string` | — | nonce CSP du `<style>` injecté (prime sur `setStyleNonce`) |

**Format par défaut** : `Intl.NumberFormat("fr-FR", { notation: "compact" })`
(1 234 → `1,2 k`) ; repli numérique simple si `Intl` compact est absent.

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
  Une valeur explicite de `labelEvery` est respectée telle quelle.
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

---

## 8. CSS : injection / nonce / mode externe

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

## 9. Accessibilité

- `<svg role="img">` + **`aria-label` dérivé de la tendance** :
  « Barres empilées — 168 points (appels) : total 12,3 k, de 0 à 412 ;
  maximum sur « jeu 14h ». » (nombre de points, total, min, max, point
  remarquable, unité).
- Tout l'intérieur (barres, axes, libellés) est **décoratif** :
  `aria-hidden="true"` + `focusable="false"`.
- Fournir `aria` remplace intégralement la description dérivée.

---

## 10. Mouvement

**v1 : aucune animation, aucune transition, aucun `@keyframes`.** C'est une
exigence, pas un oubli : un graphique ne doit pas « pousser ». Toute évolution
future qui introduirait du mouvement devra rester **désactivée par défaut** et
être neutralisée sous `@media (prefers-reduced-motion: reduce)`.

---

## 11. Hors périmètre v1

- survol / infobulles (`<title>` natif seulement) ;
- zoom / pan ;
- légendes cliquables (une légende maison peut être composée à partir de
  `handle.spec.series` et `HolafCharts.toneColor(tone)`) ;
- export image (PNG/SVG) ;
- animations, transitions, apparition progressive ;
- recalcul JS au `resize` (inutile : `viewBox` fait le travail) ;
- **double axe automatique** — celui de `lines` doit être demandé
  explicitement (`axes.right`) ;
- conversion de **fuseau horaire** : les libellés sont des chaînes fournies
  brutes par l'hôte ;
- **séries négatives** (valeurs < 0 ramenées à 0 et signalées `invalid`) ;
- barres groupées côte à côte (seul l'empilement est proposé) ;
- marqueur d'un point isolé de courbe (le point est rendu par un segment de
  longueur nulle `linecap:round`, sans symbole).

---

## 12. Notes

- Aucun écouteur d'événement, aucun `ResizeObserver`, aucun timer : `destroy()`
  n'a rien à désabonner, et un conteneur de 1×1 px ne change pas la géométrie.
- Le repère interne fait **1000 unités de large** ; `height` en fixe la hauteur.
  Un `height` plus grand = un graphique plus haut **et** un texte
  proportionnellement plus petit.
- `update()` est **idempotent** : mêmes options ⇒ même DOM (aucun diff parasite).
