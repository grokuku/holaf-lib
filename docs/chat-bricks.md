# Famille de briques CHAT — vue d'ensemble

**Statut :** document de référence de la famille (11 briques, versions 0.1.0 sauf
`toolchip` 0.2.0), état vérifié sur le code de ce dépôt et sur les manifestes
locaux des **quatre** hôtes **le 15/12**.
**Sources de vérité :** `manifest.json`, `js/chat/*.js`, `js/chat/README-*.md`,
`docs/spec-chat/00-decisions.md`, manifestes locaux des hôtes
(`ComfyUI-AI-Helper/js/vendor/holaf/holaf-manifest.json`,
`Yuki/public/ui/vendor/holaf/holaf-manifest.json`,
`Pi-Web/frontend/src/vendor/holaf/holaf-manifest.json`,
`Docky/orchestrator/app/static/vendor/holaf/holaf-manifest.json` + ses
empreintes `holaf-checksums.json`).

Ce document ne remplace pas les README par brique (API détaillée) : il répond à
« quelle brique existe, laquelle fait quoi, qui l'utilise, qu'est-ce qui reste ».

---

## 1. But de la famille

Un **socle de briques pour tout ce qui touche au chat**, partagé par les
interfaces de l'écosystème (Pi-Web, Yuki, Blobby/ComfyUI-AI-Helper, Docky) sans
imposer d'identité visuelle : aucune brique ne pose de thème, aucune ne connaît
de clé i18n, toutes acceptent des libellés injectés et des classes injectées.

Découpage, qui explique pourquoi il y a deux sortes de briques :

| Couche | Contenu | Qui en profite |
| --- | --- | --- |
| **Logique partagée par tous** | modèle de message, machine à états du tour, markdown, fenêtre de contexte, erreurs (`logic`) | tous les hôtes, y compris ceux qui rendent en React (Pi-Web) : aucune de ces briques ne touche au DOM |
| **DOM partagé entre hôtes vanilla** | fil (scroll), pastilles d'outils, barre d'activité, composer, actions par message, blocs non textuels, liste de discussions (`component`) | les hôtes qui pilotent le DOM directement (Blobby, Yuki, Docky) |
| **Rendu propre à l'hôte** | composants, styles, mise en page, i18n | jamais dans la brique : React garde son rendu, Blobby garde sa feuille historique, Yuki garde `styles.css` |

Conséquence pratique : un hôte React peut consommer toute la couche `logic`
(zéro DOM) sans adopter une seule brique `component`. C'est exactement ce que
Pi-Web fait aujourd'hui : elle consomme le **cœur pur** de `toolchip`
(`canMerge`/`mergeCalls`/`shortToolLabel`) depuis
`frontend/src/utils/tool-call-groups.ts` et n'adopte aucune brique `component`
(voir §4 bis pour les refus assumés).

Un hôte **vanilla** n'adopte pas forcément toute la couche DOM pour autant :
**Docky** (FastAPI + JS vanilla, `orchestrator/app/static/js/chat.js`) prend le
composer, le scroll, les actions par message, les pastilles d'outils, la carte
d'erreur et les discussions, mais **refuse** le rendu markdown (son
`markdownToHtml` maison reste la seule barrière XSS), la barre d'activité, les
blocs non textuels et la machine à états du tour — voir §4 bis.

Chaînage attendu à l'exécution (aucune brique n'en importe une autre, c'est
l'hôte qui les relie) :

```
chatturn.feed(piece) → chatmarkdown.push(piece) → blocs → renderBlocks() → HTML
chatturn.getState()  → statusline.set(phase) / composer.setBusy(active)
erreur d'hôte        → error.renderErrorCard()  → HTML de carte + délégation hôte
pièces jointes      → chatblock.createImageBlock / createFileBlock
```

Variante sans flux incrémental (Docky) : pendant le flux la bulle affiche le
**texte brut échappé**, et le markdown est rendu **à la fin** par le renderer de
l'hôte (`markdownToHtml`) — la barrière XSS reste unique, il n'y a jamais deux
rendus concurrents.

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

- **Nommage des clés incohérent** : 8 clés portent le préfixe `chat`
  (`chatturn`, `chatmarkdown`, `chatscroll`, `chatcontextbar`,
  `chatdiscussions`, `chatcomposer`, `chatactions`, `chatblock`), 3 n'en ont pas
  (`toolchip`,
  `statusline`, `error`) alors que leurs fichiers sont bien dans `js/chat/`.
  Aucune clé ne contient de tiret (règle D2 de `docs/spec-chat/00-decisions.md`).
- **Noms globaux** (exposition `<script>` classique, gardée par
  `typeof window !== "undefined"`) : `HolafChatTurn`,
  `HolafChatMarkdown`, `HolafChatScroll`, `HolafChatContextBar`,
  **`HolafDiscussions`** (seule sans préfixe `Chat`), `HolafChatToolChip`,
  `HolafChatStatusLine`, `HolafChatError`, `HolafChatComposer`,
  `HolafChatActions`, `HolafChatBlock`.
