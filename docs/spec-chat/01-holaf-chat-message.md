# 01 — HolafChatMessage (spécification normative)

Fichier : `js/chat/holaf-chat-message.js` · version **0.1.0** · catégorie `logic`.
Tests : `tests/holaf-chat-message.test.js`. Doc d'usage : `js/chat/README-holaf-chat-message.md`.

**Objectif** : modèle de message normalisé + opérations pures. Ne fait **aucun**
DOM, aucun markdown, aucune persistance, aucun réseau. N'interprète jamais
`kind`, `meta` ni les blocs non textuels (**passe-plat**).

---

## 1. Surface publique

```js
export const VERSION = "0.1.0";

export const HolafChatMessage = {
    createMessage, normalizeBlock, appendBlock, mergeStreamingDelta, sealStreaming,
    isRenderable, dedupeMessages, insertTop, replaceById, removeById,
    dayKey, groupByDay, daySeparatorIndices, formatDayLabel, reduceMessages,
};
// + window.HolafChatMessage (typeof window !== "undefined")
```

Exports complémentaires (documentation de l'ensemble ouvert) : `TEXTUAL_KINDS`,
`HOST_KINDS`, export `default`.

---

## 2. Modèle

```js
ChatBlock  = { kind: string, text?: string, data?: object }
ChatMessage = {
    id: string,
    clientMsgId: ?string,
    role: string,               // ENSEMBLE OUVERT : 'blobby' et 'action' passent
    kind: ?string,              // hôte : 'action'|'recap'|'compaction'|'subagent_result'
    ts: ?number,                // null / 0 / NaN = NON DATÉ
    blocks: ChatBlock[],        // ordre CHRONOLOGIQUE STRICT, jamais trié
    streaming: boolean,
    stopReason?: ?string,
    errorMessage?: ?string,
    usage?: ?object,
    meta: object,               // sac opaque, JAMAIS lu
}
```

Règles de normalisation :

- `kind` absent, blanc ou non-chaîne → `"text"` ;
- kind **textuel** (`TEXTUAL_KINDS` = `text`, `thinking`) ou kind inconnu **sans
  `data`** → le bloc porte `text` (chaîne ; coercition sinon) ;
- kind **non textuel** (`toolCall`, `toolResult`, `image`, `file`, `ack`, …) →
  le bloc porte `data` (objet ; `{}` si invalide) ;
- `ts` n'est conservé que s'il est un nombre **fini > 0** ;
- `meta` : objet repris tel quel (`{}` sinon) — l'hôte peut y garder ses
  références ;
- `id` : conservé s'il est une chaîne non vide, sinon généré (`cm_…`, unique
  même à la milliseconde).

---

## 3. Contrats

| Fonction | Contrat |
| --- | --- |
| `createMessage(input)` | `role` absent ou non-chaîne → **`TypeError`** (seul cas qui lève). Ne lève **jamais** sur un contenu malformé (blocks, meta, usage). |
| `normalizeBlock(block)` | `null`/`undefined` → `{kind:"text",text:""}` ; chaîne → `{kind:"text",text}` ; tout le reste normalisé comme § 2. |
| `appendBlock(msg, block)` | ajoute en **FIN**, retourne `msg` (mutation assumée du message). |
| `mergeStreamingDelta(msg, delta, opts = {blockKind:"text"})` | concatène au **DERNIER** bloc de ce kind ; sinon `appendBlock`. `delta` non-chaîne ou vide → **même référence** (no-op). Un bloc `data` n'accepte jamais de texte : on ouvre un bloc neuf. |
| `sealStreaming(msg)` | `streaming = false`, retourne `msg`. |
| `isRenderable(msg)` | ≥ 1 bloc avec `text` non blanc **ou** `data` non vide. Ne juge pas `errorMessage`. |
| `dedupeMessages(list)` | **première occurrence gagnante** par `clientMsgId` ; message **sans** `clientMsgId` toujours conservé ; ordre préservé ; **idempotent** ; nouvelle liste, jamais de mutation. |
| `insertTop(list, msg)` | préfixe en index 0, nouvelle liste. |
| `replaceById(list, id, patch)` | position et `id` préservés ; `id` absent → **MÊME référence**. |
| `removeById(list, id)` | retire le message ; inconnu → **MÊME référence**. |
| `dayKey(ts)` | portage strict de Pi-Web `day-separator` : `YYYY-MM-DD` **local** ; `≤ 0` / `NaN` / `±∞` / non-numérique → `null`. |
| `groupByDay(list, opts = {getTs})` | groupes `{key, entries}`. Les non datés forment `key: null` à l'apparition de leur premier élément et **ne déplacent jamais le repère de jour** (en tête de fil → groupe `null` ; ailleurs → groupe du jour courant). |
| `daySeparatorIndices(list, opts)` | portage strict : la **première entrée datée** ouvre, puis **changement de jour** uniquement. Accepte des nombres ou des messages (extracteur `getTs`, défaut `m.ts`). |
| `formatDayLabel(ts, opts = {locale:"en-US"})` | date **complète** capitalisée, sans « Aujourd'hui »/« Hier » : `"Sunday 4 February 2024"` (défaut) / `"Dimanche 4 Février 2024"`. `ts` invalide → `""`. |
| `reduceMessages(events, opts)` | **fold pur**. Événements : `{type:"append",message}` · `{type:"delta",id?,clientMsgId?,text}` · `{type:"seal",id?}` · `{type:"remove",id?}`. Événement inconnu **ignoré**. Delta sans cible **ignoré** (jamais de bulle orpheline). Aucun message non rendable produit, **sauf** un message encore `streaming`. |

`reduceMessages` : options `{ initial?: ChatMessage[], blockKind?: string }`.
`initial` n'est **jamais muté** ; l'id d'un `append` sans id est **déterministe**
(`cm_evt_<index>`) afin que rejouer la même suite depuis le même état initial
produise le même état. `seal` sans id ferme le **dernier** message en streaming ;
`remove` sans id est un no-op.

---

## 4. Invariants

1. l'ordre des blocs n'est **jamais** réordonné ;
2. aucune **liste** reçue n'est mutée (`replaceById` / `removeById` sans
   correspondance renvoient la **même référence**) ;
3. `dedupeMessages`, `reduceMessages` et `daySeparatorIndices` sont **idempotents** ;
4. `mergeStreamingDelta` sans texte renvoie la **même référence** ;
5. un delta sans cible ne crée **aucun** message ;
6. un message n'est produit que s'il est rendable (ou encore `streaming`).

---

## 5. Tests exigés (couverts)

- id unique (1000 créations) ;
- `TypeError` sur `role` manquant / non-chaîne / input `null` ;
- `normalizeBlock` (null, chaîne, kind textuel, kind `data`, kind inconnu) ;
- `mergeStreamingDelta` (création, concaténation, no-op même référence,
  bloc `data` non contaminé) ;
- `dedupeMessages` idempotente, nulls conservés, ordre, aucune mutation ;
- `reduceMessages` : `append → delta → seal`, delta orphelin ignoré, `remove`,
  replay identique, événement inconnu ignoré, `blockKind`, aucun message vide
  non streaming, état initial non muté ;
- `groupByDay` : 3 jours entrelacés, non datés sans déplacer le repère, `ts`
  0/NaN ignorés, `getTs` injectable ;
- `daySeparatorIndices` (cas `day-separator.test.ts` de Pi-Web) ;
- `replaceById` / `insertTop` / `removeById` (position, même référence si
  absent, liste non mutée) ;
- `formatDayLabel` (en-US par défaut, fr-FR, invalide) ;
- exécution **sans DOM** : la source ne référence pas `document`.
