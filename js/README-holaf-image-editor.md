# HolafImageEditor — doc d'usage (brique holaf-lib v0.1.0)

**Noyau de calcul et schéma d'un éditeur d'image**, en code **pur** : un seul
fichier (`holaf-image-editor.js`), zéro dépendance, **zéro DOM, zéro CSS, zéro
transport, zéro clé i18n, zéro état global**.

Entrées/sorties = **tableaux RGBA** (`Uint8Array` / `Uint8ClampedArray`) +
dimensions entières. C'est l'hôte qui fait le pont avec son propre affichage
(élément image, vue zoomable, aperçu du panneau) : la brique ne connaît ni
pixels de navigateur, ni éléments, ni URL.

> Règle unique : **une seule sémantique par effet**, écrite dans le docstring
> d'en-tête du fichier et sérialisée dans `PARITY_SPEC`. Le rendu serveur
> (Python) doit reproduire exactement la même chose : la parité visée est
> **zéro LSB**.

---

## 1. Inclure la brique

**Option A — module ES (seule voie possible) :**

```html
<script type="module">
    import HolafImageEditor from "./vendor/holaf/holaf-image-editor.js";
    const { rgba, w, h } = HolafImageEditor.render(pixels, width, height, edits, { masks });
</script>
```

**Option B — import nommé :**

```js
import { render, validateEdits, buildPipeline, PARITY_CASES } from "./vendor/holaf/holaf-image-editor.js";
```

> ⚠️ **Pas d'exposition globale.** Les autres briques du kit posent
> `window.HolafXxx` pour les pages en script classique ; cette brique ne le fait
> pas, parce que son test « headless » interdit la chaîne correspondante dans la
> source. Un hôte en script classique passe par `<script type="module">`.

---

## 2. Contrat exposé (surface fermée)

