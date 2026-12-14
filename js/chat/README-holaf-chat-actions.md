# HolafChatActions — doc d'usage (brique holaf-lib v0.1.0)

**Actions par message d'un fil de chat — CŒUR PUR + BARRE DOM.** Un seul
fichier (`js/chat/holaf-chat-actions.js`), zéro dépendance, **aucun innerHTML,
aucun réseau**. La brique décide **quelles actions** proposer pour un message et
dans **quel état** (étage 1), et fournit une **barre discrète + menu ancré de
réactions** avec navigation clavier (étage 2). L'hôte garde la propriété du
message, du fil et des effets (citer, réessayer, persister une réaction).

---

## 1. Ce qui est décidé ici

| Décision | Fonction |
| --- | --- |
| quelles actions pour CE message ? | `availableActions(message, opts)` |
| l'action est-elle utilisable ? | `isActionEnabled(actions, id)` / `enabledActionIds(actions)` |
| rôle canonique d'un message | `normalizeRole(message)` |
| texte plat d'un message | `messageText(message)` |
| identifiant stable | `messageId(message)` |
| message en erreur ? | `hasError(message)` |
| définition d'une réaction | `reactionById(id)` / `reactionEmoji` / `reactionName` |
| où placer le menu flottant | `menuPlacement(anchor, size, viewport, margin)` |
| copier le message | `copyMessage(message, {clipboard})` |
| raison lisible d'une désactivation | `reasonText(reason, labels)` |

## 2. `availableActions(message, opts)` — le contrat

`message = { role, id?, text?|content?|parts?, error?, status? }`,
`opts = { turnActive?, allowRetry?, allowQuote?, reactions?, retryRoles? }`.

