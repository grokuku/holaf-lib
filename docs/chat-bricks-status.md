# Journal — famille de briques chat

Ce fichier est le **journal des sessions** consacrées à la famille chat de
`holaf-lib` : nuit de création ( § 1 à § 5 ), mise à jour du **14/12** (§ 6,
trois hôtes), mise à jour du **15/12** (§ 7, arrivée de **Docky**, 4ᵉ chat).
Chaque entrée est datée et **ne réécrit pas** les précédentes.

**Nature (entrée initiale) :** session autonome de nuit (utilisateur absent),
relecture au matin.
**Périmètre touché (nuit) :** `holaf-lib` en **création de documentation**
(`docs/chat-bricks.md`, ce fichier) + **correction de 2 descriptions** du
`manifest.json`. Les deux dépôts hôtes ont ensuite été touchés par le **paquet
final** (fenêtre de test de Yuki, avertissement de quota de Blobby, exécution
des suites) : voir **§ 5**.
**Aucun commit, aucun `checkout`/`stash`/`reset`** — sur aucune des entrées.

> § 1 à § 4 décrivent le périmètre initial de la nuit (docs + manifeste).
> **§ 5** est le paquet final : audit, exécution des tests, corrections et
> liste des fichiers à committer.
> **§ 6** : entrée du 14/12 (trois hôtes : `×N`, carte d'erreur, retry).
> **§ 7** : entrée du 15/12 (4ᵉ chat Docky, boucle d'outils unique, correctif
> Yuki, dettes connues).

---

## 1. Chantiers de la nuit

| # | Chantier | Statut | Preuve dans le code |
| --- | --- | --- | --- |
| 1 | Pièces jointes et images dans Blobby (composer + blocs de fil) | **terminé** | `js/blobby_companion.js` : `_blobbyPrepareAttachments`, `_blobbyCreateAttachmentEls`, `HolafChatBlock.createImageBlock`/`createFileBlock` ; composer monté avec `attachments: true`, `uploadFile` local, `injectStyles: false` (feuille partagée avec la popup) ; banc hôte `js/test_blobby_attachments.mjs` |
| 2 | Appels d'outils dans Yuki (pastilles) | **terminé** | `public/ui/tool-chip.js` : adaptateur au-dessus de `toolchip` **0.2.0 mode DOM** (`createToolChip`, `collapsedStyle`/`expandedStyle` vides, classes `tool-chip*` de Yuki), `restore()` depuis le transcript ; importé par `public/ui/app.js` |
| 3 | Carte d'erreur + bouton « Réessayer » dans Blobby | **terminé** | `HolafChatError.renderErrorCard` via `_blobbyErrorCardHtml` ; délégation `_blobbyWireErrorRetry`, activation `_blobbySyncErrorRetry`, rejeu `_blobbyRetryLastTurn` ; banc hôte `js/test_blobby_chat_error_card.mjs` |
| 4 | Rattrapage du vendor ComfyUI-AI-Helper (22 briques) | **terminé** | `js/vendor/holaf/holaf-manifest.json` : 22 clés, versions **identiques** au manifeste central (`toolchip` 0.2.0 inclus), fichiers à plat |
| 5 | Relecture des diffs risqués (Yuki, ComfyUI-AI-Helper) | **en cours, hors périmètre de cette session** | aucun fichier de ces deux dépôts n'a été touché cette nuit par la présente session |
| 6 | Documentation d'ensemble de la famille chat | **terminé cette nuit** | `docs/chat-bricks.md` (créé) : but, tableau des 11 briques, matrice d'adoption, 12 décisions, 12 points ouverts, conventions d'ajout |
| 7 | Vérification des 11 descriptions du manifeste | **terminé** | `manifest.json` : 2 descriptions corrigées (§ 2), versions inchangées |

Rien n'a été **abandonné** dans le périmètre chat. Deux choses ont été
**volontairement non faites** sur consigne : aucune brique ni aucun test
modifié, aucune suite de tests lancée.

---

## 2. Écarts trouvés dans le manifeste (corrigés, versions intactes)

| Brique | Écart | Correction |
| --- | --- | --- |
| `statusline` | La description annonçait « n'injecte la feuille que si demandé (`injectStyles`/`configure`) ». **Faux** : `createStatusLine` n'injecte **jamais** ; seul un `ensureCss(doc, nonce, classNames)` de l'hôte injecte, et le drapeau `injectStyles` de `configure()` est écrit sans être lu. Elle citait aussi `sendButtonState(active)` alors que la signature est `sendButtonState(active, labels)`. | Description réécrite sur le comportement réel (`0.1.0` inchangée). |
| `chatscroll` | Phrase cassée : « seuils seuil d'apparition 80 px ». | « seuils : apparition du bouton 80 px / proximité 48 px / geste 12 px ». |

Les 8 autres descriptions (`chatturn`, `chatmarkdown`,
`chatcontextbar`, `chatdiscussions`, `toolchip`, `error`, `chatcomposer`,
`chatblock`) ont été relues et sont exactes après les évolutions (le passage de
`toolchip` en 0.2.0 y est bien décrit : arbre interne, état de pliage, classes
injectées, aucun CSS).

---

## 3. Ouvert — point de reprise demain matin

Par ordre de valeur (le détail et les preuves sont dans `docs/chat-bricks.md` §5) :

1. **Décider du sort des images jointes côté modèle.** Le composer expose bien
   `getAttachments()`, mais Blobby n'envoie au LLM qu'une **ligne de texte**
   (« image : nom ») — aucun octet d'image. Décision à prendre : base64 dans le
   prompt, route multimodale, ou limite assumée et affichée à l'utilisateur.
2. **Relayer le bouton « Réessayer » dans la popup miroir.** La page
   `/aih/blobby/mirror` ignore tout `<button>` sauf `button[data-undo-id]` :
   la carte d'erreur y est inerte. Le panneau, lui, sait rejouer le dernier
   tour.
3. **Trancher le nommage des clés** `toolchip`, `statusline`, `error` (sans
   préfixe `chat`) **avant** qu'un autre hôte ne s'y pinne : renommer une clé
   casse les manifestes locaux.
4. **Harmoniser la résolution des libellés** : `chatturn` n'appelle que
   `labels.retry` et laisse les autres libellés bruts (fonctions) dans
   `activityLabel` — chaque hôte doit les évaluer lui-même.
5. **Yuki** : aucun retry/régénération de tour, et 4 équivalents locaux de
   briques chat encore en place (`markdown.js`, `scroll-button.js`,
   `*-block.js`, `sessions-panel.js`).

---

## 4. Limites assumées de cette session

- **Documentation écrite sans exécuter les suites** (consigne de nuit) : les
  affirmations sur les tests se limitent à l'**existence** des fichiers
  (11 suites unitaires dans `holaf-lib`, 25 bancs `js/test_blobby*.mjs` côté
  hôte) — aucun résultat de test n'est certifié ici.
- **Matrice d'adoption établie par lecture**, pas par exécution : manifestes
  locaux des trois hôtes + recherche des symboles (`HolafChat*`,
  `HolafDiscussions`) dans leur code. Une brique peut être vendorisée sans être
  utilisée : c'est précisément ce que la matrice distingue.
- **Les chantiers 1 à 4 sont constatés dans le code**, pas rejoués cette nuit ;
  la relecture des diffs risqués (chantier 5) reste à faire par l'utilisateur.
- **L'écart `statusline` est documenté, pas corrigé** : corriger le drapeau
  `injectStyles` demanderait de modifier la brique (hors périmètre), et le
  comportement actuel est sans effet de bord (aucun hôte ne compte dessus).
- Le tableau de `holaf-lib/README.md` reste en retard (il annonce 15 briques,
  sans `charts` ni brique chat) : signalé, non modifié.

---

## 5. Paquet final — audit de nuit, exécution et clôture

Section écrite en **dernier paquet** de la nuit : elle corrige le point 1 des
limites ci-dessus (les tests ont fini par être **exécutés**) et liste ce qui
reste à relire au matin.

### 5.1 Résultat de l'audit

| Dépôt | Verdict de l'audit (par lecture) | Confirmé par EXÉCUTION |
| --- | --- | --- |
| `Yuki` | **PRÊT** | **OUI** — `npx vitest run tests/ui tests/pi tests/gateway/ws` : **151 fichiers / 1657 tests, 0 échec** (40,8 s). |
| `ComfyUI-AI-Helper` | **PRÊT** | **OUI** — les 4 bancs de la zone chat passent (détail § 5.3). |
| `holaf-lib` | doc + manifeste cohérents | **NON** — aucune suite `holaf-lib` lancée (hors périmètre de la nuit, inchangé). |

Ce qui **n'a pas** été vérifié, ni par lecture ni par exécution : la suite
complète de l'un ou l'autre dépôt (interdiction explicite), les parties
Python du pack (backend intouché), et le rendu réel dans ComfyUI (aucune
instance lancée cette nuit).

### 5.2 Les deux corrections de ce paquet

1. **Yuki — fenêtre de test trop serrée** (`tests/ui/run-stats.test.ts`) : le
garde-fou statique `/function applyTranscript[\s\S]{0,600}stopLiveStats\(\)/`
laissait **30 caractères** de marge (le code réel en fait ~570) : la prochaine
insertion dans `applyTranscript` cassait le test **sans régression réelle**.
Borne portée à `{0,1000}`, **ce que l'assertion vérifie est inchangé**
(`stopLiveStats()` toujours cherché APRÈS `function applyTranscript`), avec un
commentaire d'une ligne rappelant que la borne est une **marge, pas une
mesure**.
2. **ComfyUI-AI-Helper — échec de quota SILENCIEUX** : quand la purge des
images (`_blobbyPurgeOldestImage`, 24 tentatives) ne suffit pas (> 24 figures,
ou une seule image plus grosse que le quota), `_blobbyWriteConfig` renvoyait
`false` et `_blobbySetAll` **ignorait** le retour : l'utilisateur croyait son
message enregistré, il était perdu au rechargement. Désormais `_blobbySetAll`
appelle `_blobbyWarnPersistFailed()` → toast d'avertissement
(`bl.persist.failed`, **FR + EN**, parité 1593/1593 vérifiée) via le pont
`showToast` (`js/aih_toast_bridge.js`). Détails d'implémentation :
   - l'envoi du message n'est **jamais** bloqué (aucune exception, aucun retour) ;
   - le toast vit dans `.holaf-toast-container` monté sur `document.body` : il
     n'entre **jamais** dans `#blobby-chat-msgs`, donc jamais dans l'historique
     persisté (`container` passé à `null` : pas de repli dans le fil, exprès) ;
   - **une seule alerte par 60 s** (`BLOBBY_PERSIST_WARN_COOLDOWN_MS`) : un tour
     qui échoue ne doit pas empiler des toasts.

### 5.3 Bancs exécutés (zone chat de Blobby)

| Banc | Groupes d'assertions | Résultat |
| --- | --- | --- |
| `js/test_blobby_chat_mirror.mjs` | 9 | **PASS** (exit 0) |
| `js/test_blobby_chat_window_parity.mjs` | 6 | **PASS** (exit 0) |
| `js/test_blobby_chat_error_card.mjs` | 8 | **PASS** (exit 0) |
| `js/test_blobby_attachments.mjs` | 4 | **PASS** (exit 0) |

Le banc `test_blobby_attachments` (d) couvre la purge de quota ; il ne
couvre **pas** le cas « purge insuffisante » : le toast ajouté ce paquet n'a
pas de test dédié (ajouter un banc le lendemain demanderait de simuler un
`setItem` qui refuse TOUTE valeur, y compris sans image).

### 5.4 Fichiers modifiés à ne PAS oublier au commit

**Yuki** (`/projects/chatbricks/Yuki`) —
modifiés : `public/ui/app.js`, `public/ui/styles.css`,
`public/ui/vendor/holaf/holaf-manifest.json`, `src/gateway/ws/protocol.ts`,
`src/gateway/ws/server.ts`, `src/pi/events.ts`, `src/pi/sdk-host.ts`,
`src/pi/types.ts`, `tests/gateway/ws/protocol.test.ts`, `tests/pi/events.test.ts`,
`tests/ui/run-stats.test.ts` ;
nouveaux : `public/ui/tool-chip.js`,
`public/ui/vendor/holaf/holaf-chat-toolchip.js`, `tests/ui/tool-chip.test.ts`.
À **exclure** du commit : `Yuki and Libs/.pi-web-linked` (modifié) et
`Yuki and Libs/ComfyUI-AI-Helper` (lien de workspace, non suivi).

**ComfyUI-AI-Helper** (`/projects/chatbricks/ComfyUI-AI-Helper`) —
modifiés : `js/aih_strings.js`, `js/blobby_companion.js`, `js/test_aih_icons.mjs`,
`js/vendor/holaf/holaf-fetch.js`, `js/vendor/holaf/holaf-icons.js`,
`js/vendor/holaf/holaf-modal.js`, `js/vendor/holaf/holaf-toast.js`,
`js/vendor/holaf/holaf-manifest.json` ;
nouveaux : `js/vendor/holaf/holaf-chat-block.js`,
`js/test_blobby_attachments.mjs`, `js/test_blobby_chat_error_card.mjs`.

**holaf-lib** — `manifest.json` (modifié, § 2) + `docs/chat-bricks.md` et
`docs/chat-bricks-status.md` (nouveaux).

Aucun fichier n'a été commité, aucun `checkout`/`stash`/`reset`/`restore`/
`clean` n'a été exécuté : les diffs sont **intactes** pour la relecture.

### 5.5 Les trois points à relire en priorité au matin

1. **`git diff` de `js/blobby_companion.js`** : c'est le seul fichier qui mêle
   plusieurs chantiers de la nuit (pièces jointes, discussions, carte d'erreur,
   quota). Vérifier en particulier que `_blobbyNotify(null, …)` dans
   `_blobbyWarnPersistFailed` est bien le comportement voulu (aucun repli dans
   le fil) et que le cooldown de 60 s n'est pas trop long pour l'usage réel.
2. **La fenêtre de test de Yuki** (`tests/ui/run-stats.test.ts`) : la borne
   `{0,1000}` reste une **marge** ; si `applyTranscript` grossit encore de
   ~400 caractères avant `stopLiveStats()`, c'est la **fenêtre** qu'il faudra
   repousser (ou supprimer la borne), pas l'assertion qu'il faudra affaiblir.
3. **La notification de quota** : la vérifier dans un vrai navigateur (le banc
   jsdom ne simule que la purge réussie). Scénario : coller 3 gros screenshots,
   saturer le quota, envoyer un message → un toast d'avertissement doit
   apparaître une seule fois, le message doit partir, et le rechargement doit
   perdre les images (pas les messages texte).


---

## 6. Entrée du 14/12 — les trois hôtes ont adopté `×N`, la carte d'erreur et le retry

Session de mise à jour **documentaire** (voir § 6.5 pour ce qui n'a pas été
touché). Aucun fichier de brique ni le manifeste central n'est modifié.

### 6.1 Ce qui est désormais INTÉGRÉ (et n'est plus « prévu »)

| Fonction | Hôte | Où, exactement |
| --- | --- | --- |
| Appels d'outils groupés **`×N`** | **les trois** | Blobby `js/blobby_companion.js` (en flux), Yuki `public/ui/tool-chip.js` (en flux), Pi-Web `frontend/src/utils/tool-call-groups.ts` (**au rendu**) — même brique `toolchip` 0.2.0, deux moments d'application (D13) |
| **Carte d'erreur typée** | Blobby + Yuki | Blobby : `renderErrorCard` ; Yuki : `public/ui/error-card.js`, qui consomme **la décision** de la brique (`describeError` : code, `kind`, `retryable`) et garde son DOM et ses libellés français |
| **Relance d'un tour** | Blobby + Yuki | Blobby : `_blobbyRetryLastTurn` (panneau) ; Yuki : `retryLastTurn` → `session.navigateTree` (D14) |

**Pi-Web a ÉVALUÉ ET REFUSÉ `error`** — décision écrite dans
`frontend/src/utils/llm-errors.ts` et synthétisée dans
`docs/chat-bricks.md` § 4 bis. Résumé : (1) la brique normalise un **code
canonique** qu'aucun producteur Pi-Web n'émet, Pi-Web classifie le **texte brut**
du fournisseur ; (2) `http_error` recouvrirait six `LlmErrorKind` et la brique
n'extrait ni statut HTTP, ni `ref`, ni rédaction des secrets, ni troncature du
détail ; (3) `describeError` rend des chaînes **anglaises** là où
`ProviderErrorCard` consomme des **clés i18n** + 4 arguments. Refus structurels
également documentés : `chatmarkdown`, `chatcomposer`, `chatblock`,
`statusline` (React garde son rendu ; doublons mieux testés). La sixième
(« `chatmessage` ») est depuis **supprimée** de la bibliothèque (décision
utilisateur : aucun consommateur dans les trois hôtes).

**Décision d'architecture à retenir** : le retry de Yuki passe par
`navigateTree` **exprès**. Renvoyer un `message` aurait dupliqué l'entrée
utilisateur dans le transcript **et** dans le JSONL de session (donc dans le
contexte du modèle) et, pendant un tour, aurait été injecté comme consigne.

### 6.2 Chiffres VÉRIFIÉS dans les manifestes locaux (et écarts trouvés)

Recomptés le 14/12 dans les trois `holaf-manifest.json` — et **non** recopiés
du présent journal :

| Hôte | Briques vendorisées | Dont famille chat | Écart avec ce que disait la doc |
| --- | --- | --- | --- |
| Blobby (`ComfyUI-AI-Helper/js/vendor/holaf/`) | **22** | **10 / 11** (`chatmessage` absente — brique supprimée depuis de la bibliothèque) | conforme (§ 1, chantier 4) |
| Yuki (`public/ui/vendor/holaf/`) | **6** (`fetch`, `modal`, `tokens`, `icons`, `toolchip`, `error`) | **2 / 11** | la doc annonçait « 5 briques, 1/11 (`toolchip`) » : `error` 0.1.0 manquait |
| Pi-Web (`frontend/src/vendor/holaf/`) | **6** (`viewport`, `toast`, `icons`, `tokens`, `charts`, `toolchip`) | **1 / 11** (`toolchip`, cœur pur) | la doc annonçait « 5 briques, 0/11 » : `toolchip` 0.2.0 manquait |

### 6.3 Reste à faire, actualisé

Retiré de la liste (fait) : « Yuki n'a pas de retry / de carte d'erreur » ;
« `chatmessage` n'a aucun consommateur » — la brique a été **supprimée** de la
bibliothèque (décision utilisateur).
Conservé, par ordre de valeur :

1. **Blobby n'envoie pas les images jointes au LLM** (une ligne de texte
   seulement) — décision produit à prendre.