- **Feuille de style** : 5 briques en injectent une (`chatscroll`,
  `chatdiscussions`, `chatcomposer`, `chatactions`, `chatblock`, toutes avec
  `injectStyles` + `ensureCss` + `nonce`) ; 2 n'exposent que
  `getCss()`/`ensureCss()` à l'appel de l'hôte (`statusline`, `error`) ; 4 n'ont
  aucune feuille (`chatturn`, `chatmarkdown` — styles inline —,
  `chatcontextbar`, `toolchip`).
- **Tests** : une suite Vitest par brique dans `tests/holaf-chat-*.test.js` (et
  `tests/holaf-discussions.test.js` pour `chatdiscussions`) — soit 11 suites
  unitaires, aucune intégration croisée (voir §5).

---

## 2 bis. Nouveautés intégrées (état du 15/12)

**Les quatre chats** ont désormais la carte d'erreur typée, la relance sans
doublon et les pastilles d'outils groupées — ces fonctions ne relèvent plus du
« prévu » :

| Fonction | Où elle est intégrée | Où elle vit |
| --- | --- | --- |
| **Appels d'outils groupés `×N`** | **les quatre chats** : Blobby (`js/blobby_companion.js`, en flux), Yuki (`public/ui/tool-chip.js`, en flux), Pi-Web (`frontend/src/utils/tool-call-groups.ts`, au rendu), **Docky** (`orchestrator/app/static/js/chat.js`, en flux ; arguments **et** résultats réels relus dans `data.history`, table FR des 30 outils) | `toolchip` 0.2.0 (cœur `canMerge`/`mergeCalls` + `applyChipMerged`) |
| **Carte d'erreur typée** | Blobby (`renderErrorCard`), Yuki (`error-card.js`, décision `describeError` + DOM maison), **Docky** (`renderErrorCard` + `ensureCss`) — **pas** Pi-Web (refus, §4 bis) | `error` 0.1.0 |
| **Relance d'un tour** | Blobby (bouton de la carte, panneau), Yuki (`retryLastTurn` → `navigateTree`), **Docky** (bouton de la carte : rejoue l'**historique**, jamais le message) ; Pi-Web a son propre retry React (`RetryBanner` + `ProviderErrorCard`, hors brique) | hôte (D12) + `error` pour `retryable` |
| **Zone de saisie** | Blobby (`attachments: true`) + **Docky** (`attachments: false`) : garde IME, Maj+Entrée par `resolveSubmitKey`, bouton ⏹ qui **abandonne** le tour (les 180 s du POST) | `chatcomposer` 0.1.0 |
| **Suivi du bas + bouton « descendre »** | Blobby + **Docky** (`createScrollController`, `smooth: false`, monté sur `#chat-content`) | `chatscroll` 0.1.0 |
| **Actions par message** | **Docky** — **premier et seul consommateur** (copie seule : `allowQuote`/`allowRetry`/`reactions: false`) | `chatactions` 0.1.0 |
| **Multi-discussions persistées** | Blobby + **Docky** (index `createIndex`/`serialize`/`enforceLimits` + liste DOM `createDiscussionList`, plafonds 20/50, dégradation progressive sur quota, repli sur JSON corrompu) | `chatdiscussions` 0.1.0 |

**Post-snapshot** : la brique **`chatmessage` 0.1.0** a été **supprimée** de la
bibliothèque (décision utilisateur : aucun consommateur ; son modèle de référence
vit dans Pi-Web `DisplayMessage`/`day-separator`). La famille compte donc
**11 briques**, les 11 fichiers de `js/chat/` (8 clés préfixées `chat` +
`toolchip`, `statusline`, `error`) — et **aucune n'est plus « en réserve »** :
`chatactions`, livrée seule le 14/12, est consommée par Docky depuis le 15/12.

**Décision d'architecture à retenir (D14)** : la relance de Yuki **ne renvoie
pas** le message — elle revient en arrière par l'API publique du SDK
(`session.navigateTree`) puis rejoue le **texte stocké**. Renvoyer un `message`
aurait dupliqué l'entrée utilisateur dans le transcript et dans le JSONL de
session (donc dans le contexte du modèle) et, pendant un tour, aurait été
injecté comme consigne. Docky applique la **même règle** autrement : son retry
réémet `{message, history}` **sans** le message en échec dans `history`, le
serveur ré-appendant le message — un seul exemplaire côté modèle.

---

## 2 ter. Décisions d'architecture du 15/12 (Docky) et correctif Yuki

### Docky — une seule boucle d'outils serveur pour les deux transports

