# Famille de briques CHAT — vue d'ensemble

**Statut :** document de référence de la famille (11 briques, versions 0.1.0 sauf
`toolchip` 0.2.0), état vérifié sur le code de ce dépôt et sur les manifestes
locaux des trois hôtes **le 14/12**.
**Sources de vérité :** `manifest.json`, `js/chat/*.js`, `js/chat/README-*.md`,
`docs/spec-chat/00-decisions.md`, manifestes locaux des hôtes
(`ComfyUI-AI-Helper/js/vendor/holaf/holaf-manifest.json`,
`Yuki/public/ui/vendor/holaf/holaf-manifest.json`,
`Pi-Web/frontend/src/vendor/holaf/holaf-manifest.json`).

Ce document ne remplace pas les README par brique (API détaillée) : il répond à
« quelle brique existe, laquelle fait quoi, qui l'utilise, qu'est-ce qui reste ».

---

## 1. But de la famille

Un **socle de briques pour tout ce qui touche au chat**, partagé par les
interfaces de l'écosystème (Pi-Web, Yuki, Blobby/ComfyUI-AI-Helper) sans imposer
d'identité visuelle : aucune brique ne pose de thème, aucune ne connaît de clé
i18n, toutes acceptent des libellés injectés et des classes injectées.

Découpage, qui explique pourquoi il y a deux sortes de briques :

| Couche | Contenu | Qui en profite |
| --- | --- | --- |
| **Logique partagée par tous** | modèle de message, machine à états du tour, markdown, fenêtre de contexte, erreurs (`logic`) | tous les hôtes, y compris ceux qui rendent en React (Pi-Web) : aucune de ces briques ne touche au DOM |
| **DOM partagé entre hôtes vanilla** | fil (scroll), pastilles d'outils, barre d'activité, composer, blocs non textuels, liste de discussions (`component`) | les hôtes qui pilotent le DOM directement (Blobby, Yuki) |
| **Rendu propre à l'hôte** | composants, styles, mise en page, i18n | jamais dans la brique : React garde son rendu, Blobby garde sa feuille historique, Yuki garde `styles.css` |

Conséquence pratique : un hôte React peut consommer toute la couche `logic`
(zéro DOM) sans adopter une seule brique `component`. C'est exactement ce que
Pi-Web fait aujourd'hui : elle consomme le **cœur pur** de `toolchip`
(`canMerge`/`mergeCalls`/`shortToolLabel`) depuis
`frontend/src/utils/tool-call-groups.ts` et n'adopte aucune brique `component`
(voir §4 bis pour les refus assumés).

Chaînage attendu à l'exécution (aucune brique n'en importe une autre, c'est
l'hôte qui les relie) :

```
chatturn.feed(piece) → chatmarkdown.push(piece) → blocs → renderBlocks() → HTML
chatturn.getState()  → statusline.set(phase) / composer.setBusy(active)
erreur d'hôte        → error.renderErrorCard()  → HTML de carte + délégation hôte
pièces jointes      → chatblock.createImageBlock / createFileBlock
```

---

## 2. Les 11 briques

Clé de manifeste, fichier, version, catégorie : repris de `manifest.json`
(vérifié identique aux constantes `VERSION` des fichiers). **Dépendances :
aucune pour les 11** — zéro import, zéro `require` (vérifié sur `js/chat/*.js`).