2. **La popup miroir de Blobby ne peut pas relancer un tour** (elle n'écoute que
   `button[data-undo-id]`).
3. **`chatturn` : le chemin `retrying` n'est exercé par aucun hôte**
   (`retryStart` testé unitairement, jamais appelé) — les deux relances réelles
   repartent de l'hôte.
4. **`chatblock` n'a qu'un consommateur partiel** (Blobby, 2 blocs sur 4).
5. **Pi-Web ne voit pas ses sessions passées au format brique** : ses
   utilitaires maison (`day-separator`, `retry-banner`, `activity-label`,
   `context-usage`, `chat-scroll`) doublonnent encore des logiques portées.
6. **Dette `.d.ts` de Pi-Web** (traitée en parallèle de cette entrée) : les
   déclarations TypeScript des briques vendorisées sont écrites à la main et
   n'étaient couvertes par aucune empreinte. Pi-Web ajoute
   `frontend/src/vendor/holaf/holaf-types.json` (version dont le `.d.ts` reflète
   les types + empreinte du fichier) et un contrôle de désynchronisation dans
   `frontend/scripts/check-holaf-vendor.mjs` : un `.d.ts` manquant, édité sans
   réenregistrement, ou resté à une version antérieure à la brique **fait
   échouer le check** avec « VÉRIFIER LES TYPES ». Génération jamais
   automatique : `node scripts/generate-holaf-checksums.mjs --accept-types`,
   après relecture.