`orchestrator/app/llm/turn.py:stream_turn` (générateur d'événements typés)
est désormais le **seul** endroit qui appelle le LLM et `execute_tool` ; les deux
transports n'en sont que des **adaptateurs** :

| Transport | Adaptateur | Agrégation / protocole |
| --- | --- | --- |
| `POST /api/chat` | `app.llm.client.run_chat` | agrège les événements et rend le JSON historique (contrat inchangé) |
| `WS /api/chat/stream` | `app.routes.chat.chat_stream_ws` | `events.py` (`ChatEvent.to_frame`) |

Ce que cela garantit (et qui vaut pour la famille) :

- **Les 6 divergences de l'audit disparaissent par construction**
  (`docs/chat-streaming-etat.md` §7.2) : plafond de tours, appariement des `id`
  d'appels, texte de validation, journalisation, annulation, forme du `done`.
- **Un garde-fou de test STRUCTUREL (AST)** interdit la réapparition d'un appel
  LLM/outil dans un transport : `test_run_chat_does_not_reimplement_the_loop`
  et le contrôle « seul `app.llm.turn` appelle `execute_tool` »
  (`orchestrator/tests/test_chat_stream_ws_lot4.py`).
- **Un classifieur d'erreurs unique** (`app/llm/errors.py`) : même taxonomie
  `(status, code, detail)` pour les deux transports.
- **Le WS est le chemin PRINCIPAL** depuis le lot client ; le **POST reste un
  REPLI EXPLICITE ET TESTÉ**, utilisé seulement si la socket **n'a jamais
  ouvert** (garde-fou `DOCKY_CHAT_WS_CONNECT_TIMEOUT_MS = 4000`), signalé à
  l'utilisateur par un toast. **Jamais deux chemins concurrents.**
- **Annulation** : message `{"type":"abort"}` sur la socket (ou
  `AbortController` en repli POST). Limite **assumée** : un outil **déjà
  lancé** va au bout (son résultat entre dans `history`, puis le tour s'arrête) ;
  l'appel assistant resté sans résultat est retiré (`prune_dangling_tool_calls`).
- **`done.history` est la source de vérité** de l'historique ;
  `stop_reason: "aborted"` **ne produit PAS** de carte d'erreur (c'est une
action de l'utilisateur, pas une panne).
- **`markdownToHtml` reste la SEULE barrière XSS** : pendant le flux, la bulle
affiche le texte **brut échappé**, et le markdown est rendu **à la fin**. La
brique `chatmarkdown` n'a donc pas été adoptée (§4 bis).

### Yuki — correctif du doublon `user` dans le JSONL après un retry

**Le bug** : quand le tour avait été **rejeté sans aucune réponse assistant**
(prompt refusé, échec immédiat), le SDK avait déjà persisté le message
utilisateur — la **feuille** de la session était donc **ce message**. Or
`navigateTree(id)` est un **NO-OP** dans ce cas (retour anticipé
`{cancelled:false}` sans rien déplacer, `agent-session.js`) : le prompt rejoué
devenait un **enfant** du message rejeté et le JSONL gardait **deux entrées
`user`** pour un seul message envoyé (visibles à la reconnexion), alors que le
miroir n'en montrait qu'une.

**Le correctif** (`src/pi/sdk-host.ts`) :

1. si la feuille n'a **pas bougé** après `navigateTree`
   (`manager.getLeafId() === leafAvant`), remonter d'un cran **nous-mêmes** —
   `rewindLeafBeforeEntry` : `manager.branch(parentId)` (ou `resetLeaf()` si le
   message est la racine) **+ reconstruction de l'état de l'agent**
   (`session.agent.state.messages = manager.buildSessionContext().messages`),
   exactement ce que fait `navigateTree` pour un message utilisateur, avec l'API
   **publique** de la session ;
2. **filtre des prompts synthétiques** (`isSyntheticUserText`) : un rapport de
   job ou un récapitulatif n'est pas une parole de l'utilisateur — il ne se
   relance pas (il créait la variante jumelle du bug : une bulle « RAPPORT DE
   JOB… » visible) ;
3. **assertion de cohérence miroir ↔ branche** avant le rejeu : si les deux
   comptes de messages utilisateur divergent, `logger.warn("pi.retry.transcript.desync")`
   — on le **dit**, sans refuser la relance (un miroir déjà désaligné pour une
   autre raison ne doit pas bloquer le bouton « Réessayer »).

**Leçon méthodologique (à garder)** : le test du dépôt **masquait** le bug parce
que son stub `navigateTree` ne reproduisait pas le **retour anticipé** du SDK.
Un stub de SDK doit reproduire ses **cas dégénérés** (no-op, refus, retour
immédiat), sinon il certifie un scénario que la production n'emprunte jamais —
le test a été réécrit pour persister réellement via le `SessionManager` du SDK
et relire le JSONL (`tests/pi/sdk-host-retry.test.ts`). Même motif que la
dette des harnais de mutation (§5) : **une baseline fausse ne mesure rien**.

---

## 3. Matrice d'adoption

Base factuelle : manifestes locaux des **quatre** hôtes (relus le **15/12**) et
usage réel dans le code de chaque hôte.

| Brique | Pi-Web | Yuki | Blobby (ComfyUI-AI-Helper) | Docky |
| --- | --- | --- | --- | --- |
| `chatturn` | non | non | **oui** — `js/blobby_companion.js` (cycle de vie du tour, `autoAbortOnIdle: false`) | non — **refusée** (§4 bis : doublon de `chatBusy` + `_chatSocket`/`_chatAbort`) |
| `chatmarkdown` | non — **refusée** (§4 bis : React garde son rendu markdown, mieux testé) | non (garde `public/ui/markdown.js`) | **oui** — `js/blobby_companion.js` (rendu des bulles) | non — **refusée** (§4 bis : `markdownToHtml` maison, seule barrière XSS) |
| `chatscroll` | non (garde `frontend/src/utils/chat-scroll.ts`) | non (garde `public/ui/scroll-button.js`) | **oui** — `js/blobby_companion.js` | **oui** — `js/chat.js` (`createScrollController`, `smooth: false`, monté sur `#chat-content`) |
| `chatcontextbar` | non (garde `frontend/src/utils/context-usage.ts`) | non | **oui** — via l'adaptateur `js/aih_context_utils.js` (traduit `t()` en `labels`), appelé par `blobby_companion.js` et `aih_menu.js` | non (le panneau n'affiche aucune jauge de contexte : le serveur tronque, il ne montre pas) |
| `chatdiscussions` | non | non (garde `public/ui/sessions-panel.js`) | **oui** — `js/blobby_companion.js` | **oui** — `js/chat-discussions.js` : index (`createIndex`/`serialize`/`enforceLimits`, plafonds 20/50) **et** liste DOM (`createDiscussionList`) |
| `toolchip` | **oui, cœur pur** — `canMerge`/`mergeCalls`/`shortToolLabel` via `frontend/src/utils/tool-call-groups.ts` : regroupement des appels identiques consécutifs **au rendu** (`×N`), le réducteur et la forme des `DisplayMessage` restent intacts ; DOM **refusé** (§4 bis) | **oui** — `public/ui/tool-chip.js` : cœur **et** mode **DOM 0.2.0** (`createToolChip`, `canMerge`/`mergeCalls`/`applyChipMerged` pour le `×N` en flux), classes et styles de Yuki, `collapsedStyle`/`expandedStyle` vides | **oui** — `js/blobby_companion.js` (mode DOM + `applyChipMerged`) | **oui** — `js/chat.js` (`createToolChip`/`wireToolChip`) : pastilles dépliables, `×N` en flux, arguments **et** résultats réels relus dans `data.history`, table FR des 30 outils (`DOCKY_CHAT_TOOL_LABELS`) |
| `statusline` | non (refusé, §4 bis) | non | **oui** — `createStatusLine` + `applyStatusLine`, `injectStyles: false`, classes `blobby-activity-*` | non — **refusée** (§4 bis : `#chat-loading` + pastilles déjà présents) |
| `error` | **non — refus DOCUMENTÉ** (§4 bis : `frontend/src/utils/llm-errors.ts` classifie le texte brut du fournisseur) | **oui** — `public/ui/error-card.js` : `describeError` de la brique pour la décision (code, `kind`, `retryable`), arbre DOM et libellés **français** de Yuki ; `renderErrorCard` (HTML string) non utilisé, `innerHTML` interdit | **oui** — carte `renderErrorCard` + délégation hôte sur `data-blobby-error-action` | **oui** — `renderErrorCard` + `ensureCss` ; le texte est **échappé** (jamais de markdown sur une erreur) ; `stop_reason: "aborted"` **ne produit pas** de carte ; le retry rejoue l'historique sans dupliquer |
| `chatcomposer` | non — **refusée** (§4 bis : le composer React est un contrat clavier/IME testé) | non | **oui** — `attachments: true`, `injectStyles: false`, `uploadFile` local | **oui** — `createComposer` : `attachments: false` (aucun endpoint d'upload), garde IME / Maj+Entrée par `resolveSubmitKey`, bouton ⏹ → `abortChatTurn` (abandon des 180 s) ; `#chat-input`/`#chat-send-btn` conservés |
| `chatactions` | non | non | non (livrée seule le 14/12, en réserve : l'afficher dans le fil changerait le HTML publié au miroir) | **oui — premier consommateur** : `availableActions` + `createMessageActions` (`allowQuote`/`allowRetry`/`reactions: false`), **copie seule**, texte **brut** copié (pas le rendu) |
| `chatblock` | non — **refusée** (§4 bis : React rend ses propres blocs) | non (garde `file-block.js`, `image-block.js`, `screenshot-block.js`, `ack-block.js`) | **oui** — `createImageBlock` + `createFileBlock` (ni `ack`, ni `screenshot`) | non — **refusée** (§4 bis : aucun upload serveur, aucun chemin multimodal) |

Versions vendorisées de la famille (comptées dans les manifestes locaux le 15/12) :

| Hôte | Briques vendorisées (total) | Dont famille chat | Versions |
| --- | --- | --- | --- |
| Blobby (`ComfyUI-AI-Helper/js/vendor/holaf/`, fichiers à plat) | **22** | **10 / 11** (toutes sauf `chatactions`) | conformes au manifeste central, `toolchip` 0.2.0 inclus |
| Yuki (`public/ui/vendor/holaf/`) | **6** (`fetch`, `modal`, `tokens`, `icons`, `toolchip`, `error`) | **2 / 11** (`toolchip`, `error`) | `toolchip` 0.2.0, `error` 0.1.0 |
| Pi-Web (`frontend/src/vendor/holaf/`) | **6** (`viewport`, `toast`, `icons`, `tokens`, `charts`, `toolchip`) | **1 / 11** (`toolchip`, cœur pur) | `toolchip` 0.2.0 |
| **Docky** (`orchestrator/app/static/vendor/holaf/`) | **11** (`modal` 0.8.0, `toast` 0.8.0, `fetch` 0.2.1, `icons` 0.1.9, `tokens` 0.6.0 + les 6 briques chat) | **6 / 11** (`chatcomposer`, `error`, `chatscroll`, `chatactions`, `toolchip`, `chatdiscussions`) | conformes au manifeste central, `toolchip` 0.2.0 et `chatactions` 0.1.0 inclus ; empreintes pinnées dans `holaf-checksums.json` (contrôle `scripts/check-holaf-vendor.py`) |

Totaux vérifiés : **11 briques chat** dans `holaf-lib/manifest.json` (29 briques
toutes catégories confondues) ; **19 briques chat vendorisées** tous hôtes
confondus (10 + 2 + 1 + 6).

Lecture de la matrice :

- **Blobby reste le plus gros consommateur des briques `component`** : 10 des 11
  briques, toutes à la version courante — c'est le banc d'essai réel de la
  famille (composer, blocs, statusline, discussions, scroll). Seule
  `chatactions` manque : l'afficher dans le fil changerait le HTML publié au
  miroir (persistance `{role, text: innerHTML}`).
- **Yuki a adopté les deux briques qui remplacent une logique maison** :
  `toolchip` (pastilles + `×N`, cœur et DOM) et `error` (carte d'erreur typée,
  consommée par sa **décision** et non par son HTML). Le `×N` y est calculé en
  flux, alors que Pi-Web le calcule au rendu : même brique, deux branchements.
- **Docky (nouveau, 6 briques)** est le premier hôte **vanilla non-Blabby** à
  prendre la couche `component` : composer, scroll, actions par message,
  pastilles d'outils, carte d'erreur **et** discussions. C'est aussi le **premier
  consommateur de `chatactions`**. Ses quatre refus sont documentés (§4 bis) et
  motivés par un existant qui gagne : renderer markdown maison, panneau déjà
  doté de son indicateur d'activité, pas d'upload/multimodal, pas de machine à
  états à faire doublonner.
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
| D3 | ~~**`reduceMessages` reste dans l'API publique** même sans consommateur~~ → **CADUQUE** : la brique `chatmessage` a été supprimée (aucun consommateur chez les hôtes). | `chatmessage` (supprimée) |
| D4 | **Documentation en français** (README + `docs/`) ; seuls les libellés par défaut du code sont en anglais. | dépôt |
| D5 | ~~V1 = socle uniquement, aucune intégration dans un hôte~~ → **CADUQUE** : Blobby consomme 10 des 11 briques. | historique |
| D6 | ~~**`chatmessage` reste en RÉSERVE, sans consommateur**~~ → **CADUQUE** : la brique `chatmessage` a été **supprimée** (décision utilisateur ; confirmé sans consommateur chez Blobby, Yuki et Pi-Web). Le modèle de données de référence (portage strict de Pi-Web `DisplayMessage`/`day-separator`) vit désormais uniquement côté Pi-Web. | `chatmessage` (supprimée) |
| D7 | **Le watchdog d'inactivité reste dans l'HÔTE** (Blobby : `_blobbyLlmStream`), pas dans la brique : `autoAbortOnIdle: false`. Trois raisons documentées dans `blobby_companion.js` : (1) c'est lui qui distingue un **abandon utilisateur** (`turn_aborted`) d'un **silence** (`stream_idle`) et qui porte le message ; (2) il est réarmé par **chaque octet** reçu (keepalives), alors que la brique ne voit que les deltas de **contenu** (elle signalerait un faux `stalled`) ; (3) son câblage est un contrat de non-régression figé par un test d'hôte. La brique garde son watchdog **pour l'affichage seul** ; l'hôte ne rend jamais l'événement `stalled`. | `chatturn` |
| D8 | **Le mode DOM de `toolchip` (0.2.0) doit produire le même HTML que l'ancien rendu de l'hôte** : `span` d'icône **vide** (le glyphe vient du CSS), `span` de libellé dont le `textContent` vaut exactement `chipText(...)`, `div` de détail créé au premier dépliage seulement, classe de chaque rôle **injectée** (défauts neutres `holaf-tool-chip__*`), aucun style imposé. | `toolchip` |
| D9 | **Les images du markdown restent désactivées par défaut** (`images: false`), comme `autolink` : Blobby ne les rendait pas, les activer changerait son rendu en silence. Divergences assumées listées dans `docs/spec-chat/00-decisions.md` §5. | `chatmarkdown` |
| D10 | **Aucun import croisé, même pour dupliquer une sémantique** : `sendButtonState` existe en double (composer et statusline) ; la table MIME/extensions de `chatblock` est recopiée de `chatcomposer` (avec `other` au lieu de `file`). Deux copies assumées plutôt qu'une dépendance. | famille |
| D11 | **Une brique ne pose jamais de thème** : classes injectées, variables scopées sur la racine de l'instance (jamais `:root`), `injectStyles`/`nonce` pour les hôtes à CSP stricte. | famille |
| D12 | **La brique ne pose jamais d'écouteur à la place de l'hôte** pour une action métier : `error` rend un bouton **désactivé par défaut** et laisse l'hôte déléguer (`action.attribute`) ; `chatblock` laisse `onOpen` à l'hôte. | `error`, `chatblock` |
| D13 | **Le `×N` de `toolchip` se branche là où l'hôte a son état** : Blobby, Yuki et Docky l'appliquent **en flux** (`canMerge`/`mergeCalls`/`applyChipMerged` sur la pastille déjà montée) ; Pi-Web l'applique **au rendu** (`canMerge`/`mergeCalls` dans `tool-call-groups.ts`, sans toucher au réducteur ni à la forme des messages). Une seule règle de fusion, deux moments d'application. | `toolchip`, les quatre hôtes |
| D14 | **Une relance ne renvoie pas un message, elle REJOUE le tour** : `send` dupliquerait l'entrée utilisateur dans le transcript **et** dans le JSONL (donc dans le contexte du modèle), et serait injecté comme consigne pendant un tour. Yuki revient en arrière par l'API publique du SDK (`session.navigateTree`) puis rejoue le **texte stocké** (blocs et images compris) : l'historique relu ne contient qu'**une** copie du message — **+ remontée manuelle d'un cran quand `navigateTree` est un no-op** (D17). Blobby rejoue son dernier tour côté panneau (`_blobbyRetryLastTurn`). Docky réémet `{message, history}` avec un `history` **sans** le message en échec, le serveur ré-appendant le message. | `error` + hôtes |
| D15 | **Refuser une brique est une DÉCISION, pas un oubli** : chaque refus est écrit dans le code de l'hôte qui l'a pris (Pi-Web : `frontend/src/utils/llm-errors.ts` ; Docky : commentaire d'état de `orchestrator/app/static/js/chat.js` + `docs/chat-streaming-etat.md` §5) et listé ici (§4 bis) pour qu'il ne soit pas rediscuté sans élément nouveau. | famille |
| D16 | **Une seule boucle d'outils serveur pour tous les transports** : côté Docky, `app/llm/turn.py:stream_turn` (générateur d'événements typés) est le **seul** code qui appelle le LLM et `execute_tool` ; `run_chat` (POST) et `chat_stream_ws` (WS) sont des **adaptateurs** (`events.py:trame`, `errors.py` = classifieur unique). Ce qui garantit que POST et WS ne **rediverge pas** : 6 divergences résolues par construction, et un **garde-fou de test AST** interdit la réapparition d'un appel LLM/outil dans un transport. | Docky (serveur) |
| D17 | **Un `navigateTree` en no-op doit être rattrapé par l'hôte** : quand la feuille est déjà le message visé (tour rejeté sans réponse assistant), le SDK retourne `{cancelled:false}` sans rien déplacer. Yuki remonte donc la feuille lui-même (`rewindLeafBeforeEntry` : `branch(parentId)`/`resetLeaf()` + `session.agent.state.messages = buildSessionContext().messages`), filtre les prompts synthétiques (`isSyntheticUserText`) et **journalise** toute divergence miroir ↔ branche (`pi.retry.transcript.desync`) sans refuser la relance. API **publique** du SDK uniquement. | Yuki (`src/pi/sdk-host.ts`) |
| D18 | **Le streaming ne change pas la barrière XSS** : Docky affiche le **texte brut échappé** pendant le flux et rend le markdown **à la fin** par son renderer maison (`markdownToHtml`) — jamais deux rendus concurrents, et `chatmarkdown` reste refusée. Corollaire (lot client) : le WS est le chemin **principal**, le POST un **repli explicite et testé** (seulement si la socket n'a **jamais** ouvert, garde-fou 4 s + toast) ; `done.history` est la source de vérité de l'historique ; `stop_reason: "aborted"` n'affiche **aucune** carte d'erreur. | Docky (client) |

---

## 4 bis. Décisions de refus (évaluées puis ÉCARTÉES)

Ces lignes existent pour qu'un refus ne soit pas rediscuté dans six mois comme
un oubli. Chaque refus est **écrit dans le code de l'hôte** qui l'a pris ; le
« pourquoi » ci-dessous en est le résumé.

### Pi-Web (`frontend/src`) — 5 briques refusées PAR Pi-Web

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

### Docky (`orchestrator/app/static`) — 4 briques refusées PAR Docky

Règle générale : Docky est **vanilla** (pas de React) — le refus n'est donc pas
un refus de DOM, mais un refus de **doublon** : l'hôte a déjà l'équivalent, testé
par ses propres scénarios, et la brique n'apporterait aucune capacité. Sources :
commentaire d'état des briques évaluées dans `orchestrator/app/static/js/chat.js`
et `docs/chat-streaming-etat.md` §5.

| Brique | Décision | Raisons |
| --- | --- | --- |
| `chatmarkdown` | **refusée** | Docky a un **renderer maison XSS-safe** (`markdownToHtml`, documenté dans `docs/markdown-rendering.md`) ; le remplacer serait une **migration sans gain**. Pendant le flux, la bulle affiche du **texte brut échappé** puis le markdown est rendu **à la fin** : la barrière XSS reste **unique** et non remplacée (D18). |
| `chatblock` | **refusée** | **Aucun upload côté serveur, aucun chemin multimodal** dans Docky (`attachments: false` est passé au composer) : les quatre blocs n'auraient aucun producteur — zéro gain. |
| `chatstatusline` | **refusée** | Le panneau a **déjà** le spinner `#chat-loading` et les **pastilles d'outils** qui apparaissent en flux : ce serait une 12ᵉ brique vendorisée pour un libellé (« utilise un outil… ») que la pastille donne déjà par son nom. |
| `chatturn` | **refusée** | Sa machine à états duplique `chatBusy` + `_chatSocket` + `_chatAbort` (verrou, ⏹, état de repos), déjà couverts par les scénarios existants du banc headless — zéro capacité gagnée. |

Constat lié (§5) : le chemin `retrying` de `chatturn` n'est exercé par aucun
hôte — refuser la brique n'a donc retiré aucune capacité utilisée.

### Les autres hôtes

Yuki et Blobby **adoptent** au contraire `error` et `toolchip` : ils ont un
**code de tour** à normaliser (Yuki : silence/réseau/HTTP/abandon) et un **DOM
qu'ils possèdent**. Docky **adopte** `error` et `toolchip` pour la même raison
(elle a un classifieur unique côté serveur et un DOM qu'elle possède) et refuse
les quatre autres pour une **troisième** raison, propre à elle : le doublon
fonctionnel. Un refus ne dit donc jamais rien contre la brique — il décrit un
hôte dont l'existant couvre déjà le besoin.

---

## 5. Ce qui reste à faire

Liste honnête, priorisée, **relue le 15/12** après l'arrivée de Docky. Rien ici
n'est un engagement de date.

### P1 — Fonctionnel visible pour l'utilisateur

1. **Les images jointes n'atteignent jamais le modèle (Blobby).** Le composer
   expose bien `getAttachments()` / `onSubmit(text, attachments)`, mais Blobby
   compose le prompt avec `_blobbyAttachmentPromptText` : un fichier texte est
   inliné (borné), une image ne donne qu'une **ligne de texte** (« image :
   nom »). Aucun octet d'image ne part vers le LLM. Limite v1 assumée et
   documentée dans `blobby_companion.js` ; la décision (base64 dans le prompt ?
   route multimodale ?) reste à prendre. (Docky n'est pas concerné : il passe
   `attachments: false`, il n'y a aucun upload chez lui.)
2. **La popup miroir de Blobby ne peut pas relancer un tour.** Le bouton
   « Réessayer » de la carte d'erreur porte `data-blobby-error-action` ; la page
   `/aih/blobby/mirror` ne relaie au panneau que les `button[data-undo-id]`,
   tout autre `<button>` étant ignoré. La popup peut envoyer un message neuf
   (`type: "send"`) mais **pas** rejouer le dernier tour, contrairement au
   panneau qui sait le faire (`_blobbyRetryLastTurn`).
3. **Un outil DÉJÀ LANCÉ va au bout** (limite d'annulation, serveur). Chez
   Docky, `stream_turn` annule **entre** les tours LLM, **après chaque delta** et
   **entre deux outils** — jamais un `execute_tool` en cours (les outils
   appellent des agents HTTP sans annulation) : son résultat entre dans
   `history`, puis le tour s'arrête, et un appel assistant resté sans résultat
   est retiré (`prune_dangling_tool_calls`). Même limite côté Blobby.
4. **`chatturn` : le chemin `retrying` n'est exercé par aucun hôte.**
   `retryStart`/`computeRetryModel` existent et sont testés unitairement, mais
   aucun hôte n'appelle `retryStart` (les trois relances réelles — Blobby, Yuki,
   Docky — repartent de l'hôte, et Docky a **explicitement refusé** la brique) :
   la fonctionnalité n'est validée par aucun usage réel. Elle ne doit pas être
   présentée comme acquise.
5. **Fenêtre d'un tick sur la relance** : `agent_settled` est la **vraie** fin
   d'un run côté Pi-Web (BUG-72), mais la finalisation se fait au tick suivant :
   pendant ce tick la relance est refusée — asymétrie **bénigne**, documentée
   dans `frontend/src/App.tsx`. Aucun `agent_settled` dans Docky (son protocole
   est `token / tool_call / tool_result / done / error`).
6. ~~Yuki n'a aucun mécanisme de reprise~~ → **FAIT** (carte d'erreur typée +
   `retryLastTurn` via `navigateTree`, D14). Ce qui reste : la **popup miroir**
   de Blobby (point 2) et le fait que le retry de Yuki ne couvre que le **dernier**
   message utilisateur, pas une régénération d'un tour arbitraire.
7. ~~**`chatmessage` n'a toujours AUCUN consommateur**~~ → **FAIT** : brique
   **supprimée** de la bibliothèque (décision utilisateur ; la référence de
   modèle reste Pi-Web `DisplayMessage`).

### P2 — Cohérence interne de la famille

8. **Résolution des libellés asymétrique** : `chatturn` n'appelle **que**
   `labels.retry` ; `thinking`, `generating`, `aborting` et `stalled` sont
   rendus **tels quels** (donc une fonction si l'hôte en a passé une) dans
   `activityLabel`. Blobby doit les évaluer lui-même (`_blobbyLabelText`),
   alors que `statusline`, `chatcontextbar` et `error` résolvent tout. À
   harmoniser (et à documenter) pour qu'aucun hôte n'ait à connaître ce détail.
9. **`statusline` n'injecte jamais sa feuille** : `createStatusLine` ne
   l'appelle pas, seul un `ensureCss(doc, nonce, classNames)` explicite de
   l'hôte l'injecte ; et `configure({ injectStyles })` y écrit un drapeau
   **jamais lu** (sans effet). Chez Blobby la feuille historique est conservée
   (`injectStyles: false` + classes `blobby-activity-*`), le comportement réel
   est donc correct — mais le contrat annoncé n'est pas celui du code. (Docky a
   refusé la brique ; le piège reste valable pour tout futur hôte.)
10. **`chatblock` n'a qu'un consommateur partiel** : Blobby n'utilise que
    `createImageBlock` et `createFileBlock` ; `createAckBlock` et
    `createScreenshotBlock` n'ont **aucun consommateur** (Docky a refusé la
    brique). Yuki garde ses quatre blocs locaux (`file-block.js`,
    `image-block.js`, `screenshot-block.js`, `ack-block.js`).
11. **Aucun test d'intégration croisée** pour `toolchip` et `chatblock` : chaque
    brique n'a que sa suite unitaire dans `holaf-lib` (mode DOM de `toolchip`
    compris), et le câblage réel n'est vérifié que par les tests des hôtes,
    hors de ce dépôt. Un banc « hôte minimal » (une brique + un DOM jsdom)
    manque pour les deux.

### P3 — Adoption et documentation

12. **Pi-Web ne voit pas ses sessions passées au format brique** (choix) : elle
    consomme le cœur de `toolchip` et **refuse** le reste (§4 bis), mais le
    chantier n'est pas clos pour autant — les utilitaires maison
    (`day-separator`, `retry-banner`, `activity-label`, `context-usage`,
    `chat-scroll`) restent la source de plusieurs logiques portées dans la
    famille (`chatturn`). Tant qu'ils vivent en double, une
    correction de sémantique doit être faite **deux fois**.
13. **Yuki a adopté `toolchip` et `error`** ; elle porte encore les équivalents
    locaux de 4 briques (`markdown.js`, `scroll-button.js`, `*-block.js`,
    `sessions-panel.js`). C'est l'hôte où le gain de la famille est le plus
    direct.
14. **Dette `.d.ts` côté Pi-Web (en cours de traitement)** : les briques
    vendorisées sont du JS pur et leurs déclarations TypeScript sont écrites
    **à la main** — rien ne garantissait qu'elles décrivent encore la version
    installée (les empreintes ne couvraient que le `.js`). Pi-Web ajoute un pin
    des types (`frontend/src/vendor/holaf/holaf-types.json` : version dont le
    `.d.ts` reflète les types + empreinte) et un contrôle de désynchronisation
    dans `frontend/scripts/check-holaf-vendor.mjs`. À généraliser aux autres
    hôtes si l'un d'eux passe un jour à TypeScript ; Blobby, Yuki et Docky, en
    JS, n'ont pas cette dette.
15. **Clés sans préfixe `chat`** (`toolchip`, `statusline`, `error`) : à
    trancher **avant** que d'autres hôtes ne s'y pincent (renommer une clé de
    manifeste casse les manifestes locaux). **Quatre** hôtes y sont désormais
    pinnés (`chatactions`, lui, porte bien le préfixe).
16. **Documentation du dépôt en retard** : le tableau de `holaf-lib/README.md`
    annonce « 15 briques au total » alors que `manifest.json` en compte **29**
    (dont les **11** briques chat) et n'énumère ni `charts` ni aucune brique
    chat ; `docs/spec-chat/` ne couvre que 2 briques (02-chat-turn,
    03-chat-markdown), pas les 9 autres.
17. **Diffs non commités** (vérifié le 15/12) : **Docky** porte le lot 4
    **client** non commité (`orchestrator/app/static/js/chat.js`,
    `orchestrator/tests/headless/chat.mjs` — le lot 3 serveur, lui, est dans
    `8d4989a`), et **`holaf-lib`** porte ces deux documents (`docs/chat-bricks.md`,
    `docs/chat-bricks-status.md`). `Yuki` (`fa66312`), `Pi-Web` (`8dd6b95`) et
    `ComfyUI-AI-Helper` (`fd0429d`) ont leur arbre **propre** : leur travail est
    commité. Point de reprise n° 1 : relire et committer Docky lot 4 + la doc.

### P4 — Dettes de banc (méthode)

18. **8 harnais de mutation ont le défaut corrigé chez Yuki** (baseline non
    vérifiée → une mutation est déclarée « détectée » **gratuitement**, puisque
    le banc échouait déjà avant elle) : dans `/projects/.aih_tmp/` —
    `accents_e2e`, `comparer_path_mutate`, `dl_stall`, `wf_legacy_refs`,
    `mb_repro`, `blobby_chat_lots` (×2 : `mutate.py` et `mutate_backend.py`),
    `libry_mut`. À reprendre selon le motif du banc de Blobby
    (`blobby405/mutate.py`) : **la baseline doit être verte** avant de muter,
    sinon le harnais ne mesure rien.
19. **Un stub de SDK doit reproduire ses cas dégénérés** : c'est la leçon du
    correctif Yuki (D17) — le stub `navigateTree` ne reproduisait pas le retour
    anticipé du SDK, et le test certifiait un scénario que la production
    n'emprunte jamais.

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
- `docs/chat-bricks-status.md` — journal des sessions (entrées du 14/12 et du
  15/12) et point de reprise.
- Côté **Docky** (hors de ce dépôt, sources de deux décisions ci-dessus) :
  `docs/markdown-rendering.md` (le renderer maison, seule barrière XSS) et
  `docs/chat-streaming-etat.md` (audit des 6 divergences, boucle d'outils
  unique, briques évaluées).
- Côté **Yuki** : `src/pi/sdk-host.ts` (`rewindLeafBeforeEntry`, D17) et
  `tests/pi/sdk-host-retry.test.ts` (le banc qui relit le JSONL).