| Clé manifest | Fichier | Ver. | Cat. | Rôle en une phrase | Ne fait pas |
| --- | --- | --- | --- | --- | --- |
| `chatturn` | `js/chat/holaf-chat-turn.js` | 0.1.0 | logic | Machine à états d'**un** tour (`idle/streaming/stalled/retrying/aborted/error/settled`), `AbortController`, watchdog d'inactivité, phases, libellé « Retry 2/4 », `computeRetryModel`, `estimateTokens`. | Ne connaît aucun message, aucun `fetch`, aucun DOM ; ne décide pas de réessayer. |
| `chatmarkdown` | `js/chat/holaf-chat-markdown.js` | 0.1.0 | logic | Parseur markdown **incrémental** (`createBlockParser().push()` / `flush()`) + rendu HTML **string** sûr, en parité de rendu avec Blobby. | Aucun `document`, aucune feuille (styles inline), aucune coloration syntaxique, pas de listes imbriquées, pas de HTML brut ; `autolink` et `images` désactivés par défaut. |
| `chatscroll` | `js/chat/holaf-chat-scroll.js` | 0.1.0 | component | Épinglage du bas d'un fil + bouton « aller en bas » ; décision pure de décrochage (`growth`/`scroll`/`intent`) et contrôleur DOM. | Ne connaît ni messages ni transport ; ne décroche jamais sur une croissance de contenu, seulement sur un geste utilisateur prouvé. |
| `chatcontextbar` | `js/chat/holaf-chat-contextbar.js` | 0.1.0 | logic | Fenêtre de contexte : normalisation de source (`manual/auto/family/unknown`), formatage barre/badges/résumés, couleur par seuil (50 %/75 %), messages d'échec de détection. | Ne mesure **jamais** les tokens (l'hôte les fournit), aucun réseau, aucun CSS, **aucun chiffre inventé** (fenêtre inconnue rendue « ? »). |
| `chatdiscussions` | `js/chat/holaf-discussions.js` | 0.1.0 | component | Index **local** de discussions (créer/renommer sans doublon/épingler/supprimer/rétention bornée) + liste DOM instanciable (menu contextuel, clavier, CSS scopé). | Aucune persistance (l'hôte sérialise), aucun titre génératif (`deriveTitle` = 1er message tronqué), aucun message, aucun serveur. |
| `toolchip` | `js/chat/holaf-chat-toolchip.js` | 0.2.0 | component | Pastilles d'appels d'outils : cœur pur (fusion d'appels identiques **consécutifs**, `⚡ libellé ×N`, troncature) **et** depuis 0.2.0 l'arbre interne de la pastille + son état replié/déplié (`createToolChip`/`wireToolChip`). | Aucune feuille de style (`getCss` n'existe pas), aucun `innerHTML`, aucune donnée métier : arguments, résultat, bouton « Annuler » et apparence restent à l'hôte. |
| `statusline` | `js/chat/holaf-chat-statusline.js` | 0.1.0 | component | Barre d'activité : points animés + libellé live (`role=status`) + slot compteur libre, libellés **paramétrés** (`executing{count}`, `toolRunning{name}`) et `sendButtonState`. | Aucune machine à états, aucun compteur de tokens, aucune publication de fenêtre ; ne masque jamais la barre (`style.display` intouché) ; **n'injecte pas sa feuille** (voir §5). |
| `error` | `js/chat/holaf-chat-error.js` | 0.1.0 | logic | Erreurs de chat : codes canoniques (`stream_idle`, `stream_network`, `http_error`, `llm_error`, `turn_aborted`, `unknown`) + alias, description typée (`describeError`), carte en HTML string **entièrement échappée**. | Aucun DOM requis, **aucun écouteur posé** ; bouton d'action inactif par défaut ; ne décide pas de la reprise (verdict `retryable` seulement). |
| `chatcomposer` | `js/chat/holaf-chat-composer.js` | 0.1.0 | component | Zone de saisie : textarea auto-redimensionnée, bouton unique ➤/⏹, tray de pièces jointes (statut uploading/done/error, plafonds) + contrat clavier pur `resolveSubmitKey` (Entrée/Maj+Entrée/IME/AltGr). | Ne transporte **rien** (sans `uploadFile`, la sélection reste locale), n'envoie aucun message, n'affiche aucune bulle ; aucune clé i18n. |
| `chatactions` | `js/chat/holaf-chat-actions.js` | 0.1.0 | component | Actions par message : cœur pur `availableActions(message, opts)` → `{id, enabled, reason}` (rôle, tour actif, erreur, identifiant stable), réactions et `menuPlacement` **repris de Yuki**, barre DOM + menu ancré (clavier complet), `copyMessage`. | Aucun effet métier : citer/réessayer/réagir sont **délégués** (`onAction`) ; aucune classe imposée, CSS scopé désactivable ; **aucune action inventée** (sans identifiant, `retry`/`react` sont désactivés avec raison). |
| `chatblock` | `js/chat/holaf-chat-block.js` | 0.1.0 | component | Blocs non textuels : `createImageBlock`, `createFileBlock`, `createAckBlock`, `createScreenshotBlock` + `categorizeAttachment`/`formatBytes`. | Aucune **visionneuse** (l'hôte branche `onOpen`), aucun téléchargement réel, aucun upload, aucun `innerHTML` (tout en `textContent`). |

Remarques transverses vérifiées :

- **Nommage des clés incohérent** : 7 clés portent le préfixe `chat`
  (`chatturn`, `chatmarkdown`, `chatscroll`, `chatcontextbar`,
  `chatdiscussions`, `chatcomposer`, `chatblock`), 3 n'en ont pas (`toolchip`,
  `statusline`, `error`) alors que leurs fichiers sont bien dans `js/chat/`.
  Aucune clé ne contient de tiret (règle D2 de `docs/spec-chat/00-decisions.md`).
- **Noms globaux** (exposition `<script>` classique, gardée par
  `typeof window !== "undefined"`) : `HolafChatTurn`,
  `HolafChatMarkdown`, `HolafChatScroll`, `HolafChatContextBar`,
  **`HolafDiscussions`** (seule sans préfixe `Chat`), `HolafChatToolChip`,
  `HolafChatStatusLine`, `HolafChatError`, `HolafChatComposer`,
  `HolafChatBlock`.
- **Feuille de style** : 4 briques en injectent une (`chatscroll`,
  `chatdiscussions`, `chatcomposer`, `chatblock`, toutes avec `injectStyles` +
  `nonce`) ; 2 n'exposent que `getCss()`/`ensureCss()` à l'appel de l'hôte
  (`statusline`, `error`) ; 4 n'ont aucune feuille (`chatturn`,
  `chatmarkdown` — styles inline —, `chatcontextbar`, `toolchip`).
- **Tests** : une suite Vitest par brique dans `tests/holaf-chat-*.test.js` (et
  `tests/holaf-discussions.test.js` pour `chatdiscussions`) — soit 10 suites
  unitaires, aucune intégration croisée (voir §5).

---

## 2 bis. Nouveautés intégrées (état du 14/12)

Trois fonctions sont désormais **en service chez plus d'un hôte** — elles ne
relèvent plus du « prévu » :

| Fonction | Où elle est intégrée | Où elle vit |
| --- | --- | --- |
| **Appels d'outils groupés `×N`** | **les trois chats** : Blobby (`js/blobby_companion.js`, en flux), Yuki (`public/ui/tool-chip.js`, en flux), Pi-Web (`frontend/src/utils/tool-call-groups.ts`, au rendu) | `toolchip` 0.2.0 (cœur `canMerge`/`mergeCalls` + `applyChipMerged`) |
| **Carte d'erreur typée** | Blobby (`renderErrorCard`) et Yuki (`error-card.js`, décision `describeError` + DOM maison) — **pas** Pi-Web (refus, §4 bis) | `error` 0.1.0 |
| **Relance d'un tour** | Blobby (bouton de la carte, panneau) et Yuki (`retryLastTurn` → `navigateTree`) ; Pi-Web a son propre retry React (`RetryBanner` + `ProviderErrorCard`, hors brique) | hôte (D12) + `error` pour `retryable` |

**Post-snapshot (ce lot)** : la brique **`chatactions` 0.1.0** entre dans la
famille, et la brique **`chatmessage` 0.1.0** en est **supprimée** (décision
utilisateur : aucun consommateur dans les trois hôtes ; son modèle de référence
vit dans Pi-Web `DisplayMessage`/`day-separator`). Les compteurs « 11 » du
relevé du 14/12 (matrice d'adoption, ratios par hôte, nombre de suites de
tests) ne sont **pas** réécrits. `chatactions` n'est adoptée par **aucun**
hôte à ce jour — Blobby ne peut pas l'afficher dans le fil sans changer le HTML
publié au miroir (persistance `{role, text: innerHTML}`), donc elle est livrée
seule, en réserve.

**Décision d'architecture à retenir** : la relance de Yuki **ne renvoie pas** le
message — elle revient en arrière par l'API publique du SDK
(`session.navigateTree`) puis rejoue le **texte stocké**. Renvoyer un `message`
aurait dupliqué l'entrée utilisateur dans le transcript et dans le JSONL de
session (donc dans le contexte du modèle) et, pendant un tour, aurait été
injecté comme consigne. Détail : D14.

---

## 3. Matrice d'adoption

Base factuelle : manifestes locaux des trois hôtes (relus le **14/12**) et
usage réel dans le code de chaque hôte.

| Brique | Pi-Web | Yuki | Blobby (ComfyUI-AI-Helper) |
| --- | --- | --- | --- |
| `chatturn` | non | non | **oui** — `js/blobby_companion.js` (cycle de vie du tour, `autoAbortOnIdle: false`) |
| `chatmarkdown` | non — **refusé** (§4 bis : React garde son rendu markdown, mieux testé) | non (garde `public/ui/markdown.js`) | **oui** — `js/blobby_companion.js` (rendu des bulles) |
| `chatscroll` | non (garde `frontend/src/utils/chat-scroll.ts`) | non (garde `public/ui/scroll-button.js`) | **oui** — `js/blobby_companion.js` |
| `chatcontextbar` | non (garde `frontend/src/utils/context-usage.ts`) | non | **oui** — via l'adaptateur `js/aih_context_utils.js` (traduit `t()` en `labels`), appelé par `blobby_companion.js` et `aih_menu.js` |
| `chatdiscussions` | non | non (garde `public/ui/sessions-panel.js`) | **oui** — `js/blobby_companion.js` |
| `toolchip` | **oui, cœur pur** — `canMerge`/`mergeCalls`/`shortToolLabel` via `frontend/src/utils/tool-call-groups.ts` : regroupement des appels identiques consécutifs **au rendu** (`×N`), le réducteur et la forme des `DisplayMessage` restent intacts ; DOM **refusé** (§4 bis) | **oui** — `public/ui/tool-chip.js` : cœur **et** mode **DOM 0.2.0** (`createToolChip`, `canMerge`/`mergeCalls`/`applyChipMerged` pour le `×N` en flux), classes et styles de Yuki, `collapsedStyle`/`expandedStyle` vides | **oui** — `js/blobby_companion.js` (mode DOM + `applyChipMerged`) |
| `statusline` | non (refusé, §4 bis) | non | **oui** — `createStatusLine` + `applyStatusLine`, `injectStyles: false`, classes `blobby-activity-*` |
| `error` | **non — refus DOCUMENTÉ** (§4 bis : `frontend/src/utils/llm-errors.ts` classifie le texte brut du fournisseur) | **oui** — `public/ui/error-card.js` : `describeError` de la brique pour la décision (code, `kind`, `retryable`), arbre DOM et libellés **français** de Yuki ; `renderErrorCard` (HTML string) non utilisé, `innerHTML` interdit | **oui** — carte `renderErrorCard` + délégation hôte sur `data-blobby-error-action` |
| `chatcomposer` | non — **refusé** (§4 bis : le composer React est un contrat clavier/IME testé) | non | **oui** — `attachments: true`, `injectStyles: false`, `uploadFile` local |
| `chatblock` | non — **refusé** (§4 bis : React rend ses propres blocs) | non (garde `file-block.js`, `image-block.js`, `screenshot-block.js`, `ack-block.js`) | **oui** — `createImageBlock` + `createFileBlock` (ni `ack`, ni `screenshot`) |

Versions vendorisées de la famille (comptées dans les manifestes locaux le 14/12) :

| Hôte | Briques vendorisées (total) | Dont famille chat | Versions |
| --- | --- | --- | --- |
| Blobby (`ComfyUI-AI-Helper/js/vendor/holaf/`, fichiers à plat) | **22** | **10 / 11** (toutes sauf `chatmessage`, depuis supprimée de la bibliothèque) | conformes au manifeste central, `toolchip` 0.2.0 inclus |
| Yuki (`public/ui/vendor/holaf/`) | **6** (`fetch`, `modal`, `tokens`, `icons`, `toolchip`, `error`) | **2 / 11** (`toolchip`, `error`) | `toolchip` 0.2.0, `error` 0.1.0 |
| Pi-Web (`frontend/src/vendor/holaf/`) | **6** (`viewport`, `toast`, `icons`, `tokens`, `charts`, `toolchip`) | **1 / 11** (`toolchip`, cœur pur) | `toolchip` 0.2.0 |

Lecture de la matrice :

- **Blobby reste le seul consommateur des briques `component`** au sens large :
  10 des 11 briques, toutes à la version courante — c'est le banc d'essai réel
  de la famille (composer, blocs, statusline, discussions, scroll).
- **Yuki a adopté les deux briques qui remplacent une logique maison** :
  `toolchip` (pastilles + `×N`, cœur et DOM) et `error` (carte d'erreur typée,
  consommée par sa **décision** et non par son HTML). Le `×N` y est calculé en
  flux, alors que Pi-Web le calcule au rendu : même brique, deux branchements.
- **Pi-Web consomme la famille par le cœur uniquement** : `toolchip` (règles de
  fusion et libellé court) sans en instancier la pastille. Elle est aussi la
  **source** de plusieurs logiques portées dans les briques
  (`retry-banner.ts` → `chatturn`, `activity-label.ts`, `context-usage.ts`, `chat-scroll.ts`) et garde ses
  utilitaires maison + leurs tests : les autres briques ont été **évaluées puis
  refusées** (§4 bis), pas oubliées.
- Hors famille chat, Pi-Web et Yuki restent en retard sur d'autres briques
  (Yuki : `fetch` 0.2.0, `modal` 0.7.0, `icons` 0.1.6) ; ce point concerne le
  rattrapage de vendor, pas ce document.

---

## 4. Décisions actées

Reprises de `docs/spec-chat/00-decisions.md` (D1-D5) et complétées par les
décisions prises depuis, constatées dans le code et les hôtes.

| # | Décision | Portée |
| --- | --- | --- |
| D1 | **Les libellés par défaut du code sont en ANGLAIS**, injectables par l'hôte ; **aucune clé i18n n'entre dans une brique**. Un libellé absent, vide ou qui lève retombe sur l'anglais. | les 11 briques |
| D2 | **Clés de manifeste sans tiret** (`chatturn`, `toolchip`…). | manifeste |
| D3 | ~~**`reduceMessages` reste dans l'API publique** même sans consommateur~~ → **CADUQUE** : la brique `chatmessage` a été supprimée (aucun consommateur dans les trois hôtes). | `chatmessage` (supprimée) |
| D4 | **Documentation en français** (README + `docs/`) ; seuls les libellés par défaut du code sont en anglais. | dépôt |
| D5 | ~~V1 = socle uniquement, aucune intégration dans un hôte~~ → **CADUQUE** : Blobby consomme 10 des 11 briques. | historique |
| D6 | ~~**`chatmessage` reste en RÉSERVE, sans consommateur**~~ → **CADUQUE** : la brique `chatmessage` a été **supprimée** (décision utilisateur ; confirmé sans consommateur chez Blobby, Yuki et Pi-Web). Le modèle de données de référence (portage strict de Pi-Web `DisplayMessage`/`day-separator`) vit désormais uniquement côté Pi-Web. | `chatmessage` (supprimée) |
| D7 | **Le watchdog d'inactivité reste dans l'HÔTE** (Blobby : `_blobbyLlmStream`), pas dans la brique : `autoAbortOnIdle: false`. Trois raisons documentées dans `blobby_companion.js` : (1) c'est lui qui distingue un **abandon utilisateur** (`turn_aborted`) d'un **silence** (`stream_idle`) et qui porte le message ; (2) il est réarmé par **chaque octet** reçu (keepalives), alors que la brique ne voit que les deltas de **contenu** (elle signalerait un faux `stalled`) ; (3) son câblage est un contrat de non-régression figé par un test d'hôte. La brique garde son watchdog **pour l'affichage seul** ; l'hôte ne rend jamais l'événement `stalled`. | `chatturn` |
| D8 | **Le mode DOM de `toolchip` (0.2.0) doit produire le même HTML que l'ancien rendu de l'hôte** : `span` d'icône **vide** (le glyphe vient du CSS), `span` de libellé dont le `textContent` vaut exactement `chipText(...)`, `div` de détail créé au premier dépliage seulement, classe de chaque rôle **injectée** (défauts neutres `holaf-tool-chip__*`), aucun style imposé. | `toolchip` |
| D9 | **Les images du markdown restent désactivées par défaut** (`images: false`), comme `autolink` : Blobby ne les rendait pas, les activer changerait son rendu en silence. Divergences assumées listées dans `docs/spec-chat/00-decisions.md` §5. | `chatmarkdown` |
| D10 | **Aucun import croisé, même pour dupliquer une sémantique** : `sendButtonState` existe en double (composer et statusline) ; la table MIME/extensions de `chatblock` est recopiée de `chatcomposer` (avec `other` au lieu de `file`). Deux copies assumées plutôt qu'une dépendance. | famille |
| D11 | **Une brique ne pose jamais de thème** : classes injectées, variables scopées sur la racine de l'instance (jamais `:root`), `injectStyles`/`nonce` pour les hôtes à CSP stricte. | famille |
| D12 | **La brique ne pose jamais d'écouteur à la place de l'hôte** pour une action métier : `error` rend un bouton **désactivé par défaut** et laisse l'hôte déléguer (`action.attribute`) ; `chatblock` laisse `onOpen` à l'hôte. | `error`, `chatblock` |
| D13 | **Le `×N` de `toolchip` se branche là où l'hôte a son état** : Blobby et Yuki l'appliquent **en flux** (`canMerge`/`mergeCalls`/`applyChipMerged` sur la pastille déjà montée) ; Pi-Web l'applique **au rendu** (`canMerge`/`mergeCalls` dans `tool-call-groups.ts`, sans toucher au réducteur ni à la forme des messages). Une seule règle de fusion, deux moments d'application. | `toolchip`, les trois hôtes |
| D14 | **Une relance ne renvoie pas un message, elle REJOUE le tour** : `send` dupliquerait l'entrée utilisateur dans le transcript **et** dans le JSONL (donc dans le contexte du modèle), et serait injecté comme consigne pendant un tour. Yuki revient en arrière par l'API publique du SDK (`session.navigateTree`) puis rejoue le **texte stocké** (blocs et images compris) : l'historique relu ne contient qu'**une** copie du message. Blobby rejoue son dernier tour côté panneau (`_blobbyRetryLastTurn`). | `error` + hôtes |
| D15 | **Refuser une brique est une DÉCISION, pas un oubli** : chaque refus est écrit dans le code de l'hôte qui l'a pris (Pi-Web : `frontend/src/utils/llm-errors.ts`) et listé ici (§4 bis) pour qu'il ne soit pas rediscuté sans élément nouveau. | famille |

---

## 4 bis. Décisions de refus (évaluées puis ÉCARTÉES)

Ces lignes existent pour qu'un refus ne soit pas rediscuté dans six mois comme
un oubli. Chaque refus est **écrit dans le code de l'hôte** qui l'a pris ; le
« pourquoi » ci-dessous en est le résumé.

### Pi-Web (`frontend/src`) — 5 briques refusées

Règle générale : Pi-Web rend en **React** et classifie du **texte brut de
fournisseur** ; une brique qui rend une chaîne HTML ou normalise un **code
canonique** d'hôte ne peut pas s'y brancher sans dégrader l'existant. Les
efforts vont au cœur pur, pas au rendu.

| Brique | Décision | Raisons (source : `frontend/src/utils/llm-errors.ts` pour `error`, code de l'hôte pour le reste) |
| --- | --- | --- |
| `error` (`chaterror`) | **refusée** | 1) **Les entrées diffèrent** : la brique normalise un **code canonique** (`stream_idle`, `http_error`…) qu'**aucun producteur Pi-Web n'émet** ; Pi-Web classifie le **texte brut** du fournisseur (statut HTTP, réf., 10 natures fines). 2) **Le mapping n'est pas direct** : `http_error` recouvrirait à lui seul six `LlmErrorKind` (server, overloaded, rate_limit, quota, auth, bad_request), et la brique n'extrait ni `httpStatus`, ni `ref`, ni `redactSecrets`, ni la troncature du détail (400 car.). 3) **`describeError` rend des chaînes ANGLAISES** là où `ProviderErrorCard` consomme des **clés i18n** + 4 arguments (modèle, fournisseur, réf., détail). Déléguer **dégraderait** la carte : rien n'est changé. |
| `chatmarkdown` | **refusée** | Pi-Web rend le markdown avec `react-markdown` + `remark-gfm` + coloration Prism, dans le composant partagé `MarkdownContent` (chat **et** explorateur de fichiers), avec chargement d'images différé par politique de sécurité. La brique produit du **HTML string** (donc `dangerouslySetInnerHTML` sur du contenu de modèle) et n'a ni tableaux GFM complets, ni coloration : deux rendus divergents à maintenir. |
| `chatcomposer` | **refusée** | Le composer React est un composant **contrôlé** dont le contrat clavier (Entrée/Maj+Entrée, IME, AltGr), les brouillons et l'état d'envoi sont testés côté React ; la brique construit et possède son `textarea` DOM (auto-resize, tray de pièces jointes) : l'adopter reviendrait à réécrire le composer autour d'un nœud DOM étranger. |
| `chatblock` | **refusée** | Les pièces jointes du fil sont des composants React (aperçu, ouverture par `onOpen`, i18n) alors que la brique crée des blocs DOM en `textContent` : aucun gain, deux vocabulaires de classes. |
| `statusline` | **refusée** | La barre d'activité est pilotée par des événements d'outils côté React (`activity-label.ts`) ; la brique crée des points animés DOM, impose son cycle de vie et — piège connu — **n'injecte jamais sa feuille** (voir §5). |