7. **Clés sans préfixe `chat`** (`toolchip`, `statusline`, `error`) : à trancher
   avant qu'un autre hôte ne s'y pinne. Note : **trois** hôtes y sont
   désormais pinnés — le renommage coûte donc plus cher qu'hier.
8. **`holaf-lib/README.md` toujours en retard** (« 15 briques », ni `charts` ni
   brique chat) : signalé depuis la session de nuit, toujours non modifié.

### 6.4 Tests

Aucune suite n'a été relancée pour cette entrée (travail documentaire +
garde-fou de vendor). État transmis par les sessions concernées : **Yuki 154
fichiers / 1683 tests OK** après l'adoption de `toolchip` 0.2.0, de `error`
0.1.0 et du retry `navigateTree` ; **Pi-Web** : `check-holaf-vendor` vert
(6 briques, 6 déclarations alignées) — la suite frontend complète n'a pas été
lancée ; **Blobby** : inchangé depuis la session de nuit.

### 6.5 Périmètre exact de cette entrée (fichiers)

Modifiés : `docs/chat-bricks.md`, `docs/chat-bricks-status.md` (ce fichier).
**Non modifiés** : `manifest.json`, `js/chat/*.js`, les README par brique, les
trois dépôts hôtes. Aucun commit, aucun `checkout`/`stash`/`reset`.

