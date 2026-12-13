# HolafChatStatusLine — doc d'usage (brique holaf-lib v0.1.0)

**Barre d'activité d'un fil de chat** : points animés + libellé live
(`role="status"`) + **slot compteur** libre à droite. Un fichier
(`js/chat/holaf-chat-statusline.js`), zéro dépendance, aucun réseau.

Ce que la brique ajoute à `chat-turn` : les libellés **PARAMÉTRÉS**
(`analysing{turn}`, `executing{count}`, `toolRunning{name}`). `chat-turn` ne
connaît que des phases ; la barre, elle, sait rendre un tour d'outils et un
compteur.

---

## 1. Deux invariants portés par la brique

1. **La barre n'est jamais masquée par la brique** : `applyStatusLine` ne touche
   **pas** `style.display`, il bascule seulement la classe `.on` (points +
   libellé). Un hôte qui garde le compteur lisible au repos n'a rien à faire.
2. **Rendu dédoublonné par texte** : un hôte qui pousse un libellé à chaque
   jeton (`thinking` puis `generating` rendent le même texte) ne réécrit ni le
   nœud ni l'ARIA. `applyStatusLine` renvoie `true` **seulement** si le DOM a
   changé — pratique pour conditionner une republication (fenêtre déportée,
   `postMessage`).

## 2. Utilisation (barre créée par la brique)

```js
import HolafChatStatusLine from "./vendor/holaf/holaf-chat-statusline.js";

const bar = HolafChatStatusLine.createStatusLine({ mount: bodyWrapper, counter: ctxBar });
bar.set("thinking");                     // « Thinking… »
bar.set("executing", { count: 3 });      // « Executing 3 command(s)… »
bar.set("toolRunning", { name: "read" });// « Running tool read… »
bar.clear();                             // repos : points + libellé masqués
bar.destroy();
```

## 3. Utilisation (l'hôte possède déjà sa barre et son CSS)

```js
const changed = HolafChatStatusLine.applyStatusLine(el, "Thinking…", {
  classNames: { label: "blobby-activity-label" }, // sinon [role="status"]
  activeClass: "on",
});
if (changed) republish();
```

`createStatusLine({ classNames })` accepte les mêmes surcharges : l'hôte qui a
son propre style n'injecte pas la feuille (`injectStyles: false`,
`configure({ injectStyles })`) et n'utilise que la structure + l'ARIA.

## 4. Libellés (anglais par défaut, injectables)

```js
HolafChatStatusLine.activityText("executing", { count: 2 }, {
  executing: ({ count }) => `⚡ Exécution de ${count} commande(s)…`,
  thinking: "🤔 Réflexion…",
});
```

Clés reconnues (`ACTIVITY_KEYS`) : `thinking`, `analysing`, `generating`,
`executing`, `toolRunning`, `aborting`. Clé inconnue → `""` (l'hôte efface la
barre), jamais la clé brute ni `String(fn)`. Un libellé qui lève retombe sur le
défaut anglais.

`sendButtonState(active, labels)` rend l'état du bouton d'envoi
(`{glyph, title, danger}`) : `➤` au repos, `⏹ Stop` pendant un tour.

## 5. CSS

`getCss()` expose la feuille scopée `.holaf-chat-statusline*` (variables
`--holaf-chat-statusline-*`, `prefers-reduced-motion` respecté).
`ensureCss(doc, nonce)` l'injecte **une seule fois** (idempotent, nonce CSP).

## 6. Hors périmètre

Aucune machine à états (c'est `chat-turn`), aucun compteur de tokens (l'hôte
fournit l'élément dans le slot), aucune publication de fenêtre déportée.