Rappel : `toolchip` n'est **pas** refusée — Pi-Web en consomme le **cœur pur**
(D13). Les cinq autres briques vendorisées par Pi-Web (`viewport`, `toast`,
`icons`, `tokens`, `charts`) sont, elles, adoptées.

### Les autres hôtes

Yuki et Blobby **adoptent** au contraire `error` et `toolchip` : ils ont un
**code de tour** à normaliser (Yuki : silence/réseau/HTTP/abandon) et un **DOM
qu'ils possèdent**. Le refus de Pi-Web ne dit donc rien contre la brique — il
décrit un hôte qui n'a pas la même entrée.

---

## 5. Ce qui reste à faire

Liste honnête, priorisée. Rien ici n'est un engagement de date.

### P1 — Fonctionnel visible pour l'utilisateur

1. **Les images jointes n'atteignent jamais le modèle.** Le composer expose bien
   `getAttachments()` / `onSubmit(text, attachments)`, mais Blobby compose le
   prompt avec `_blobbyAttachmentPromptText` : un fichier texte est inliné
   (borné), une image ne donne qu'une **ligne de texte** (« image : nom »).
   Aucun octet d'image ne part vers le LLM. Limite v1 assumée et documentée
   dans `blobby_companion.js` ; la décision (base64 dans le prompt ? route
   multimodale ?) reste à prendre.