---

## 7. Entrée du 15/12 — le 4ᵉ chat (Docky) et l'unification de la boucle d'outils

Session de mise à jour **documentaire**. **Aucune brique modifiée, aucun
manifeste touché, aucun commit** (aucun `checkout`/`stash`/`reset`/`restore`/
`clean`).

### 7.1 Bilan : les quatre chats sont au même niveau

| Hôte | Briques chat | Carte d'erreur typée | Retry sans doublon | Pastilles d'outils `×N` |
| --- | --- | --- | --- | --- |
| Blobby (`ComfyUI-AI-Helper`) | **10** | oui | oui (panneau) | oui (en flux) |
| Yuki | **2** (`toolchip`, `error`) | oui | oui (corrigé le 15/12, § 7.4) | oui (en flux) |
| Pi-Web | **1** (`toolchip`, cœur pur) | non — refus assumé | retry React maison | oui (au rendu) |
| **Docky** (nouveau) | **6** (`chatcomposer`, `error`, `chatscroll`, `chatactions`, `toolchip`, `chatdiscussions`) | oui | oui (rejoue l'historique) | oui (en flux) |

**Bibliothèque `holaf-lib` : 11 briques chat** (29 briques toutes catégories
confondues, `manifest.json`) — les 11 fichiers de `js/chat/`. `chatmessage` reste
**supprimée**, `chatactions` n'est plus en réserve : Docky en est le **premier
consommateur** (copie par message).

**Point de reprise : rien de fonctionnel en attente.** Il reste les dettes
connues (§ 7.6) et le fait que **Docky lot 4** (client) et **cette doc** sont
non commités (§ 7.6, point 12).

### 7.2 Ce que Docky a intégré (4 lots, chat dans `orchestrator/app/static/js/chat.js`)

| Lot | Contenu | Briques / preuve |
| --- | --- | --- |
| 1 | **Entrée et sortie** : garde IME + Maj+Entrée par `resolveSubmitKey`, bouton ⏹ qui **abandonne** le tour (les 180 s du POST), carte d'erreur typée + retry qui rejoue l'**historique** sans dupliquer, scroll intelligent + bouton « descendre », copie par message | `chatcomposer`, `error`, `chatscroll`, `chatactions` |
| 2 | **Outils et discussions** : pastilles **dépliables** (arguments **et** résultats réels lus dans `data.history`, regroupement `×N`, table FR des **30** outils `DOCKY_CHAT_TOOL_LABELS`) ; multi-conversations persistées (plafonds **20/50**, dégradation **progressive** sur quota, repli sur JSON corrompu) | `toolchip`, `chatdiscussions` (`js/chat-discussions.js` : index + liste DOM) |
| 3 | **Serveur** : les **DEUX** boucles d'outils (POST et WS) fusionnées en **une seule** — `app/llm/turn.py:stream_turn` (générateur d'événements typés), `app/llm/events.py` (protocole), `app/llm/errors.py` (classifieur unique). **6 divergences résolues** (audit `docs/chat-streaming-etat.md` § 7.2) | garde-fou **AST** : `test_run_chat_does_not_reimplement_the_loop` + « seul `app.llm.turn` appelle `execute_tool` » |
| 4 | **Client** : le **WS `/api/chat/stream`** devient le chemin **PRINCIPAL** ; le POST reste un **REPLI EXPLICITE ET TESTÉ**, utilisé seulement si la socket **n'a jamais ouvert** (garde-fou 4 s, toast à l'appui). Jamais deux chemins concurrents. Texte brut pendant le flux, markdown **à la fin** (`markdownToHtml`, seule barrière XSS). `done.history` = source de vérité. `stop_reason: "aborted"` **ne produit PAS** de carte d'erreur | `chat.js` (`_runChatTurn` → `_runChatTurnWs` / `_runChatTurnPost`), `tests/headless/chat.mjs` |

