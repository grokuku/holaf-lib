# HolafChatToolChip — doc d'usage (brique holaf-lib v0.2.0)

**Pastilles d'outils d'un fil de chat — CŒUR PUR + STRUCTURE DOM.** Un seul
fichier (`js/chat/holaf-chat-toolchip.js`), zéro dépendance, **aucun CSS,
aucun réseau, aucun innerHTML** : la brique décide de ce qu'une pastille
*affiche* (partie 1) et de la **structure de son arbre** + de son **état
replié/déplié** (partie 2, ajoutée en 0.2.0). L'hôte garde la propriété de son
élément (couleurs, dataset, classes de conteneur) et de ses données.

---

## 1. Ce qui est décidé ici

| Décision | Fonction |
| --- | --- |
| fusionner deux appels consécutifs ? | `canMerge(prev, next)` |
| compteur du groupe fusionné | `mergeCalls(prev, next)` → `count` additionné |
| réduire une séquence en pastilles | `groupToolCalls(entries)` |
| texte de la pastille | `chipText(label, count, labels)` |
| libellé court d'un outil | `shortToolLabel(name, table)` |
| nettoyer un libellé historisé | `rawLabel(saved)` |
| arguments lisibles + troncature | `argsText`, `clipArgs` |
| troncature d'un détail de résultat | `clipDetail` |

Règles de **coupure** du regroupement (contrat) :

1. un libellé **différent** coupe le groupe ;
2. une entrée **non-action** (`null`, `undefined`, `""`, `{label: ""}`) coupe le
   groupe — un message du fil s'intercale : la même action qui réapparaît
   **plus tard** repart sur une **nouvelle** pastille (jamais de total agrégé à
   distance) ;
3. une pastille portant un **undo** (`undo`, `undoId`, `undoRestored`) ne
   fusionne **jamais** — chaque mutation reste annulable séparément.

## 2. Texte de la pastille (contrat figé)

```
chipText("read_file", 1) === "⚡ read_file"
chipText("read_file", 3) === "⚡ read_file ×3"
```

Le compteur n'apparaît qu'à partir de **2** appels. Le libellé est rendu
**tel quel** (jamais préfixé deux fois : `rawLabel` retire un `⚡`/`×N` hérité
d'un historique plus ancien).

## 3. Inclure la brique

```html
<script type="module" src="vendor/holaf/holaf-chat-toolchip.js"></script>
<script>
  // global (script classique) : window.HolafChatToolChip
  const texts = HolafChatToolChip.groupToolCalls([
    { label: "read_file" }, { label: "read_file" },
  ]).map(g => HolafChatToolChip.chipText(g.label, g.count));
  // ["⚡ read_file ×2"]
</script>
```

En ESM :

```js
import HolafChatToolChip from "./vendor/holaf/holaf-chat-toolchip.js";
```

## 4. Libellés injectés (anglais par défaut)

```js
HolafChatToolChip.chipText("run", 2, {
  actionCount: ({ label, count }) => `${label} ×${count}`,
  noArgs: "aucun argument",
  truncated: "… (tronqué pour l'affichage)",
});
```

Un libellé absent, vide ou qui **lève** retombe sur le défaut anglais. Aucune
clé i18n n'est connue de la brique.

## 5. Troncature

```js
clipArgs(args, 2000, labels) // objet/chaîne JSON → JSON indenté, puis tronqué
clipDetail(res, 8000, labels) // texte brut, puis tronqué
clipText(text, max, labels)   // troncature seule (max ≤ 0 → DEFAULT_CLIP_MAX)
```

Le texte rendu ne dépasse jamais `max`, suivi du suffixe `"\n" + labels.truncated`.

## 6. Partie DOM (0.2.0) — la structure de la pastille

```
<div class="…">                          ← element : créé par l'hôte
  <span class="<icon>"></span>           ← VIDE + aria-hidden="true"
  <span class="<label>">⚡ read ×2</span>
  [<div class="<detail>">…</div>]         ← créé au PREMIER dépliage seulement
  [<button>Undo</button>]                 ← extraButton, appartient à l'hôte
</div>
```

Le `textContent` de la pastille reste **exactement** `chipText(...)` (le span
d'icône est vide, le glyphe ⚡ vient du CSS) : contrat des hôtes qui le testent.

| Besoin | Fonction |
| --- | --- |
| créer une pastille complète | `createToolChip(opts)` → contrôleur |
| câbler une pastille d'hôte | `wireToolChip(el, opts)` → contrôleur |
| libellé + compteur ×N (sur place) | `applyChipLabel(el, label, count, opts)` |
| fusion ×N d'un appel identique | `applyChipMerged(el, label, count)` |
| poser / lire l'état de pliage | `setChipExpanded`, `isChipExpanded`, `toggleToolChip` |
| bloc de détail (texte sûr) | `fillChipDetail(el, text, {replace})` |
| garantir icône + libellé | `ensureChipParts(el, {classNames})` |

```js
const chip = HolafChatToolChip.createToolChip({
  className: "my-msg",
  dataset: { role: "action" },
  style: { fontSize: "11px" },
  call: { label: "read_file", count: 2, shortSource: "read_file" },
  labels: { actionCount: (p) => p.label + " ×" + p.count, shortLabel: { read_file: "read" } },
  classNames: { icon: "my-icon", label: "my-label", detail: "my-detail" },
  extraButton: () => myUndoButton(),          // optionnel, reste à l'hôte
  onDetail: (el) => "Arguments\n{}\n\nResult\nok", // appelé au 1ᵉʳ dépliage
});
chip.setCount(3);        // « ⚡ read_file ×3 », aucun nœud recréé
chip.setExpanded(true);  // détail construit une fois, data-expanded="1"
```

Comportements **portés par la brique** (contrats des hôtes) :

* replié par défaut (`aria-expanded="false"`, styles compacts via
  `collapsedStyle` par défaut `{padding:"3px 6px", lineHeight:"1"}`) ;
* **simple clic = bascule**, y compris quand la cible est un ENFANT (le span
  d'icône est la cible réelle) ;
* double-clic réel (deux `click` + `dblclick`) ne re-bascule pas une 3ᵉ fois ;
  un `dblclick` synthétique seul reste traité ;
* clavier **Entrée / Espace** (role=`button`, tabindex=`0`) ;
* les contrôles **imbriqués de l'hôte** (bouton « Annuler ») gardent leurs
  clics et leur clavier ;
* `data-action-label` (libellé BRUT), `data-short` (résumé replié),
  `data-action-count` (seulement ≥ 2), `data-expanded`, `aria-label`.

Aucune classe d'hôte n'est imposée : `classNames` (`icon`/`label`/`detail`) est
injecté, les défauts sont neutres (`holaf-tool-chip__*`). Le bloc de détail est
rempli en `textContent` — une sortie d'outil hostile reste du TEXTE.

## 7. Hors périmètre (assumé)

Aucun style visuel (aucune feuille, `getCss` n'existe pas ici), aucune
persistance, aucune donnée métier : les arguments/résultat, les libellés
i18n, le bouton « Annuler » et l'apparence restent à l'hôte. La brique ne
connaît que l'arbre de la pastille et son état de pliage.