2. **La popup miroir de Blobby ne peut pas relancer un tour.** Le bouton
   « Réessayer » de la carte d'erreur porte `data-blobby-error-action` ; la page
   `/aih/blobby/mirror` ne relaie au panneau que les `button[data-undo-id]`,
   tout autre `<button>` étant ignoré. La popup peut envoyer un message neuf
   (`type: "send"`) mais **pas** rejouer le dernier tour, contrairement au
   panneau qui sait le faire (`_blobbyRetryLastTurn`).
3. ~~Yuki n'a aucun mécanisme de reprise~~ → **FAIT** (carte d'erreur typée +
   `retryLastTurn` via `navigateTree`, D14). Ce qui reste : la **popup miroir**
   de Blobby (point 2) et le fait que le retry de Yuki ne couvre que le **dernier**
   message utilisateur, pas une régénération d'un tour arbitraire.
4. **`chatturn` : le chemin `retrying` n'est exercé par aucun hôte.**
   `retryStart`/`computeRetryModel` existent et sont testés unitairement, mais
   aucun hôte n'appelle `retryStart` (les deux relances réelles — Blobby et
   Yuki — repartent de l'hôte, pas de la machine à états) : la fonctionnalité
   n'est validée par aucun usage réel. Elle ne doit pas être présentée comme
   acquise.