**Décision d'architecture** (D16/D18) : **une seule boucle d'outils serveur**
pour les deux transports (`stream_turn`), c'est ce qui garantit que POST et WS ne
**rediverge pas** ; et le retry rejoue l'**historique**, jamais le message —
même esprit que D14 chez Yuki. Limite assumée : **un outil déjà lancé va au
bout** (annulation coopérative entre deux tours / deltas / outils seulement).

### 7.3 Les 4 refus de Docky (documentés dans § 4 bis)

| Brique | Pourquoi Docky refuse |
| --- | --- |
| `chatmarkdown` | renderer maison **XSS-safe** (`markdownToHtml`, `docs/markdown-rendering.md`) : le remplacer serait une migration sans gain ; texte brut pendant le flux, markdown à la fin → **barrière XSS unique** |
| `chatblock` | **aucun upload côté serveur, aucun chemin multimodal** (`attachments: false`) : zéro gain |
| `chatstatusline` | le panneau a **déjà** le spinner `#chat-loading` + les pastilles qui apparaissent en flux : libellé redondant |
| `chatturn` | sa machine à états duplique `chatBusy` + `_chatSocket` + `_chatAbort`, déjà couverts par les scénarios existants |

### 7.4 Yuki — correctif du doublon `user` dans le JSONL (bug de production)

