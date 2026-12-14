# Journal de la session de nuit — famille de briques chat

**Nature :** session autonome de nuit (utilisateur absent), relecture au matin.
**Périmètre touché :** `holaf-lib` en **création de documentation**
(`docs/chat-bricks.md`, ce fichier) + **correction de 2 descriptions** du
`manifest.json`. Les deux dépôts hôtes ont ensuite été touchés par le **paquet
final** (fenêtre de test de Yuki, avertissement de quota de Blobby, exécution
des suites) : voir **§ 5**.
**Aucun commit, aucun `checkout`/`stash`/`reset`.**

> § 1 à § 4 décrivent le périmètre initial de la nuit (docs + manifeste).
> **§ 5** est le paquet final : audit, exécution des tests, corrections et
> liste des fichiers à committer.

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