5. ~~**`chatmessage` n'a toujours AUCUN consommateur** (ni Blobby, ni Yuki, ni
   Pi-Web)~~ → **FAIT** : brique **supprimée** de la bibliothèque (décision
   utilisateur ; la référence de modèle reste Pi-Web `DisplayMessage`).

### P2 — Cohérence interne de la famille

6. **Résolution des libellés asymétrique** : `chatturn` n'appelle **que**
   `labels.retry` ; `thinking`, `generating`, `aborting` et `stalled` sont
   rendus **tels quels** (donc une fonction si l'hôte en a passé une) dans
   `activityLabel`. Blobby doit les évaluer lui-même (`_blobbyLabelText`),
   alors que `statusline`, `chatcontextbar` et `error` résolvent tout. À
   harmoniser (et à documenter) pour qu'aucun hôte n'ait à connaître ce détail.
7. **`statusline` n'injecte jamais sa feuille** : `createStatusLine` ne
   l'appelle pas, seul un `ensureCss(doc, nonce, classNames)` explicite de
   l'hôte l'injecte ; et `configure({ injectStyles })` y écrit un drapeau
   **jamais lu** (sans effet). Chez Blobby la feuille historique est conservée
   (`injectStyles: false` + classes `blobby-activity-*`), le comportement réel
   est donc correct — mais le contrat annoncé n'est pas celui du code.
8. **`chatblock` n'a qu'un consommateur partiel** : Blobby n'utilise que
   `createImageBlock` et `createFileBlock` ; `createAckBlock` et
   `createScreenshotBlock` n'ont **aucun consommateur**. Yuki garde ses quatre
   blocs locaux (`file-block.js`, `image-block.js`, `screenshot-block.js`,
   `ack-block.js`).
9. **Aucun test d'intégration croisée** pour `toolchip` et `chatblock` : chaque
   brique n'a que sa suite unitaire dans `holaf-lib` (mode DOM de `toolchip`
   compris), et le câblage réel n'est vérifié que par les tests des hôtes,
   hors de ce dépôt. Un banc « hôte minimal » (une brique + un DOM jsdom)
   manque pour les deux.