**Bug** : après un retry sur un prompt **rejeté sans réponse assistant**, le JSONL
contenait **deux entrées `user`** pour un seul message envoyé (visible à la
reconnexion), alors que le miroir n'en montrait qu'une. Cause : `navigateTree`
est un **NO-OP** quand la feuille **est déjà** le message visé (retour anticipé du
SDK, `{cancelled:false}` sans rien déplacer) — le prompt rejoué devenait un
enfant du message rejeté.

**Correctif** (`src/pi/sdk-host.ts`) : remontée **manuelle** d'un cran
(`rewindLeafBeforeEntry` : `branch(parentId)`/`resetLeaf()` **et** reconstruction
de `session.agent.state.messages`), filtre des prompts **synthétiques**
(`isSyntheticUserText`), assertion de cohérence miroir ↔ branche
(`logger.warn("pi.retry.transcript.desync")`).

**Leçon méthodologique** : le test du dépôt **masquait** le bug parce que son stub
`navigateTree` ne reproduisait pas le **retour anticipé** du SDK. Un stub doit
reproduire les cas **dégénérés** du SDK ; le banc réécrit persiste réellement via
le `SessionManager` et relit le JSONL (`tests/pi/sdk-host-retry.test.ts`).

### 7.5 Chiffres VÉRIFIÉS dans les manifestes locaux (et écarts trouvés dans la doc)