| Symbole | Rôle |
|---|---|
| `VERSION` / `version` | `"0.1.0"` (deux alias, même valeur). |
| `EDIT_SCHEMA_VERSION` | `2` — version du schéma `.edt` (champ `v`). |
| `ZONE_KEYS` | `["all","shadows","midtones","highlights"]` — ordre **normatif** d'application. |
| `TONAL_TYPES` | `brightness`, `contrast`, `saturation`, `hue`. |
| `SPATIAL_TYPES` | `blur`, `pixelate`, `vignette`, `sharpen`. |
| `MASK_TYPE` | `"mask"`. |
| `NEUTRAL_VALUES` | `{brightness:1, contrast:1, saturation:1, hue:0}`. |
| `CONTROL_TYPES` | Huit définitions gelées : `id`, `category`, `model` (`zones`\|`value`), `neutral`, `min`, `max`, `step`, `displayScale`, `unit`. Bornes en **valeur de modèle** (curseur = valeur × `displayScale`). |
| `CONTROL_LIMITS` | `maxControls:32`, `maxMasks:8`, `maxMaskBytes:2097152`, `maxMaskSide:4096`, `maxEditPixels:24000000`. |
| `VALIDATION_CODES` | Les six codes stables de `validateEdits`. |
| `CONTROLS_EXPORT` | Vue **sérialisable telle quelle** (types + bornes + limites + codes). |
| `ZONE_WEIGHTS` | Tables de 256 poids par bande (0..255), sérialisables. |
| `HUE_SHIFT_TABLE` | 360 entrées (degré → 1/1536 de tour). |
| `normalizeEdits(state)` | Migration v1→v2 **idempotente**, sans mutation, champs inconnus conservés. |
| `migrateControl(ctrl)` | Migration d'un contrôle (`{value,range}` → `zones`). |
| `validateEdits(state, opts?)` | `{ok, errors:[{code, path, message}]}` — ne lève jamais. |
| `buildPipeline(edits)` | `{segments:[{maskId, maskFile, feather, passes, spatial}], crop}`. |
| `resolveCrop(edits, w, h)` | `{x, y, w, h}` **entiers**, bornés. |
| `zoneWeight(lum, zone)` | Poids 0..255 d'une bande (table de 256, générée une fois). |
| `applyTonalPasses(rgba, w, h, passes)` | Passes tonales (masque calculé sur l'entrée de la passe). |
| `applySpatial(rgba, w, h, spatial)` | Effets spatiaux, dans l'ordre reçu. |
| `compositeMask(rgba, base, maskGray, w, h, feather)` | Composite au masque, feather **au masque**. |
| `render(rgba, w, h, edits, {masks})` | `{rgba, w, h, warnings}` — le recadrage est appliqué **en dernier**. |
| `PARITY_SPEC` / `PARITY_CASES` / `renderParityCase(case)` | Spec sérialisable, 220 cas déterministes, rejeu d'un cas. |

**Délibérément dehors** : panneau et curseurs, libellés traduits, transport
HTTP, stockage des PNG de masque, dessin du masque à la main, prévisualisation
rapide par filtre CSS, décodage/encodage d'images (PNG/JPEG), GIF/vidéo.

---

## 3. Schéma `.edt` (v2) — identique à celui du pack

```json
{
  "v": 2,
  "controls": [
    {"id":"c_1","type":"brightness","zones":{"all":1.2,"shadows":1.5}},
    {"id":"c_2","type":"blur","value":8},
    {"id":"m_1","type":"mask","value":12,"file":"edit/x_mask_m_1.png"}
  ],
  "targetFps":30, "playbackRate":1.0, "interpolate":false,
  "crop":{"x":0,"y":0,"w":0.75,"h":1.0}
}
```

* La clé de version est **`v`** (pas `schemaVersion`) : c'est le champ du
  fichier, il ne change pas.
* **Types zonaux** (`brightness`, `contrast`, `saturation`, `hue`) : dict
  `zones` ; clé absente = **neutre**.
* **Types non zonaux** (`blur`, `pixelate`, `vignette`, `sharpen`, `mask`) :
  une `value` globale. `mask` porte en plus le `file` du masque et utilise
  `value` comme **feather** (rayon en pixels).
* `crop` est **fractionnaire** (relatif à l'original), pas en pixels.
* Un `.edt` sans `v` est un v1. La migration est **idempotente**, ne perd
  **jamais** la valeur (`range` inconnu, vide ou non-chaîne → `all`), conserve
  les champs inconnus et ne mute pas l'entrée. Le format **plat** historique
  (`{"brightness":1.2,"brightnessRange":"shadows"}`) est converti en contrôles
  **uniquement quand `controls` est absent** (même règle que le rendu serveur).

### 3.1 Un `mask` est un élément ORDONNÉ

Un contrôle `mask` **ouvre un segment** : il gouverne les contrôles **suivants**.
Les contrôles qui le précèdent s'appliquent **globalement**. `buildPipeline` le
rend lisible :

```js
buildPipeline({
  v: 2,
  controls: [
    { id: "c_0", type: "contrast", zones: { all: 1.2 } },     // global
    { id: "m_1", type: "mask", value: 3, file: "edit/m.png" }, // ouvre le segment
    { id: "c_1", type: "blur", value: 1 },                     // masqué
  ],
  crop: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
});
// → { segments: [
//       { maskId:null, passes:[contrast/all/1.2], spatial:[] },
//       { maskId:"m_1", maskFile:"edit/m.png", feather:3, passes:[], spatial:[blur/1] } ],
//     crop: { x:0.25, y:0.25, w:0.5, h:0.5 } }
```

---

## 4. La spécification retenue, effet par effet

| Point | Choix normatif | Justification |
|---|---|---|
| Arrondi | **half-up** (`rdiv`, entier) sur tout arrondi | Une seule règle, sans flottant : reproductible à l'identique. |
| Clamp | **[0,255]** sur chaque canal en sortie | Idem. |
| Décimaux du `.edt` | convertis **une fois** en millièmes (`floor(v·1000+0.5)`) | Le reste du calcul est entier. |
| Matérialisation | image **uint8 après chaque passe** | Aucun flottant ne traverse deux passes : c'est ce qui rend la parité possible. |
| Luminance | **Rec.601** `rdiv(299r+587g+114b,1000)` | Une seule matrice dans toute la brique. |
| Masque de bande | calculé sur l'image **entrante de la passe**, puis composite | Sémantique du **rendu serveur de référence** ; un masque recalculé sur le pixel courant après les passes précédentes n'est pas reproductible hors d'un navigateur. |
| Poids de bandes | **une** table de 256 entrées par bande (`ZONE_WEIGHTS`) | Remplace le `/128` d'un côté et le `/127` de l'autre. |
| Ordre des passes | **all → shadows → midtones → highlights**, contrôle par contrôle | Ordre déjà figé des deux côtés ; la bande la plus large d'abord, les bandes étroites affinent. Une seule bande non neutre = rendu « mono-plage » historique. |
| Contraste | **pivot fixe 128** | Indépendant du contenu ; `ImageEnhance.Contrast` (pivot = moyenne) rendait le rendu dépendant de l'histogramme complet, non calculable par pixel et impossible à tenir à zéro LSB. Le navigateur utilisait déjà 128. |
| Saturation | **Rec.601** (même matrice que la luminance) | Le Rec.709 n'existait que dans le raccourci CSS, non porté. |
| Hue | **HSV entier**, 1536 unités/tour, **LUT de décalage 360 entrées** | Aucun HSV flottant, aucune LUT Pillow. Un pixel sans saturation (max == min) est inchangé. |
| Pixelate | bloc `max(2, round(value))`, représentant = **pixel supérieur gauche** | Remplace `round(w/s)` (JS) et `w // s` (Python) : un seul arrondi, aucune grille implicite. |
| Blur | **box blur entier** séparable, `k = 2·round(v)+1`, `(somme + k//2) // k`, bords répliqués | Pas de `GaussianBlur`, pas de sigma : un rayon explicite, un seul arrondi. |
| Sharpen | **unsharp entier**, box 3×3, **sans seuil**, `amount = min(3, value)` | Pas de `UnsharpMask` (radius/percent/threshold) : deux paramètres en moins, testable à la main. |
| Vignette | **analytique unique** (distance normalisée, `inner = 0.55`, `span = 0.9`, facteur `0.7`), racine **entière** | Ni dégradé de navigateur (non reproductible), ni numpy (float32 divergent). |
| Composite | `base·(255−m)/255 + top·m/255`, **une** formule | Sert aux bandes **et** aux masques. |
| Feather | appliqué **au masque** (box blur entier, `k = 2·round(f)+1` borné à 63) **avant** le composite | Flouter le résultat est un autre rendu (et non linéaire dès qu'un canal sature). |
| Recadrage | **rectangle entier**, appliqué **en dernier** | Le masque vit sur l'image complète : changer le cadrage n'invalide jamais le masque. |

---

## 5. Rendu : le pont d'affichage reste à l'hôte

```js
import { render, validateEdits, resolveCrop } from "./vendor/holaf/holaf-image-editor.js";

// 1. Valider AVANT de rendre (jamais d'exception côté brique).
const { ok, errors } = validateEdits(edits, { w: width, h: height, maskIds });
if (!ok) { showErrors(errors); return; }

// 2. Rendre : l'hôte fournit les masques déjà au format gris w×h.
const out = render(imageData.data, width, height, edits, { masks: { "edit/m.png": { gray, w, h } } });
// out = { rgba, w, h, warnings }  → l'hôte recopie dans son propre tampon.

// 3. Le recadrage est déjà appliqué (dernier), out.w/out.h diffèrent de width/height.
```

* `warnings` : `[{code:"mask_unresolved", path, message}]` — un masque absent ou
  de dimension incompatible fait appliquer le segment **globalement** (le rendu
  ne lève jamais pour un masque manquant).
* Erreurs **d'hôte** (lèvent) : `TypeError` si le tampon ne fait pas `w·h·4`
  octets, `RangeError` au-delà de `maxEditPixels`.

---

## 6. Parité JS ↔ Python (zéro LSB)

`PARITY_SPEC` sérialise la spec ; `PARITY_CASES` embarque **220 cas**
déterministes :

| Famille | Couverture |
|---|---|
| `id.*` | identité (1×1 → 32×32) |
| `z.*` | chaque type tonal × **chaque bande** × chaque dimension (96 cas) |
| `combo.*` | bandes combinées dans un contrôle + deux contrôles successifs (30 cas) |
| `s.*` | chaque effet spatial × deux valeurs × chaque dimension (48 cas) |
| `m.*` | masque (`leftHalf`, `gradientX`, `blob`) × feather 0/2, masque + spatial, préfixe global (16 cas) |
| `crop.*` | quart, pleine image, après contrôle, après masque (12 cas) |
| `edge.*` | 0 et 255 (noir, blanc, damier), saturation 0 (8 cas) |
| `alpha.*`, `full.*` | alpha translucide, pipeline complète (4 cas) |

Chaque cas : `{name, w, h, pattern, pixels_b64, masks?, edits, expect}` avec
`expect = {sha256, maxAbsDiff, pixels_b64?}` (pixels de sortie pour ≤ 4×4).
`pixels_b64` est **matérialisé paresseusement** (aucun coût au chargement).

**Tolérance atteinte : 0 LSB sur les 220 cas** — tout est entier, il n'y a aucun
flottant non déterministe dans le rendu. Aucun cas n'est déclaré
« structurellement impossible » (`PARITY_SPEC.structuralExceptions` est vide).

Les fixtures pour les hôtes et le portage serveur sont produites par
`scripts/holaf-parity-emit.mjs` :

```bash
node scripts/holaf-parity-emit.mjs --out          # écrit js/fixtures/*.json
node scripts/holaf-parity-emit.mjs --check        # échoue si la fixture dérive
node scripts/holaf-parity-emit.mjs --fill         # fige les empreintes DANS la brique
```

> `--fill` est séparé parce que la brique, sans dépendance, ne peut pas calculer
> de SHA-256 : les empreintes sont calculées par le script (Node) puis figées
> dans le fichier de la brique. `--check` compare version, `specVersion` et
> l'empreinte de chaque cas.

---

## 7. Limites et validation

```js
validateEdits(state, { w, h, maskIds, maskBytes })
// → { ok: false, errors: [
//      { code: "out_of_bounds", path: "controls[0].zones.all", message: "5 hors bornes [0, 2] pour brightness" }
//   ] }
```

| Code | Déclencheur |
|---|---|
| `too_many_controls` | plus de 32 contrôles, ou plus de 8 `mask` |
| `unknown_type` | `type` inconnu, ou contrôle illisible |
| `out_of_bounds` | valeur/bande hors bornes du type, `id` manquant, image > `maxEditPixels`, côté > `maxMaskSide`, masques > `maxMaskBytes` |
| `bad_crop` | `crop` non objet, coordonnée non numérique, `x`/`y` hors [0,1], `w`/`h` hors ]0,1] |
| `duplicate_id` | deux contrôles partagent un `id` |
| `mask_ref_unknown` | `mask` sans `file`, ou `file` absent de `opts.maskIds` |

`validateEdits` ne lève **jamais** : `validateEdits(null)`, `validateEdits([])`
ou `validateEdits({controls: "nope"})` rendent `{ok:false, errors:[…]}`.

---

## 8. Tests et garde-fous

* `tests/holaf-image-editor.test.js` — schéma, migration (cas repris du test
  v2 du pack), un cas par code d'erreur, table de poids épinglée, vignette
  calculée à la main, pixelate, blur/sharpen 3×3 calculés à la main,
  non-accumulation, recadrage en dernier, feather au masque, cas de parité
  auto-cohérents, et **test « headless »** qui relit la source de la brique.
* Le test headless refuse la présence des chaînes d'hôte (`document`,
  `window`, transport HTTP, éléments de pixels de navigateur) et tout
  `import`/`require` : la brique reste un fichier autonome.