### P3 — Adoption et documentation

10. **Pi-Web ne voit pas ses sessions passées au format brique** : elle
    consomme le cœur de `toolchip` et **refuse** le reste (§4 bis), mais le
    chantier n'est pas clos pour autant — les utilitaires maison
    (`day-separator`, `retry-banner`, `activity-label`, `context-usage`,
    `chat-scroll`) restent la source de plusieurs logiques portées dans la
    famille (`chatturn`). Tant qu'ils vivent en double, une
    correction de sémantique doit être faite **deux fois**.
11. **Yuki a adopté `toolchip` et `error`** ; elle porte encore les équivalents
    locaux de 4 briques (`markdown.js`, `scroll-button.js`, `*-block.js`,
    `sessions-panel.js`). C'est l'hôte où le gain de la famille est le plus
    direct.
12. **Dette `.d.ts` côté Pi-Web (en cours de traitement)** : les briques
    vendorisées sont du JS pur et leurs déclarations TypeScript sont écrites
    **à la main** — rien ne garantissait qu'elles décrivent encore la version
    installée (les empreintes ne couvraient que le `.js`). Pi-Web ajoute un pin
    des types (`frontend/src/vendor/holaf/holaf-types.json` : version dont le
    `.d.ts` reflète les types + empreinte) et un contrôle de désynchronisation
    dans `frontend/scripts/check-holaf-vendor.mjs`. À généraliser aux autres
    hôtes si l'un d'eux passe un jour à TypeScript ; Blobby et Yuki, en JS,
    n'ont pas cette dette.