Recomptés le 15/12 dans les quatre `holaf-manifest.json` + le `manifest.json`
de `holaf-lib` :

| Source | Briques | Dont chat | Écart avec ce que disait la doc |
| --- | --- | --- | --- |
| `holaf-lib/manifest.json` | **29** | **11** (les 11 de `js/chat/`, 11 suites Vitest) | la doc disait « 10 suites unitaires » et « 10 briques » dans ses remarques transverses (comptées avant l'arrivée de `chatactions`) → corrigé |
| Blobby | **22** | **10** (toutes sauf `chatactions`) | la doc disait « 10/11 toutes sauf `chatmessage` » : `chatmessage` n'existe plus dans la bibliothèque, **le manquant est `chatactions`** → corrigé |
| Yuki | **6** | **2** (`toolchip` 0.2.0, `error` 0.1.0) | conforme |
| Pi-Web | **6** | **1** (`toolchip` 0.2.0, cœur pur) | conforme |
| **Docky** | **11** (`modal`, `toast`, `fetch`, `icons`, `tokens` + 6 chat) | **6** | **absent de la doc** (`Docky/orchestrator/app/static/vendor/holaf/holaf-manifest.json` + `holaf-checksums.json`) |

Total chat vendorisé : **19** (10 + 2 + 1 + 6). Autres écarts corrigés dans
`chat-bricks.md` : la liste des noms globaux omettait `HolafChatActions`, le
décompte « 7 clés préfixées `chat` / 3 sans » est désormais **8 / 3**, et les
feuilles de style sont **5** briques auto-injectées (et non 4).

### 7.6 Reste à faire, actualisé

Retiré (fait) : « les trois hôtes ont `×N`/carte d'erreur/retry » → **les quatre** ;
« `chatactions` n'a aucun consommateur » → **Docky** ; « Yuki n'a pas de retry » →
fait et corrigé.

Conservé / ajouté (détail dans `docs/chat-bricks.md` § 5) :

1. **Blobby n'envoie pas les images jointes au LLM** (une ligne de texte
   seulement) — décision produit à prendre.
