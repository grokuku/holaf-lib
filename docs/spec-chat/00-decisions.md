# Socle chat holaf-lib — décisions et périmètre

Statut : **tranché**, implémenté en v0.1.0 (2024).
Périmètre : briques **pures** du socle chat + leurs tests, docs et
entrées de manifeste. **Aucune intégration** dans un hôte à ce stade.
(Mise à jour : la brique `chatmessage` a depuis été **supprimée** — D3 caduque.)

---

## 1. Décisions utilisateur (à appliquer sans rediscuter)

| # | Décision |
| --- | --- |
| D1 | Les **libellés par défaut du code sont en ANGLAIS** (« une bascule multilingue viendra plus tard »). Les libellés restent **injectables** par l'hôte ; **aucune clé i18n interne**. |
| D2 | **Clés de manifeste sans tiret**, par cohérence avec les clés existantes (`imageeditor`, `virtualgrid`) : `chatturn`, `chatmarkdown`. |
| D3 | ~~`reduceMessages` est **conservé** dans l'API publique, même sans utilisateur en v1~~ → **CADUQUE** : la brique `chatmessage` a été **supprimée** (aucun consommateur dans les trois hôtes ; décision utilisateur). |
| D4 | **Documentation en FRANÇAIS** (README + ce dossier) ; seuls les libellés par défaut du code sont en anglais. |
| D5 | **V1 = socle uniquement** : aucune intégration dans Blobby, Pi-Web ou Yuki. |

---

## 2. Conventions du kit (vérifiées sur le dépôt)

- un fichier par brique dans `js/chat/`, fichier **DUAL** : exports ESM nommés +
  `if (typeof window !== "undefined") window.HolafChatXxx = HolafChatXxx;`
  (chargement `<script type="module">` **ou** `import`) ;
- `const VERSION = "0.1.0"` et bloc d'en-tête « Brique <Nom> · version 0.1.0 » ;
- **zéro dépendance runtime**, aucun import croisé entre briques, aucun DOM,
  aucun CSS, aucune clé i18n ;
- tests : `tests/holaf-chat-*.test.js`, Vitest + jsdom déjà configurés
  (`vitest.config.js`), `package.json` a `"type": "module"` et
  `"test": "vitest run"` ;
- `manifest.json` : `{ "name": "holaf-lib", "bricks": { "<clé>": { version, file, category, description } } }`,
  catégorie `logic` pour ces briques pures ;
- README d'usage dans `js/chat/README-<brique>.md` ;
- commentaires de code en français, style des briques existantes (en-tête
  explicatif, invariants, pièges), aucun `console.log`.

---

## 3. Sources de vérité (ne pas réimplémenter ce qui existe)

| Source | Ce qui en est repris |
| --- | --- |
| `ComfyUI-AI-Helper/js/blobby_companion.js` : `_blobbyMarkdownToHtml` (l.1273), `_blobbyEscapeHtml` (l.1151), `_blobbySafeUrl` (l.1162), `_BL_MD`, `_blobbyMdInline`, `_blobbyHeadingStyle` | **parité de rendu** de `HolafChatMarkdown` (styles, tailles, tableaux, emphases, liens) |
| `…/blobby_companion.js` : `_blobbyMakeStreamRenderer` (l.772-826), `_blobbyTurnBegin/End/Abort/Signal` (l.927-972), `_blobbySetActivity` (l.891), `_blobbyEstimateTokens` (l.974), `BL_CHAT_IDLE_TIMEOUT_MS = 45000` | **machine à états** de `HolafChatTurn` (watchdog, abort, libellés, estimation de tokens) |
| `Yuki/public/ui/markdown.js` : `parseBlocks(text, final, from)`, `splitStableBlocks`, `tokenizeInline`, `isSafeLink`, `isSafeImageSrc`, `normalizeUrlInput` | **découpage incrémental** et **jetons inline** de `HolafChatMarkdown` (blocs stabilisés + résidu) |
| `Pi-Web/frontend/src/utils/retry-banner.ts` | `computeRetryModel` (numérotation des reprises, seconde restantes) |
| `Pi-Web/frontend/src/utils/day-separator.ts` | `dayKey`, `groupByDay`, `daySeparatorIndices`, `formatDayLabel` (portage strict) |
| `Pi-Web/frontend/src/utils/activity-label.ts`, `context-usage.ts`, `chat-cache.ts` | vocabulaire d'activité (thinking / generating / tool / routing) et notions de bulle en cours |
| `Pi-Web/frontend/src/types.ts` (`DisplayMessage`, `AssistantBlock`) | forme du modèle de message à **blocs chronologiques** + `kind` d'hôte (référence Pi-Web depuis la suppression de `chatmessage`) |

---

## 4. Répartition des briques du socle

(`chatmessage`, troisième brique d'origine, a été supprimée — D3 caduque.)

```
HolafChatTurn      temps     : machine à états d'un tour (aucune donnée, aucun DOM)
HolafChatMarkdown  texte     : parseur incrémental + rendu HTML STRING (aucune donnée, aucun temps)
```

Aucune ne dépend d'une autre : un hôte peut prendre l'une sans les autres.
Chaînage attendu (hors périmètre v1) :

```js
turn.feed(piece)                        → parser.push(piece)         → blocks
fin de tour                            → parser.flush()             → blocks
message                               → blocks → renderBlocks(...)   → HTML
```

---

## 5. Divergences assumées (et justifiées)

| Divergence | Justification |
| --- | --- |
| `autolink: false` et `images: false` par défaut dans le markdown | Blobby ne les rendait pas ; les activer serait un changement de comportement silencieux pour les hôtes |
| les blocs de code portent `data-copy` / `data-copy-done` / `data-copy-failed` | exigé par la spec (l'hôte branche le bouton et signale `COPY_FAILED_LABEL` en cas d'échec) — Blobby n'avait pas de bouton |
| couleurs par défaut en cascade `var(--holaf-accent, var(--aih-accent, <valeur Blobby>))` | deux niveaux : holaf d'abord (la brique reste maîtresse du thème), puis le thème historique de Blobby, puis la valeur d'origine — rendu identique quand aucune des deux variables n'existe, thémable sinon |
| frontière de mot `_` plus stricte que le regex Blobby sur `_a_b_` | protège `snake_case` / `a_b_c` (règle de Yuki) |
| un tableau collé à un paragraphe (sans ligne vide) est reconnu comme tableau | règle de Yuki : Blobby l'avalait dans le paragraphe (misrendu) ; un tableau correctement séparé est identique dans les deux |
| `abort()` laisse `activityLabel = labels.aborting` (purge par `done`/`fail`/`dispose`) | l'abandon est transitoire : l'hôte doit pouvoir afficher « Aborting… » pendant que le flux se dénoue ; le libellé n'est jamais orphelin |
| `fail()` ne transporte pas code/message dans `TurnState` | l'hôte qui appelle `fail` les connaît ; `TurnState` reste minimal (contrat de la spec) |
| `dispose()` ne notifie pas `onChange` | appelé au démontage d'un composant, où un `setState` serait une faute |

---

## 6. Vérification

```bash
cd holaf-lib && npx vitest run
```

La suite complète doit rester verte (briques existantes incluses).
Chaque brique teste en plus son exposition globale (`window.HolafChatXxx`), ce
qui couvre le chargement en module dans une page.