13. **Clés sans préfixe `chat`** (`toolchip`, `statusline`, `error`) : à
    trancher **avant** que d'autres hôtes ne s'y pincent (renommer une clé de
    manifeste casse les manifestes locaux).
14. **Documentation du dépôt en retard** : le tableau de `holaf-lib/README.md`
    annonce « 15 briques au total » et n'énumère ni `charts` ni aucune brique
    chat ; `docs/spec-chat/` ne couvre que 2 briques (02-chat-turn,
    03-chat-markdown), pas les 9 autres.

---

## 6. Comment ajouter une brique à cette famille

Conventions effectivement suivies par les 11 briques (vérifiées sur le code) :

1. **Un seul fichier** dans `js/chat/`, nommé `holaf-chat-<nom>.js` (exception
   historique : `holaf-discussions.js`).
2. **Fichier DUAL** : exports ESM nommés (`VERSION`, fonctions, objet de
   namespace `HolafChat<Nom>`, `export default`) **et** exposition globale
   `window.HolafChat<Nom>` gardée par `typeof window !== "undefined"` — donc
   chargeable en `<script type="module">` comme en `import`.
3. **`const VERSION = "x.y.z"`** + bloc d'en-tête en commentaire dont la
   première ligne suit le modèle `Holaf Chat — Brique <Nom> · version x.y.z`
   (cadre `/* ═══ … */`), suivi du contrat, des invariants et des pièges du
   fichier. Commentaires en français, aucun `console.log`.