2. **La popup miroir de Blobby ne peut pas relancer un tour.**
3. **`chatturn` : le chemin `retrying` n'est exercé par aucun hôte** (Docky l'a
   même refusée explicitement).
4. **`chatblock`** n'a qu'un consommateur partiel (Blobby, 2 blocs sur 4).
5. **Pi-Web ne voit pas ses sessions passées au format brique** (choix) ;
   utilitaires maison toujours en double.
6. **Fenêtre d'un tick sur la relance** (`agent_settled` → finalisation du run,
   Pi-Web) : la relance est refusée pendant ce tick — asymétrie bénigne,
   documentée. *(Le brief l'attribuait à Docky : vérification faite, aucun
   `agent_settled` dans Docky, dont le protocole est
   `token/tool_call/tool_result/done/error`.)*
7. **Un outil déjà lancé va au bout** (limite serveur, vraie des deux côtés :
   Docky et Blobby).
8. **Dette `.d.ts` de Pi-Web** (traitée en parallèle) : `holaf-types.json` +
   contrôle dans `check-holaf-vendor.mjs`. Blobby, Yuki et Docky (JS) n'ont pas
   cette dette.
9. **Clés sans préfixe `chat`** (`toolchip`, `statusline`, `error`) : quatre
   hôtes y sont désormais pinnés — le renommage coûte encore plus cher.
10. **`holaf-lib/README.md` toujours en retard** (« 15 briques » ; le manifeste
    en compte **29**, dont 11 chat).
11. **8 harnais de mutation faussés** dans `/projects/.aih_tmp/`
    (`accents_e2e`, `comparer_path_mutate`, `dl_stall`, `wf_legacy_refs`,
    `mb_repro`, `blobby_chat_lots` ×2, `libry_mut`) : **baseline non vérifiée**
    → mutations déclarées « détectées » **gratuitement** (même défaut que celui
    corrigé chez Yuki).
12. **Diffs non commités** (vérifié le 15/12 par `git status`, lecture seule) :
    **Docky** — lot 4 **client** (`orchestrator/app/static/js/chat.js`,
    `orchestrator/tests/headless/chat.mjs` ; le lot 3 serveur est commité dans
    `8d4989a`) ; **`holaf-lib`** — ces deux documents. `Yuki` (`fa66312`),
    `Pi-Web` (`8dd6b95`), `ComfyUI-AI-Helper` (`fd0429d`) ont leur arbre **propre**,
    leur travail est commité. *(Le brief annonçait « rien n'est commité sur les
    5 dépôts » — ce n'est plus vrai que pour Docky + holaf-lib.)* **Point de
    reprise n° 1** : relire et committer Docky lot 4 puis la doc.

### 7.7 Tests (état transmis par les sessions concernées)

Aucune suite n'a été relancée pour cette entrée (travail documentaire). État
transmis : **Docky pytest 951 verts**, **banc headless CDP
`orchestrator/tests/headless/chat.mjs` 29/29** (6 scénarios de baseline `B1-B6`
+ 23 `F0-F22`, fonctionnalités **capability-gated**), **check vendor 11 briques**
vert (empreintes dans `holaf-checksums.json`) ; Yuki et Pi-Web inchangés depuis
l'entrée du 14/12.

### 7.8 Périmètre exact de cette entrée (fichiers)

Modifiés : `docs/chat-bricks.md`, `docs/chat-bricks-status.md` (ce fichier)
uniquement. **Non modifiés** : `manifest.json`, `js/chat/*.js`, les README par
brique, `tests/`, et les cinq dépôts hôtes. Aucun commit.