| Situation | Résultat |
| --- | --- |
| rôle `system` (ou rôle inconnu / vide) | `[]` — une ligne d'état n'est pas de la conversation |
| rôle `user` | `copy`, `quote`, `retry` |
| rôle `assistant` (`blobby`, `bot`, `model` = alias) | `copy`, `quote`, `retry`, `react` |
| texte vide | `copy` et `quote` **retirés** (copier du vide n'a pas de sens) |
| tour **actif** (`turnActive`) | `retry` et `react` **désactivés**, raison `turn_active` |
| pas d'identifiant stable | `retry` et `react` **désactivés**, raison `no_id` |
| message en **erreur** | `retry` **en tête** et proposé quel que soit le rôle (sauf `system`) |
| `allowRetry: false` / `allowQuote: false` / `reactions: false` | action retirée |

Chaque entrée est `{ id, enabled, reason }` — `reason` vaut `null` quand
l'action est utilisable, sinon un **code stable** (`turn_active`, `no_id`) que
l'hôte traduit :

```js
availableActions({ role: "assistant", text: "…", id: "a1" }, { turnActive: true })
// [ {id:"copy",enabled:true,reason:null},
//   {id:"quote",enabled:true,reason:null},
//   {id:"retry",enabled:false,reason:"turn_active"},
//   {id:"react",enabled:false,reason:"turn_active"} ]
```

**Pourquoi une action désactivée plutôt que retirée** : la barre ne doit pas
changer de forme sous le curseur (une action qui disparaît puis revient est
illisible) — même raison que le bouton « Annuler » grisé d'une pastille
d'action (Blobby) ou le « Réessayer » d'une carte d'erreur.

**Ordre** : `ACTION_ORDER` = `["copy","quote","retry","react"]`, sauf message en
erreur où `retry` passe en tête.

## 3. Réactions et menu (repris de Yuki)

`REACTIONS` (15 entrées) et `REACTION_GROUPS` (4 sections : jugement technique,
réaction émotionnelle, humeur, gratitude) sont **verbatim** de Yuki
`public/ui/reactions.js` — mêmes identifiants, mêmes libellés (FR), même
intention documentée. Le catalogue est **injectable** : l'hôte passe le sien
(`createMessageActions({ reactions: [...] })`) s'il veut d'autres libellés.

`menuPlacement(anchor, size, viewport, margin = 8)` est une fonction **PURE** :
le menu s'aligne sur le bord droit du bouton, bascule **au-dessus** quand il n'y
a pas la place en dessous, et reste dans la fenêtre sinon (le côté qui a le plus
de place). Elle ne connaît que des rectangles — testable sans DOM.

## 4. Inclure la brique

```html
<script src="vendor/holaf/holaf-chat-actions.js"></script>
<script>
  const actions = HolafChatActions.availableActions({ role: "assistant", text: "…", id: "a1" });
  const bar = HolafChatActions.createMessageActions({
    actions,
    message: { role: "assistant", text: "…", id: "a1" },
    labels: { copy: "Copier", quote: "Citer", retry: "Réessayer", react: "Réagir" },
    onAction(id, detail) {
      if (id === "quote") composer.insert(detail.text); // texte plat du message
      if (id === "retry") host.retry("a1");
      if (id === "react") host.react("a1", detail.reactionId); // null = retirer
    },
  });
  messageNode.appendChild(bar.element);
</script>
```

En ESM :

```js
import { availableActions, createMessageActions } from "./vendor/holaf/holaf-chat-actions.js";
```

## 5. Barre DOM + menu

```
<div class="holaf-chat-actions" role="group" aria-label="Message actions">   ← element
  <button data-action="copy">Copy</button>
  <button data-action="quote">Quote</button>
  <button data-action="retry" disabled aria-disabled="true" title="A turn is running">Retry</button>
  <button data-action="react" aria-haspopup="menu" aria-expanded="false">React</button>
</div>
```

* **Copie** : faite par la brique (`copyMessage` sur le texte **plat** du
  message — parties `text` recollées, images ignorées), puis
  `onAction("copy", {copied})`. Rien n'est copié si le message n'a pas de texte.
* **Citer / Réessayer** : délégués (`onAction("quote" | "retry", { text })` —
  le texte **plat** est fourni, l'hôte n'a pas à le redériver). La brique
  n'invente pas d'identifiant : c'est pourquoi `retry` exige `message.id`.
* **Réagir** : ouvre un menu **créé au premier ouvert** (aucun nœud au
  chargement), construit depuis le catalogue fourni, avec l'item « retirer »
  (`detail.reactionId === null`) et `aria-current="true"` sur la réaction posée.
  Appelé aussi par `ctrl.openMenu()` ; fermé par Échap (focus rendu au bouton).
* **Clavier** : `Flèche bas/haut`, `Home`, `End` parcourent les items (boucle),
  `Échap` ferme et rend le focus au bouton, `Entrée`/`Espace` activent (boutons
  natifs). Les boutons désactivés sont retirés du parcours (`disabled`).
* **Position** : seule mutation CSSOM = `left`/`top` du menu flottant (aucun
  style inline statique), plus `data-flipped="up|down"` pour un éventuel
  ajustement d'ombre côté hôte.
* **Contrôleur** : `{ element, getMenu(), getActions(), getLabels(),
  setLabels(), setActions(), setMessage(), setReaction(), openMenu(),
  closeMenu(), isOpen(), getElement(), destroy() }`. `destroy()` retire les
  écouteurs, le menu et la barre.

## 6. Libellés (anglais par défaut, aucun i18n)

```js
DEFAULT_LABELS = {
  group: "Message actions", copy: "Copy", quote: "Quote", retry: "Retry",
  react: "React", close: "Close", menu: "Reactions",
  removeReaction: "Remove reaction", copied: "Copied", copyFailed: "Copy failed",
  reason: { turn_active: "A turn is running", no_id: "Unidentified message" },
}
```

Un libellé manquant, vide ou qui lève retombe sur le défaut anglais
(`mergeLabels`). Les `title` des boutons désactivés affichent la **raison**
traduite, jamais un code brut.

## 7. CSS

Feuille scopée `.holaf-chat-actions*`, exposée par `getCss()` et injectée une
seule fois (`ensureCss(doc, nonce)`, idempotent, `nonce` CSP supporté).
`configure({ injectStyles: false })` (ou `injectStyles: false` par barre)
désactive l'injection : l'hôte fournit alors ses classes via `classNames`
(`bar`, `button`, `menu`, `menuItem`, `menuLabel`, `menuSeparator`, `open`,
`disabled`) et son style — la brique ne garde que l'arbre et l'état.

## 8. État d'intégration (assumé)

* **Blobby (ComfyUI-AI-Helper)** : **NON branchée**. Le fil de Blobby est
  persisté en `{role, text: innerHTML}` et **publié au miroir** enfant par
  enfant ; ajouter une barre DANS la bulle changerait l'apparence du fil et le
  HTML publié. La brique est livrée seule ; son branchement demanderait une
  décision produit (barre hors bulle, non publiée) et une retouche du format
  persisté.
* **Pi-Web / Yuki** : non branchées non plus — cette brique est le socle commun,
  leur branchement est un lot séparé.

## 9. Tests

`tests/holaf-chat-actions.test.js` (28 cas) : exposition et libellés, catalogue
de réactions, `normalizeRole` / `messageText` / `messageId` / `hasError`,
`availableActions` (rôles, tour actif, erreur, id stable, options d'hôte),
`menuPlacement` (bords : bascule, clamp horizontal, ni dessus ni dessous,
entrées invalides), copie d'un message (succès, texte vide, presse-papiers en
échec), barre DOM (boutons désactivés, délégation, menu, clavier, catalogue
injecté, `setActions`/`setLabels`, CSS idempotent, `destroy`).

```bash
npx vitest run tests/holaf-chat-actions.test.js
```