4. **Zéro dépendance runtime** : aucun import, aucun `require`, aucun paquet.
   Aucun import croisé entre briques — si une sémantique est commune, elle est
   **recopiée** et la duplication est documentée (D10).
5. **Aucune clé i18n** : libellés anglais par défaut dans `DEFAULT_LABELS`,
   injectables (`labels`), un libellé qui lève retombe sur le défaut (D1).
   Aucune chaîne fournie par l'utilisateur n'est interprétée comme du HTML :
   `textContent` ou échappement systématique (`& < > " '`).
6. **Aucune identité visuelle** : classes injectées (`classNames`, défauts
   neutres `holaf-*`), CSS **scopé** (`.holaf-chat-<nom>*`, variables
   `--holaf-chat-<nom>-*` posées sur la racine de l'instance, jamais `:root`),
   `getCss()`/`ensureCss(doc, nonce)`/`configure({ injectStyles, nonce })` pour
   les hôtes à CSP stricte. Une brique qui n'a pas de feuille ne ment pas :
   elle n'expose pas `getCss`.
7. **Aucun écouteur métier posé à la place de l'hôte** : délégation laissée à
   l'hôte (`action.attribute`, `onOpen`, `onSubmit`), état rendu plutôt
   qu'événement décidé (D12).
8. **Tests** : `tests/holaf-chat-<nom>.test.js` (Vitest + jsdom, configuration
   déjà en place dans `vitest.config.js`), couvrant le contrat (invariants,
   cas limites, exposition globale) ; `npm test` = `vitest run`.
9. **README d'usage** : `js/chat/README-holaf-chat-<nom>.md` — API, invariants,
   « ce que la brique ne fait pas », CSP.
10. **Entrée de manifeste** dans `manifest.json`, **sans tiret** :
    `"<clé>": { "version": "0.1.0", "file": "js/chat/holaf-chat-<nom>.js",
    "category": "logic" | "component", "description": "…" }`.
    La `description` doit être **factuelle et à jour** (elle sert de source aux
    hôtes qui lisent le manifeste, pas de brochure) ; en cas d'évolution
    (comme `toolchip` 0.2.0), la nouvelle version est préfixée dans la
    description et les versions antérieures restent résumées.
11. **Pin dans les hôtes** : `./scripts/holaf install <clé> <DEST>` copie le
    fichier **à plat** dans `<DEST>/vendor/holaf/` (le sous-dossier `js/chat/`
    n'est pas reproduit) et note la version dans
    `<DEST>/vendor/holaf/holaf-manifest.json`. `check`/`upgrade` comparent
    ensuite la copie pinnée au manifeste central.
12. **Bump de version** : `0.x.0 → 0.(x+1).0` pour un ajout de surface (mode DOM
    de `toolchip`), `0.x.y → 0.x.(y+1)` pour un correctif sans rupture. Les
    hôtes doivent rafraîchir leur copie pinnée et le manifeste suit.

---

## 7. Voir aussi

- `js/chat/README-holaf-chat-*.md` et `js/chat/README-holaf-discussions.md` —
  API détaillée de chaque brique.
- `docs/spec-chat/00-decisions.md` — décisions d'origine (D1-D5) et divergences
  assumées de `chatmarkdown`.
- `docs/spec-chat/02-holaf-chat-turn.md`,
  `03-holaf-chat-markdown.md` — specs de deux briques du socle initial
  (`01-holaf-chat-message.md` a été supprimée avec la brique).
- `docs/chat-bricks-status.md` — journal de la session de nuit et point de
  reprise.
