# HolafChatContextBar — doc d'usage (brique holaf-lib v0.1.0)

**Fenêtre de contexte d'un modèle** : description honnête + rendu de la barre
de contexte d'un fil, des badges de source et des résumés de preset. Un seul
fichier (`js/chat/holaf-chat-contextbar.js`), zéro dépendance, aucun réseau,
aucun CSS.

---

## 1. La règle cardinale : **jamais de chiffre inventé**

Sans valeur connue (`> 0`), la fenêtre est **inconnue** et rendue `?`. Aucun
repli numérique arbitraire : un « 4096 » inventé est pire qu'un `?`, parce
qu'il fait croire à l'utilisateur que le modèle accepte 4096 tokens.

Trois états, jamais confondus :

| État | `info` | Rendu |
| --- | --- | --- |
| détecté | `{known: true, estimated: false, source: "auto" \| "manual"}` | `~1 200 tokens \| 64 000 max` |
| estimé | `{known: true, estimated: true, source: "family"}` | `~1 200 tokens \| ≈ 64 000 max` |
| inconnu | `{known: false, unknown: true, max: null, ratio: null}` | `~1 200 tokens \| ? max` |

---

## 2. Inclure la brique

```html
<script type="module" src="vendor/holaf/chat/holaf-chat-contextbar.js"></script>
<script>
    const info = HolafChatContextBar.formatContextBar(1200, 64000, "auto");
</script>
```

```js
import { formatContextBar, applyContextBar } from "./vendor/holaf/chat/holaf-chat-contextbar.js";
```

---

## 3. Utilisation typique

```js
import {
    formatContextBar, applyContextBar, formatContextCount,
} from "./vendor/holaf/chat/holaf-chat-contextbar.js";

// Libellés INJECTÉS (la brique ne connaît aucune clé i18n ; défauts anglais).
const labels = {
    bar: ({ tokens, max }) => `~${tokens} tokens | ${max} max`,
    unknownTitle: () => t("ctxUnknown"),
    estimatedTitle: () => t("ctxEstimated"),
    badge: { manual: t("ctxManual"), auto: t("ctxAuto"), family: t("ctxFamily"), unknown: "?" },
    badgeTitle: { manual: t("tManual"), auto: t("tAuto"), family: t("tFamily"), unknown: t("tUnknown") },
    summary: {
        manual: ({ value }) => `${value} tokens (manual)`,
        auto: ({ value }) => `${value} tokens (detected)`,
        family: ({ value }) => `≈ ${value} tokens (estimate)`,
        unknown: () => "? context unknown",
        unknownSource: ({ value }) => `${value} tokens (? source)`,
    },
    detectStatus: {
        unauthorized: t("detect401"), unreachable: t("detectNet"),
        not_found: t("detectMissing"), blocked: t("detectBlocked"), failed: t("detectFailed"),
    },
};

const info = formatContextBar(estimatedTokens, preset.context_length, preset.context_source);
applyContextBar(document.getElementById("ctx-bar"), info, labels);
```

> **Un hôte qui garde un helper `t(key, params)`** (cas de ComfyUI-AI-Helper)
> n'a pas à réécrire ses appelants : il garde un mince **adaptateur** qui
> traduit `t` en `labels` (voir `js/aih_context_utils.js` du pack AI-Helper) —
> la logique, elle, n'existe plus qu'ici.

---

## 4. API

### Description (pure)

| Fonction | Rôle |
| --- | --- |
| `CONTEXT_SOURCES` | `["manual","auto","family","unknown"]` |
| `normalizeContextSource(source)` | toute valeur absente/inconnue → `"unknown"` |
| `hasContextLength(value)` | entier strictement positif exploitable (`"64000"` accepté, `0`/`""`/`NaN` refusés) |
| `formatContextCount(value)` | `64000` → `"64 000"` (espace, déterministe) |
| `formatContextBar(tokens, max, source)` | `{tokens, max, source, known, estimated, unknown, ratio}` |
| `contextBarColor(ratio, colors?)` | `> 0.75` danger, `> 0.5` avertissement, sinon neutre ; ratio incalculable → **neutre** |

`CONTEXT_WARN_RATIO` (0.5), `CONTEXT_DANGER_RATIO` (0.75) et `CONTEXT_COLORS`
(`{neutral, warn, danger}`) sont exportés : un hôte peut les surcharger par
`contextBarColor(ratio, {danger: "#f00"})`.

### Textes (libellés injectés)

| Fonction | Rôle |
| --- | --- |
| `contextBarText(info, labels?)` | ligne de la barre |
| `applyContextBar(el, info, labels?, opts?)` | texte + couleur + infobulle + curseur ; `false` si l'élément est absent (jamais d'exception) |
| `contextBadgeSlot(source)` | `"manual" \| "auto" \| "family" \| "unknown"` (l'hôte y associe sa clé) |
| `contextBadgeText(source, labels?)` | libellé court du badge |
| `contextBadgeTitleText(source, labels?)` | infobulle du badge |
| `contextSummaryText(max, source, labels?)` | résumé de liste ; une valeur chiffrée de source **inconnue** est signalée (`(? source)`), jamais assimilée |
| `contextDetectStatusText(status, labels?)` | message d'échec de détection ; `null` pour `"ok"` ; statut inconnu → `failed` |
| `mergeLabels(labels)` | libellés complets (défauts anglais compris) |

Un libellé absent, vide ou qui **lève** retombe sur le défaut anglais : jamais
de `undefined` affiché, jamais une exception qui casse l'affichage.

---

## 5. Choix explicites

- **Les clés de `detectStatus` sont les statuts du serveur** (`unauthorized`,
  `unreachable`, `not_found`, `blocked`, `failed`) : aucune table de conversion
  à maintenir entre les deux côtés.
- **Les libellés sont des fonctions, pas des chaînes** : l'hôte peut passer une
  valeur interpolée (`({value}) => …`) sans que la brique connaisse son format.
- **`applyContextBar` ne touche qu'à `textContent`, `style.color`, `style.cursor`
  et `title`** : aucun HTML injecté, aucune classe, donc aucun thème imposé.
- **Aucune clé i18n dans la brique** : le pack reste seul propriétaire de ses
  traductions (voir l'adaptateur côté hôte).
