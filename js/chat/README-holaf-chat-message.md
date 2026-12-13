# HolafChatMessage — doc d'usage (brique holaf-lib v0.1.0)

Modèle de **message de chat normalisé** + opérations **pures** : un seul fichier
(`js/chat/holaf-chat-message.js`), zéro dépendance, aucun DOM, aucun markdown,
aucune persistance, aucun réseau.

La brique ne connaît que des objets JavaScript : elle est testable en Node pur
et utilisable côté serveur comme côté navigateur. Elle ne **lit jamais** `kind`,
`meta` ni les blocs non textuels — c'est du **passe-plat** : l'hôte y met ce
qu'il veut, la brique le transporte.

---

## 1. Inclure la brique

**Option A — page sans build (module, pattern du kit) :**

```html
<script type="module" src="vendor/holaf/chat/holaf-chat-message.js"></script>
<script>
    const msg = HolafChatMessage.createMessage({ role: "assistant", blocks: [{ kind: "text", text: "Salut" }] });
</script>
```

**Option B — import ES Module :**

```js
import { HolafChatMessage, createMessage, reduceMessages } from "./vendor/holaf/chat/holaf-chat-message.js";
```

---

## 2. Le modèle

```js
ChatBlock = {
    kind: "text",          // ENSEMBLE OUVERT : text | thinking | toolCall | toolResult
                           // | image | file | ack | … (l'hôte peut en inventer)
    text: "…",             // kinds TEXTUELS (text, thinking)
    // — ou —
    data: { … },           // kinds NON textuels (toolCall, image, …)
}

ChatMessage = {
    id: "cm_…",            // identité de rendu (générée si absente)
    clientMsgId: "u-42",   // identifiant client (dédup optimiste) ou null
    role: "assistant",     // ENSEMBLE OUVERT : user | assistant | blobby | action | …
    kind: null,            // kind d'HÔTE : action | recap | compaction | subagent_result
    ts: 1717000000000,     // ms, ou null si non daté (null / 0 / NaN / ±∞)
    blocks: [ … ],         // ordre CHRONOLOGIQUE STRICT — jamais trié, jamais réordonné
    streaming: false,      // tour encore ouvert
    stopReason: null,      // raison d'arrêt du provider
    errorMessage: null,    // message d'erreur affichable
    usage: null,           // objet d'usage (tokens…), jamais lu
    meta: {},              // SAC OPAQUE de l'hôte, jamais lu
}
```

**Aucun libellé, aucune clé i18n** : la brique ne produit de texte que via
`formatDayLabel`, qui prend une `locale` BCP-47 (`en-US` par défaut).

---

## 3. API

| Fonction | Rôle |
| --- | --- |
| `createMessage(input)` | normalise ; **`TypeError` si `role` manque** (seul cas qui lève) |
| `normalizeBlock(block)` | un bloc exploitable ; `null`/`undefined` → `{kind:"text",text:""}` |
| `appendBlock(msg, block)` | ajoute en **FIN**, retourne `msg` |
| `mergeStreamingDelta(msg, delta, {blockKind})` | concatène au **dernier** bloc du kind ; delta vide → **même référence** |
| `sealStreaming(msg)` | `streaming = false` |
| `isRenderable(msg)` | ≥ 1 bloc avec texte non blanc ou `data` non vide |
| `dedupeMessages(list)` | première occurrence gagnante par `clientMsgId` ; sans clé → toujours conservé |
| `insertTop(list, msg)` | préfixe en index 0 |
| `replaceById(list, id, patch)` | position préservée ; id absent → **même référence** |
| `removeById(list, id)` | retire ; inconnu → **même référence** |
| `dayKey(ts)` | `YYYY-MM-DD` **local**, ou `null` |
| `groupByDay(list, {getTs})` | groupes `{key, entries}` |
| `daySeparatorIndices(list, {getTs})` | indices qui ouvrent une journée |
| `formatDayLabel(ts, {locale})` | `"Sunday 4 February 2024"` / `"Dimanche 4 Février 2024"` |
| `reduceMessages(events, {initial, blockKind})` | fold pur d'événements de chat |

### Invariants

- l'ordre des blocs n'est **jamais** modifié ; aucune **liste** reçue n'est mutée ;
- `dedupeMessages`, `reduceMessages` et `daySeparatorIndices` sont **idempotents** ;
- `reduceMessages` ne produit **aucun message non rendable** (sauf un message
  encore `streaming`, dont les blocs arrivent par deltas) ;
- un delta **sans cible** est ignoré : jamais de bulle orpheline.

---

## 4. Réduire un flux de chat

```js
import { HolafChatMessage } from "./vendor/holaf/chat/holaf-chat-message.js";

const { reduceMessages } = HolafChatMessage;

const events = [
    { type: "append", message: { id: "u1", clientMsgId: "c1", role: "user",
        blocks: [{ kind: "text", text: "Bonjour" }] } },
    { type: "append", message: { id: "a1", role: "assistant", streaming: true,
        blocks: [{ kind: "text", text: "" }] } },
    { type: "delta", id: "a1", text: "Salut" },
    { type: "delta", id: "a1", text: " !" },
    { type: "seal", id: "a1" },
];

const messages = reduceMessages(events);
// [ { id:"u1", … }, { id:"a1", streaming:false, blocks:[{kind:"text",text:"Salut !"}] } ]

// Rejouer depuis un état initial (historique déjà chargé) — l'initial n'est pas muté :
const replayed = reduceMessages(
    [{ type: "delta", clientMsgId: "c1", text: " (édité)" }],
    { initial: messages },
);
```

Événements acceptés : `append` / `delta` / `seal` / `remove`. Un événement
inconnu est ignoré, un événement malformé aussi : `reduceMessages` **ne lève
jamais**.

`seal` sans `id` ferme le **dernier** message encore en streaming. `remove`
sans `id` est un no-op (on ne devine pas ce que l'hôte veut supprimer).

---

## 5. Journées du fil

Portage strict de `Pi-Web/frontend/src/utils/day-separator.ts` :

```js
groupByDay(messages);            // [{ key: "2024-02-04", entries: [...] }, …]
daySeparatorIndices(messages);   // [0, 7, 12] → indices qui ouvrent une journée
formatDayLabel(ts);              // "Sunday 4 February 2024"
formatDayLabel(ts, { locale: "fr-FR" }); // "Dimanche 4 Février 2024"
```

Règles :

- `ts <= 0`, `NaN`, `±∞`, non-numérique = **pas d'horodatage** (sentinelle
  historique du fil : un message sans date n'est pas « de 1970 ») ;
- la journée est **locale** ; la clé `YYYY-MM-DD` est purement interne ;
- une entrée **non datée** n'ouvre jamais de séparateur et **ne déplace jamais
  le repère de jour** : en tête de fil elle forme un groupe `key: null`, ailleurs
  elle rejoint le groupe du jour courant ;
- le libellé est **toujours** la date complète (pas d'« Aujourd'hui »/« Hier »),
  jour de la semaine et mois capitalisés, sans virgule.

---

## 6. Ce que la brique ne fait pas (volontairement)

- aucun rendu (pas de markdown : voir `HolafChatMarkdown`) ;
- aucune gestion du tour (pas de timers, pas de retry : voir `HolafChatTurn`) ;
- aucune persistance, aucun réseau, aucun tri de liste ;
- aucune interprétation de `kind`, `meta`, `usage`, `stopReason`.
