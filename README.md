# holaf-lib — briques maison (JS & Python), versionnées par brique

## C'est quoi, ce kit ?

**holaf-lib** (anciennement *holaf-ui*) est une petite boîte à outils de
briques écrites à la maison (JavaScript et, depuis la brique `notify`,
Python). Chaque **brique** = **un seul fichier** (`.js` ou `.py`), autonome,
sans dépendance à installer : on le copie dans un projet, et ça marche.

L'idée : quand on retrouve les mêmes besoins dans plusieurs projets (afficher
une modale, une fenêtre déplaçable, un toast…), au lieu de copier-coller du
code au cas par cas, chaque besoin devient une brique propre, **versionnée
par brique**, documentée ici, puis **copiée (pinnée)** dans les projets qui en
ont besoin.

Chaque brique est accompagnée de sa propre documentation détaillée dans le
dossier de son rayon (ex. `js/README-holaf-modal.md`,
`python/README-holaf-notify.md`).

## Versionnement PAR BRIQUE (copie pinnée + manifest)

On ne « synchronise » pas en bloc avec un symlink. Chaque brique a **sa propre
version** (ex. `modal 0.8.0`). Quand un projet prend une brique, il en reçoit
une **copie pinnée** (figée) dans `vendor/holaf/`, et sa version est notée dans
le **manifest local** du projet : `vendor/holaf/holaf-manifest.json`.

Le dépôt central a son **manifest central** `manifest.json` qui liste chaque
brique avec sa version et son fichier :

```json
{
  "name": "holaf-lib",
  "bricks": {
    "modal":   { "version": "0.8.0", "file": "js/holaf-modal.js",   "category": "component",  "description": "…" },
    "toast":   { "version": "0.8.0", "file": "js/holaf-toast.js",  "category": "component",  "description": "…" },
    "fetch":   { "version": "0.2.1", "file": "js/holaf-fetch.js",  "category": "logic",      "description": "…" },
    "viewport": { "version": "0.1.3", "file": "js/holaf-viewport.js", "description": "…" },
    "tokens":  { "version": "0.6.0", "file": "js/holaf-tokens.js", "category": "foundation", "description": "…" }
  }
}
```

Le champ `category` documente le **rôle** d'une brique : `component` (comportement/UI,
la majorité — 19 briques), `logic` (calcul/données purs, sans DOM — 7 briques) ou
`foundation` (pose des variables globales — seul `tokens`, voir
« Brique fondation : tokens ») ; 2 briques (`viewport`, `notify`) n'en portent pas.

Grâce à ça, le script `holaf` sait :
- quelle version une brique **devrait** avoir (manifest central),
- quelle version un projet **a réellement** (manifest local du projet),
- si un projet est à jour (`check`) ou en retard, et permet de **mettre à jour**
  (`upgrade`) ou de **remonter une amélioration** (`adopt`).

## Les briques

| Brique     | Fichier             | Version | Statut     | Rôle                                                              |
|------------|---------------------|---------|------------|-------------------------------------------------------------------|
| modal      | `js/holaf-modal.js` | 0.8.1   | ✅ prête   | Modales, alertes, confirmations, saisies, écrans d'attente (busy), **12 thèmes `<famille>-<mode>` V2** (miroirs de `HolafTokens` 0.6.0, variante C) + 4 alias remappés, fenêtre (drag/resize/persistance/zoom), **modale à contenu libre** (`open` + `actions`, bouton submit hors-form via `form=`), **mode CSS externe** (`getCss()` + `injectStyles`). **0.8.0 (SÉCURITÉ)** : option `contentHtml` — `content` en string n'est plus du HTML par défaut *implicite* (`contentHtml: false` = affichage littéral via `textContent`), défaut `true` conservé pour ne pas casser les hôtes + `console.warn` unique sur la forme risquée ; `ctrl.setContentHtml(flag)` |
| toast      | `js/holaf-toast.js` | 0.8.1   | ✅ prête   | Notifications flottantes empilées (4 types à fond teinté avec fallback, position configurable, 6 positions animées, empilement adapté, **12 thèmes `<famille>-<mode>` V2** cohérents avec `HolafTokens` 0.6.0, pause au survol, actions, aria-live, id métier, progression manuelle), **mode CSS externe** (`getCss()` + `injectStyles`) |
| fetch      | `js/holaf-fetch.js` | 0.2.2   | ✅ prête   | Wrapper HTTP maison (JSON blindé, erreurs typées, timeout, retry, auth enfichable bearer/CSRF/custom, options natives, configure). **0.2.1 (CORRECTIF)** : une réponse SANS corps (204/205/304, ou 2xx au corps vide même en `Content-Type: application/json`) résout `null` au lieu de lever « réponse non-JSON » ; le JSON malformé sur un corps non vide lève toujours. Aucun changement d'API |
| viewport   | `js/holaf-viewport.js` | 0.1.3 | ✅ prête | Géométrie + interactions de viewport image (zoom/pan/fit, zoom-to-cursor, clamps, mode content & headless, SANS rendu ni CSS) |
| notify     | `python/holaf-notify.py` | 0.1.0 | ✅ prête | 1ʳᵉ brique **Python** (rayon `python/`, stdlib pur) : notifie OpenClaw via `POST /hooks/wake` (Bearer `hooks.token`), payload `{text, mode}`, résumé clé=valeur, retry léger (3×, 1s/2s/4s, réseau/5xx) |
| color      | `js/holaf-color.js`  | 0.1.2 | ✅ prête | Utilitaires couleur en PUR JS, SANS DOM ni CSS (hex↔rgb↔hsl, mix, lighten/darken, contraste WCAG, `generateTheme`, `generateFamily`) |
| tokens     | `js/holaf-tokens.js` | 0.7.0 | ✅ prête | **Brique FONDATION** : la SEULE à poser les vars `--holaf-*` sur `:root` (thème global, opt-in explicite). **Catalogue à 2 axes** : 6 familles × clair/sombre (12 presets `corail`/`ambre`/`emeraude`/`turquoise`/`amethyste`/`neutre`) aux valeurs **figées en hex** + 4 alias **remappés** (`dark`/`light`→amethyste, `midnight`→amethyste-dark, `slate`→neutre-dark) ; **table `MIGRATIONS`** exportée pour les hôtes. **0.6.0 (VARIANTE C, RUPTURE de valeurs)** : les 6 familles couleur partagent des **surfaces gris neutre (chroma 0)** sur une **rampe de profondeur unique** — la distinction repose **uniquement sur l'accent** (inchangé). **Garde repensée** : le contrôle « écart de FOND ≥ 0,040 entre familles » (faux par construction) est **remplacé** par deux invariants — surfaces **neutres** (chroma ≤ 0,010) et **rampe partagée** (ΔEok ≤ 0,015) — l'écart d'**accent** (≥ 0,040), le texte **et le texte atténué**/fond ≥ 4,5:1, et la **profondeur** ≥ seuil restant contrôlés. **0.4.1 (PATCH de valeur)** : 6 `text-muted` corrigés pour l'AA 4,5:1 sur les 4 paliers. **0.7.0 (OPT-OUT, défaut inchangé)** : `configure({ autoRoot: false })` ou attribution `data-holaf-auto="false"` sur `<html>` désarme l'application automatique du preset initial au chargement (inclure la brique repeint la page par défaut — comportement inchangé) ; plus aucun `<style>` vide injecté. Conserve de la 0.3.0 : **23 clés optionnelles** (halos, gradients, chrome, états `ok`/`warn`, identité), **registre de packs hôte** (`registerPreset`/`updatePreset`/`unregisterPreset`/`getPreset`/`alpha`), **purge par possession d'ensemble** et **fichier classic-compatible** — voir section dédiée |
| ambient    | `js/holaf-ambient.js` | 0.3.0 | ✅ prête | Fonds animés canvas (waves/particles/aurora) : rubans liquides, halos en profondeur, nappes transparentes ; `density` = curseur d'intensité, `blur` global, `elementCount` exposé, animation dt (indépendante du framerate), options perf **`scale`** (résolution du buffer interne + upscale compositeur) et **`fps`** (plafond de framerate), brique sans style (l'hôte fournit le canvas) |
| icons      | `js/holaf-icons.js` | 0.1.11 | ✅ prête | 143 icônes SVG en trait (style Feather ; tracés Feather MIT, Tabler MIT, Lucide ISC), zéro CSS, `stroke=currentColor` ; tracés cherchables via [icons0.dev](https://icons0.dev/) (moteur multi-collections, licence selon la collection d'origine — collections **permissives** uniquement) |
| collection | `js/holaf-collection.js` | 0.2.1 | ✅ prête | Cœur de **données PUR** (sans DOM ni CSS) pour liste paginée virtualisée : tableau creux, cache de fenêtres (`window`/`append`), réconciliation incrémentale (`insertTop`/`removeByIds`/`applyDelta`, seuil de suppression de masse), **timeout + retry bornés** de `fetchPage`. **0.2.0 (CORRECTIF)** : la frontière du mode `append` est la fin du **préfixe contigu chargé** (jamais `length`, que `insertTop`/`removeByIds` portaient au total serveur — `missingStarts` devenait aveugle et la galerie empilait des squelettes) ; `length` reste borné au dernier index défini + 1 ; une promesse de `fetchPage` qui ne résout jamais est abandonnée au timeout (`'error'` + `timedOut`). Mode `window` inchangé |
| thumbcache | `js/holaf-thumbcache.js` | 0.1.1 | ✅ prête | Cache + ordonnanceur de vignettes **PUR** (sans DOM ni CSS) : LRU à éviction (revoke des blobs), concurrence bornée, dédup des requêtes en vol, prefetch basse priorité, timeout + retries bornés, protocole `202` + `Retry-After`, priorisation des vignettes visibles |
| virtualgrid | `js/holaf-virtual-grid.js` | 0.1.0 | ✅ prête | Grille virtualisée **DOM GÉNÉRIQUE** et instanciable : layout (colonnes/gap/aspect/buffer), pool de cellules recyclées + squelettes, resize avec ancrage de rangée, sélection mono/multi (shift/ctrl), navigation clavier et scroll/alignement |
| lightbox   | `js/holaf-lightbox.js` | 0.2.0 | ✅ prête | Visionneuse plein écran/inline **GÉNÉRIQUE** et instanciable : machine à états idle⇄zoom⇄fullscreen avec restauration de la vue source, navigation item→item et grille, préchargement des suivants, clavier, délégation zoom/pan à `HolafViewport` |
| infopane   | `js/holaf-infopane.js` | 0.1.0 | ✅ prête | Panneau d'informations média **GÉNÉRIQUE** et instanciable : états vide/chargement/erreur/prêt, champs label/valeur, blocs de texte copiables, actions par bloc ou globales (source injectée) |
| gallery    | `js/holaf-gallery.js` | 0.1.0 | ✅ prête | **LE CONTRAT COMMUN de galerie média**, en code **PUR** (sans DOM, sans CSS, sans transport) : schéma d'item canonique (`path_canon` = clé opaque chemin local ou `srv:<id>`, `server_id`, `filename`, `subfolder`, `format`, `mtime`, `size_bytes`, `kind`, `is_trashed`, `status`, `favorite`, `tags`, `has_prompt`, `has_workflow`, `created_at`, `width`/`height`, `duration_ms`/`codec`, `source_id`) + `normalizeItem(raw, {source_id})` qui accepte les **deux schémas réels** (ligne locale `query_fields` du pack, item serveur `_media_json`) et déduit la source à défaut ; **matrice de 15 capacités** (13 booléens + `searchScopes`/`sortOptions` en listes fermées) avec la règle « l'UI dérive TOUT des capacités, jamais de l'identité de la source » (`deriveButtons`/`enabledButtons`) ; vocabulaire de **filtres/tri** aligné sur `buildMediaListQuery` (`filename_search`, `prompt_search`, `workflow_search`, `tags`, `subfolders` `root`/`trashcan`, `kind`, `status`, `from`/`to`, `favorite` tri-état, `sort`, `page`, `limit`) → `buildQuery` + `queryToPairs`, **union fermée des 6 tris serveur** avec sous-ensemble déclaré par provider et repli sur le défaut ; **dispatch d'action null-safe** (action absente / capacité `false` → `null`, jamais d'exception) + `defineSource` |
| qrcode     | `js/holaf-qrcode.js` | 0.1.0 | ✅ prête | Générateur de QR codes **AUTO-HÉBERGÉ** (zéro dépendance, zéro requête réseau) : ISO/IEC 18004 mode byte UTF-8, versions 1-40, correction L/M/Q/H, masque par pénalités, rendu SVG (1 path)/canvas/dataURL |
| imageeditor | `js/holaf-image-editor.js` | 0.1.0 | ✅ prête | **Noyau de calcul PUR** d'un éditeur d'image (aucun DOM, aucun réseau, aucune clé i18n) : schéma `.edt` v2 repris tel quel + migration idempotente, `validateEdits` à codes stables, `buildPipeline` (passes tonales ordonnées puis effets spatiaux, crop en dernier), `resolveCrop`, spécification normative tranchée (arrondi half-up, Rec.601, pivot 128) et `PARITY_SPEC`/`PARITY_CASES` pour la parité JS↔Python |
| imagegen   | `js/holaf-imagegen.js` | 0.1.0 | ✅ prête | **Panneau « générer une image »**, purement interface et générique : champ scène (textarea), sélecteurs format/style **injectés**, bouton Générer, bouton Annuler, statut (`role=status`), erreur (`role=alert`), résultat (image + légende + bouton Ouvrir optionnel). **Cœur PUR** (`STATES`, `normalizeOptions`, `createState`, `reduce(state, action)`, `canGenerate`, `composeRequest(state, {compose})`, `normalizeResult`, `normalizeError`) + rendu DOM `HolafImagegen.create(container, options)` → `{ getState, setState, setScene/setFormat/setWorkflow, setResult, setError, cancel, reset, getRequest, focusScene, on/off, destroy }`. États `idle` → `running` → `ready` \| `error` ; formulaire **verrouillé** pendant `running` ; résultat/erreur **périmé** ignoré (`AbortSignal` par génération, aborté par Annuler/`destroy`) ; aucun `innerHTML`, CSS scopé `.holaf-imagegen-*` avec repli hex, `getCss()`/`setStyleNonce`. Un seul callback métier : `onGenerate(request, { signal, state })` (Promise, objet, ou rien = l'hôte pilote) |
| charts     | `js/holaf-charts.js` | 0.6.0 | ✅ prête | Graphiques **SVG NATIFS** (`createElementNS`, zéro dépendance runtime, aucun canvas) : `barsStacked` / **`barsGrouped`** / `stackedArea` / `lines` / `hbars` / `pie`, chacun rendant un handle `{ el, svg, update(next), destroy() }` où `update()` re-rend SANS recréer le `<svg>` ; repère en **unités viewBox** (net sous un `zoom` CSS de l'hôte), couleurs par `var(--hc-*, …)` avec repli hex, `legend` (top/bottom/left/right), `tooltip` opt-in, `area`/`points`/`smooth` sur `lines`, `fontSizePx`, CSS scopé `getCss()` + `injectStyles`. **0.6.0** : `barsGrouped` — plusieurs séries **côte à côte** par catégorie, **`null` = aucune barre** (jamais un 0), **`yCap`** = échelle linéaire **plafonnée** (barre au-delà **tronquée en dents de scie** + valeur réelle `↑` + entrée de légende « échelle plafonnée ») ; et, sur `lines` à **axe double**, libellés d'axe et sur-titres **colorés par série** |
| chatturn   | `js/chat/holaf-chat-turn.js` | 0.1.0 | ✅ prête | **Machine à états d'un tour de chat**, purement temporelle (aucun fetch, aucun DOM, aucune liste de messages) : états `idle`/`streaming`/`stalled`/`retrying`/`aborted`/`error`/`settled`, transition interdite = no-op `false` (jamais d'exception), watchdog d'inactivité (45 000 ms), phases thinking/generating/tool/routing, reprises `retryStart`/`retryEnd`, `computeRetryModel`, `estimateTokens`, `onChange(state, prev, event)` |
| chatmarkdown | `js/chat/holaf-chat-markdown.js` | 0.1.0 | ✅ prête | **Parseur Markdown INCRÉMENTAL** + rendu HTML string sûr (zéro DOM, zéro CSS, zéro dépendance) : `createBlockParser().push(delta)` n'émet que les blocs **nouveaux et COMPLETS**, `flush()`/`toBlocks`/`tokenizeInline`/`renderBlocks`/`toHtml` ; sûreté normative (`safeUrl` n'autorise que http/https/mailto/tel/#ancre, `isSafeImageSrc`, tout texte échappé), parité de rendu avec Blobby |
| chatscroll | `js/chat/holaf-chat-scroll.js` | 0.1.0 | ✅ prête | **Suivi du bas** d'un fil de chat + bouton « aller en bas » instanciable : décision **PURE** de pin/unpin (une croissance de contenu ne décroche JAMAIS, seul un geste **utilisateur** explicite décroche), seuils 80/48/12 px, hystérésis anti-clignotement, `createScrollController({container, button?, labels?, …})`, CSS scopé `.holaf-chat-scroll-*` |
| chatcontextbar | `js/chat/holaf-chat-contextbar.js` | 0.1.0 | ✅ prête | **Fenêtre de contexte** d'un modèle, en code **PUR** à libellés injectés : `normalizeContextSource`, `formatContextCount`, `formatContextBar`, `contextBarColor`, `contextBarText`, `applyContextBar`, `contextDetectStatusText` ; règle cardinale « jamais de chiffre inventé » (fenêtre inconnue rendue « ? », aucun repli 4096) |
| chatdiscussions | `js/chat/holaf-discussions.js` | 0.1.0 | ✅ prête | **Discussions** (plusieurs conversations) : index LOCAL pur (`createIndex`/`add`/`remove`/`rename`/`touch`/`setActive`/`sortIndex`/`enforceLimits`/`migrateLegacy`/`deriveTitle`) + liste DOM instanciable (état vide, menu contextuel renommer/épingler/supprimer, navigation clavier, CSS scopé `getCss()` + nonce) |
| toolchip   | `js/chat/holaf-chat-toolchip.js` | 0.2.0 | ✅ prête | **Pastilles d'outils** d'un fil de chat : cœur **PUR** de regroupement (seuls des appels identiques et CONSÉCUTIFS fusionnent en « ⚡ libellé ×N » ; `mergeCalls`, `groupToolCalls`, `chipText`, `argsText`, `shortToolLabel`) + **structure DOM possédée** (0.2.0 : `createToolChip`, `wireToolChip`, `applyChipLabel`, `applyChipMerged`, `setChipExpanded`, `fillChipDetail`), classes injectées, aucun `innerHTML` |
| statusline | `js/chat/holaf-chat-statusline.js` | 0.1.0 | ✅ prête | **Barre d'activité** d'un fil de chat : points animés + libellé LIVE (`role=status`, `aria-live=polite`) + slot compteur, `createStatusLine`, `applyStatusLine` (rendu **dédoublonné par texte**), `sendButtonState` ; la brique ne masque JAMAIS la barre et n'injecte pas sa feuille elle-même (`getCss()`/`ensureCss`) |
| error      | `js/chat/holaf-chat-error.js` | 0.1.0 | ✅ prête | **Erreurs de chat** : normalisation de code (`stream_idle`/`stream_network`/`http_error`/`llm_error`/`turn_aborted`/`unknown` + alias reconnus, code inconnu conservé dans `rawCode`), `describeError(err, labels)`, `renderErrorCard` en HTML **string sûr** (tout échappé, bouton d'action désactivé par défaut) |
| chatcomposer | `js/chat/holaf-chat-composer.js` | 0.1.0 | ✅ prête | **Zone de saisie** d'un chat : textarea auto-redimensionnée (1…N lignes), bouton unique ➤/⏹, tray de pièces jointes (vignette par catégorie, états uploading/done/error, plafonds), **contrat clavier** porté par le cœur pur `resolveSubmitKey` (Entrée = envoi, Maj+Entrée = nouvelle ligne, IME = ignoré), `setBusy`, `getAttachments()` ; CSS scopé `.holaf-chat-composer*` |
| chatblock  | `js/chat/holaf-chat-block.js` | 0.1.0 | ✅ prête | **Blocs NON TEXTUELS** d'un fil de chat (image, fichier, capture d'écran, accusé) : cœur pur `categorizeAttachment`/`formatBytes`, rendu `createImageBlock`/`createFileBlock`/`createAckBlock`/`createScreenshotBlock` — tout en `textContent` (aucun `innerHTML`), aucune visionneuse (l'hôte branche `onOpen`), classes injectées, CSS scopé optionnel |
| chatactions | `js/chat/holaf-chat-actions.js` | 0.1.0 | ✅ prête | **Actions PAR MESSAGE** d'un fil de chat : cœur pur `availableActions(message, {…})` (une action impossible est **désactivée avec sa raison**, jamais retirée en silence), réactions et `menuPlacement` repris **verbatim** de Yuki, barre DOM `createMessageActions` (bouton par action, menu de réactions créé au premier ouvert, clavier Flèches/Home/End/Échap), CSS scopé `getCss()`/`ensureCss` |

> 30 briques au total (18 dans `js/`, 11 dans `js/chat/`, 1 dans `python/`) : modal · toast · fetch · viewport · notify · color · tokens · ambient · icons · collection · thumbcache · virtualgrid · lightbox · infopane · gallery · qrcode · imageeditor · imagegen · charts · chatturn · chatmarkdown · chatscroll · chatcontextbar · chatdiscussions · toolchip · statusline · error · chatcomposer · chatblock · chatactions

## Convention — trouver une icône (brique `icons`)

**Pour ajouter une icône à la brique `icons`, cherche-la d'abord sur
[icons0.dev](https://icons0.dev/)** — moteur de recherche multi-collections
(200k+ icônes, 150+ collections open source). L'API JSON publique (sans clé)
renvoie directement le tracé, prêt à coller dans la table `ICONS` :

```
GET https://icons0.dev/api/icons?q=<prefix>:<nom>
# ex. : https://icons0.dev/api/icons?q=lucide:bot
```

Chaque entrée de `results` porte un champ `body` : le SVG 24×24 déjà en
`currentColor`, le format exact de la table `ICONS`.

**Vérifie la licence de la collection d'origine avant de copier un tracé** :
les collections disponibles sur icons0.dev mélangent des licences permissives
(MIT, ISC, Apache-2.0, CC0) et copyleft/restrictives (GPL, CC BY-NC,
CC BY-SA). La licence d'un tracé est celle de sa **collection d'origine**,
pas une licence unique de la brique.

Procédure complète : [`js/README-holaf-icons.md`](js/README-holaf-icons.md), §6.

## CSP strict (nonce) — briques à injection de style

Certains hôtes servent leurs pages avec une CSP stricte (`style-src 'self'`,
**sans** `'unsafe-inline'`, comme `Yuki`). Dans ce cas, un `<style>` injecté
par JavaScript est bloqué s'il ne porte pas le **nonce** de la page. Les
briques à injection de CSS — **modal** et **toast** historiquement, puis
`charts`, `lightbox`, `infopane`, `virtualgrid`, `qrcode` et les briques chat qui
en injectent — acceptent donc un nonce **optionnel** :

```js
// 1) Réglage GLOBAL (une fois à l'init) — une brique à la fois :
HolafModal.setStyleNonce(monNonce);
HolafToast.setStyleNonce(monNonce);
HolafModal.setStyleNonce(null); // réinitialiser → comportement par défaut

// 2) Surcharge PAR APPEL (prime sur le global) :
HolafModal.open({ title: "…" }, { nonce: monNonce });
HolafToast.show({ message: "…" }, { nonce: monNonce });
// …ou via le champ `nonce` des options (helpers inclus) :
HolafModal.alert("…", "…", { nonce: monNonce });
HolafToast.success("…", { nonce: monNonce });
```

- **Optionnel et rétrocompatible** : sans nonce configuré, le `<style>` est
  inséré exactement comme avant — même `id`, même CSS, même point d'insertion,
  **aucun attribut ajouté**. L'API est purement additive.
- Le nonce est appliqué à l'élément **avant** son insertion dans le `<head>`.
- Le nonce par appel prime sur le réglage global ; `null`/`""` = « aucun
  nonce » explicite.
- **modal** et **toast** injectent des règles CSS via un `<style>` (comme,
  depuis, `charts`, `lightbox`, `infopane`, `virtualgrid`, `qrcode`, `chatdiscussions`,
  `chatscroll`, `statusline`, `error`, `chatcomposer`, `chatblock`, `chatactions`
  — **14 briques** exposent `getCss()`).
  `fetch`, `viewport`, `color`, `icons` et `ambient` n'injectent aucun style
  (viewport ne fait que poser un `transform` sur l'élément de l'hôte).
  `tokens` insère un `<style>` **ne contenant qu'un commentaire** (aucune
  règle) et pose ses variables via CSSOM (`setProperty`), non régi par
  `style-src` — donc non concerné par le nonce.

## Mode CSS Externe — alternative au nonce (CSP `style-src 'self'`)

Plutôt que de faire injecter le CSS par JavaScript (et devoir fournir un
nonce géré par le backend), on peut **servir le CSS comme fichier `.css`
statique** et demander à la brique de ne **pas** injecter son `<style>`. C'est
la solution la plus propre pour un hôte à CSP strict comme `Yuki`
(`style-src 'self'`).

Les briques CSS-injectantes — **modal** et **toast** aux premiers rangs — exposent :

1. **`getCss()`** : renvoie la chaîne CSS **complète** de la brique (identique
   au contenu du `<style>` qu'elle injecte). Écrivez-la dans un fichier `.css`
   servi par votre projet :

   ```js
   // (dev/build) publier le CSS de chaque brique comme fichier statique :
   HolafModal.getCss();   // → chaîne CSS complète → vendor/holaf/holaf-modal.css
   HolafToast.getCss();   // → chaîne CSS complète → vendor/holaf/holaf-toast.css
   ```

   ```html
   <link rel="stylesheet" href="/vendor/holaf/holaf-modal.css">
   <link rel="stylesheet" href="/vendor/holaf/holaf-toast.css">
   ```

2. **`injectStyles`** (boolean, défaut `true`) : à `false`, la brique ne crée
   ni n'insère la balise `<style>` — elle considère que le CSS est déjà chargé
   via le fichier externe.

   ```js
   // Global (une fois à l'init) — une brique à la fois :
   HolafModal.configure({ injectStyles: false });
   HolafToast.configure({ injectStyles: false });

   // …ou par appel (prime sur le réglage global) :
   HolafModal.open({ title: "…" }, { injectStyles: false });
   HolafModal.open({ title: "…", injectStyles: false }); // champ des options
   HolafToast.show({ message: "…", injectStyles: false });
   ```

- **Priorité** : `injectStyles` par appel (2ᵉ argument, puis champ `opts`) >
  `configure({ injectStyles })` global > défaut `true`. Seul `false` désactive
  l'injection.
- **Rétrocompatibilité totale** : sans rien configurer, le comportement
  historique est strictement inchangé (injection du `<style>` comme avant).
- **Avantage majeur** : compatibilité **totale** avec `style-src 'self'`
  **sans aucun nonce** — plus besoin de gérer/passer un nonce côté backend. Le
  mode nonce (section précédente) reste disponible si l'on préfère l'injection
  JS.

> Les helpers (`HolafModal.alert/confirm/prompt/busy`,
> `HolafToast.success/error/…`) acceptent aussi `injectStyles` dans leurs
> options et le transmettent à l'ouverture.

## Nouveautés v0.11

### HolafCharts 0.5.0 → 0.6.0 — `barsGrouped` (barres groupées + plafond d'échelle)

Nouveau constructeur **`HolafCharts.barsGrouped(el, { labels, series, yCap })`** :
plusieurs séries **côte à côte** dans la bande de chaque catégorie (séries[0] à
gauche, puis à droite). **`null` = aucune barre** pour cette série à cette
catégorie — jamais une barre de 0. **`yCap`** plafonne l'échelle : au-delà, la
barre est **tronquée** (sommet en **dents de scie**), sa **valeur réelle** est
écrite au-dessus (`format(v) + " ↑"`) et la **légende** dit que l'échelle est
plafonnée. Sans `yCap`, échelle ronde habituelle et aucune troncature.
Sur `lines` à **axe double**, les libellés d'axe et les sur-titres prennent la
**couleur de leur série**. Aucun type existant ne change de rendu.

Voir [`js/README-holaf-charts.md`](js/README-holaf-charts.md) (§9 ter).

## Nouveautés v0.10

### HolafImagegen 0.1.0 — panneau « générer une image »

Nouvelle brique : le **panneau** qui pilote une génération d'image côté hôte —
scène, format, style (les « workflows » de l'hôte), bouton Générer, états
`idle`/`running`/`ready`/`error`, image de résultat. La brique ne connaît **ni
le transport, ni les workflows, ni le stockage** : l'hôte fournit les listes
et **un seul callback** `onGenerate(request, { signal, state })`.

- **Cœur pur** testable sans DOM (`reduce`, `canGenerate`, `composeRequest`,
  `normalizeOptions`, `normalizeResult`, `normalizeError`) : action refusée =
  **identité** (jamais d'exception), formulaire **verrouillé** pendant
  `running`, résultat/erreur **périmé** ignoré (`AbortSignal` par génération).
- `HolafImagegen.create(container, options)` → handle `{ getState, setState,
  setScene/setFormat/setWorkflow, setResult, setError, cancel, reset,
  getRequest, focusScene, on/off, destroy }`.
- Aucun `innerHTML`, CSS scopé `.holaf-imagegen-*`, variables `--hg-*` avec
  **repli hex** (token `--holaf-*` puis hex), spinner désactivé sous
  `prefers-reduced-motion`, `getCss()`/`configure({ injectStyles })`/
  `setStyleNonce(nonce)` pour les hôtes à CSP stricte.

Voir [`js/README-holaf-imagegen.md`](js/README-holaf-imagegen.md).

## Nouveautés v0.9

### HolafTokens 0.5.0 → 0.6.0 (& miroirs `modal` 0.6.1 → 0.7.0, `toast` 0.7.0 → 0.8.0) — variante C « Neutres purs + accent »

Les **6 familles couleur** du catalogue adoptent la **variante C validée** :
**surfaces gris neutre** (chroma OKLCH **0**) sur une **rampe de profondeur
unique PARTAGÉE**, l'**accent** (inchangé) portant seul l'identité. Conséquence
majeure : les **fonds des 6 familles d'un même mode sont désormais IDENTIQUES**
(ΔEok = 0) ; la distinction repose **uniquement sur l'accent** (écart minimal
mesuré **ΔEok 0,071 en clair · 0,125 en sombre**, seuil de garde 0,040).

- **Valeurs recopiées** de la maquette de décision `Yuki and Libs/_tools/theme-variants.mjs`
  (`PARAMS.C` + `variantPalette`, primitives `_tools/theme-lib.mjs`) : profondeur
  mesurée `0,062 · 0,048 · 0,030` (sombre) / `0,046 · 0,038` (clair). Les
  **accents des 6 familles sont inchangés**.
- **La famille d'IDENTITÉ `matrix` reste FIGÉE** et **hors de la règle** (valeurs
  Pi-Web, non touchées).
- **Bump MINOR** (rupture de **valeurs** de catalogue, aucun changement d'API) :
  `tokens 0.5.0 → 0.6.0` (règle du kit : `0.3.0 → 0.4.0`), d'où `modal 0.6.1 →
  0.7.0` et `toast 0.7.0 → 0.8.0` (miroirs recopiés à l'identique).
- **Garde repensée** (`tests/helpers/theme-guard.js`) : le contrôle **« écart de
  FOND ≥ 0,040 entre familles »** (faux par construction quand les familles
  partagent la surface) est **explicitement REMPLACÉ** — jamais supprimé en
  silence — par deux invariants **positifs** de la variante C : surfaces
  **NEUTRES** (chroma ≤ 0,010 sur les 4 paliers) et **rampe PARTAGÉE** (écart
  ΔEok entre familles ≤ 0,015). L'écart d'**accent** (≥ 0,040), le **texte
  atténué** sur les 4 paliers (≥ 4,5:1) et la **profondeur** (≥ 0,020) restent
  contrôlés ; non-vacuité prouvée par self-test (le catalogue saboté reçoit des
  surfaces teintées ET différentes par famille).

> ⚠️ Les hôtes qui **vendorisent** `tokens` (ou `modal` / `toast`) doivent
> rafraîchir leur copie pinnée (`./scripts/holaf upgrade tokens <DEST>`) : les
> **fonds changent** (gris neutre partagé) — voir la note de migration.

## Nouveautés v0.8

### HolafTokens 0.4.0 → 0.4.1 & HolafModal 0.6.0 → 0.6.1 — correctif du contraste du texte atténué

Lacune de la **garde V2** : elle contrôlait le texte principal (`text`) et
l'accent, mais **pas** le **texte atténué** (`text-muted`). Résultat : dans le
catalogue `tokens 0.4.0`, **6 `text-muted`** passaient sous le seuil **AA
4,5:1** sur au moins un palier de profondeur — le pire étant `ambre-light`
(`text-muted` sur `surface` = **4,42:1**) et `neutre-dark` (sur `surface-hover`
= **2,97:1**).

- **Correction a minima** (PATCH, aucun changement d'API ni de clé) : les 6
  `text-muted` fautifs sont retouchés en **luminosité** (teinte/saturation de la
  famille **préservées**) jusqu'à ≥ 4,5:1 sur **les 4 paliers** (`surface` →
  `surface-elev` → `surface-raised` → `surface-hover`). Aucune autre valeur ne
  bouge. Voir [`js/README-holaf-tokens.md`](js/README-holaf-tokens.md) §10.
- **Garde élargie** (`tests/helpers/theme-guard.js`) : nouveau contrôle
  `text-muted` ≥ 4,5:1 sur les 4 paliers, avec violation explicite (mode +
  famille + palier + valeur + seuil) et **preuve de non-vacuité** (le self-test
  pose le texte atténué à la couleur du fond).
- **Miroir `modal`** : `--hm-text-secondary` recopie `text-muted` → les 6
  valeurs concernées sont mises à jour à l'identique (`modal 0.6.1`). Le miroir
  `toast` ne porte pas `text-muted` (seulement `--ht-bg`/`--ht-fg`/`--ht-border`)
  et n'est **pas** concerné (`toast` reste `0.7.0`).

> ⚠️ Les hôtes qui **vendorisent** `tokens` (ou `modal`) doivent rafraîchir leur
> copie pinnée (`./scripts/holaf upgrade tokens <DEST>`) pour bénéficier du
> `text-muted` corrigé.

## Nouveautés v0.7

### HolafModal 0.5.0 → 0.6.0 & HolafToast 0.6.0 → 0.7.0 — catalogue V2 (suite de la rupture `HolafTokens` 0.4.0)

Les deux briques de **feedback** réalignent leurs miroirs sur le nouveau
catalogue `HolafTokens` 0.4.0 : **12 combinaisons `<famille>-<mode>`** (6 familles
`corail`, `ambre`, `emeraude`, `turquoise`, `amethyste`, `neutre` × 2 modes) —
les presets sont recopiés **à l'identique** (mêmes hex, mêmes noms) et restent
**vérifiés** par les tests de cohérence inter-briques.

- **4 alias remappés** (mêmes règles que `HolafTokens.MIGRATIONS`) : `dark` ≡
  `amethyste-dark`, `light` ≡ `amethyste-light`, `midnight` ≡ `amethyste-dark`,
  `slate` ≡ `neutre-dark`.
- **`HolafToast.dark`** : l'ancien **gel** (`#2b2b2b`, distinct de l'ancien
  `indigo-dark`) est **levé** et aligné sur `amethyste-dark` — la rupture de
  catalogue rendait cet ancien gel orphelin (aucune famille V2 ne correspond à
  `#2b2b2b`). Le défaut CSS injecté (sans thème) est aligné à l'identique, donc
  `theme: "dark"` reste ≡ aucune option `theme`.
- **Bump MINOR** des deux briques (0.x : une rupture de valeurs de palette est un
  changement de mineure, comme `tokens` 0.3.0 → 0.4.0). Seules les **valeurs**
  changent : les API (`themes.register/get/list`, `setTheme`, option `theme`)
  sont strictement inchangées.

```js
HolafModal.setTheme("amethyste-dark");   // ou "corail-light", "turquoise-dark", …
HolafToast.setTheme("ambre-light");
```

> ⚠️ Les projets hôtes qui **vendorisent** `modal`/`toast` (Pi-Web, AiKore,
> Homy, …) conservent leur copie pinnée : la mettre à jour est une décision de
> l'hôte (les anciens noms de presets `indigo-*`/`midnight-*`/`slate-*`/
> `emerald-*`/`amber-*` n'existent plus).

Voir [`js/README-holaf-modal.md`](js/README-holaf-modal.md) et
[`js/README-holaf-toast.md`](js/README-holaf-toast.md).

## Nouveautés v0.6

### HolafModal 0.4.2 → 0.5.0 & HolafToast 0.5.2 → 0.6.0 — catalogue de thèmes à 2 axes (famille × mode)

Les deux briques de **feedback** alignent leur registre de thèmes sur le
catalogue de `HolafTokens` : **10 combinaisons `<famille>-<mode>`** (5 familles
`indigo`, `midnight`, `slate`, `emerald`, `amber` × 2 modes `light`/`dark`) :
`indigo-light`, `indigo-dark`, `midnight-light`, `midnight-dark`,
`slate-light`, `slate-dark`, `emerald-light`, `emerald-dark`, `amber-light`,
`amber-dark`.

- **Cohérence inter-briques** : chaque preset est le **miroir** du preset
  homonyme de `HolafTokens` 0.2.0 — mêmes surfaces, même texte, même accent
  (`--hm-bg`/`--ht-bg` ← `surface`, `--hm-text`/`--ht-fg` ← `text`,
  `--hm-border`/`--ht-border` ← `border`, …). Un test importe directement
  `holaf-tokens.js` et compare valeur par valeur.
- **Données littérales**, aucune génération dupliquée : les hex sont calculés
  une fois puis embarqués — les briques restent **autonomes** (zéro dépendance
  runtime, aucun import croisé).
- **Alias historiques** : côté `HolafModal`, `dark` ≡ `indigo-dark`, `light` ≡
  `indigo-light`, `midnight` ≡ `midnight-dark`, `slate` ≡ `slate-dark`. Côté
  `HolafToast`, `light`/`midnight`/`slate` sont aussi des alias exacts, mais
  `dark` reste **gelé** (fond `#2b2b2b`, défaut CSS du toast) et diffère
  volontairement de `indigo-dark` (`#1e1e1e`) : écart documenté, **zéro
  rupture**. Aucune API existante ne change.

```js
HolafModal.setTheme("emerald-dark");   // ou "amber-light", "slate-light", …
HolafToast.setTheme("amber-light");
```

Voir [`js/README-holaf-modal.md`](js/README-holaf-modal.md) et
[`js/README-holaf-toast.md`](js/README-holaf-toast.md).

## Nouveautés v0.1

### HolafTokens 0.1.0 → 0.2.0 — catalogue de thèmes à 2 axes (famille × mode)

Le thème n'est plus une **liste plate** mais un **catalogue à deux axes** :
**5 familles** (`indigo`, `midnight`, `slate`, `emerald`, `amber`) × **2 modes**
(`light` / `dark`) = **10 presets `<famille>-<mode>`**, plus les **4 presets
historiques conservés comme alias** (`dark` ≡ `indigo-dark`, `light` ≡
`indigo-light`, `midnight` ≡ `midnight-dark`, `slate` ≡ `slate-dark`) aux
**valeurs rigoureusement identiques** — zéro rupture visuelle.

- `indigo` réutilise les deux palettes historiques ; `midnight` et `slate`
  gardent leur mode **sombre** historique et reçoivent un mode **clair généré** ;
  `emerald` et `amber` sont **générées** dans les deux modes.
- Les modes générés sont calculés par un **miroir interne** de
  `HolafColor.generateTheme` (brique autonome, zéro dépendance) ; le texte
  s'adapte au fond (**≥ 4.5:1**, vérifié par test sur les 10 presets).
- Nouvelle API : `setFamily(family, mode?)`, `getFamily()`, `getMode()`,
  `listFamilies()` ; `FAMILIES` et `ALIASES` exposés.

### HolafColor 0.1.0 → 0.1.1 — `generateFamily`

`HolafColor.generateFamily(accent, options?)` appelle `generateTheme` **deux
fois** (fonds clair/sombre opposés) et renvoie **`{ light, dark }`** — le texte
s'adapte par contraste (sombre sur fond clair, clair sur fond sombre). Exposée
en global **et** en ESM.

Voir [`js/README-holaf-tokens.md`](js/README-holaf-tokens.md) et
[`js/README-holaf-color.md`](js/README-holaf-color.md).

### HolafNotify 0.1.0 — brique émetteur Python (webhooks OpenClaw) — 1ʳᵉ brique du rayon `python/`

Nouvelle brique **Python**, stdlib pur (urllib, zéro install), qui notifie
OpenClaw (le « cerveau » de l'écosystème) via `POST /hooks/wake` (Bearer
`hooks.token`) quand un outil (PEH, AiKore, scripts Pi-Web…) a un fait à
annoncer : `notify(event, message, priority, data, project)` → payload
`{"text": "[event] message (projet=…, clé=valeur…)", "mode": "now"}`, retry
léger (3 tentatives, backoff 1s/2s/4s, réseau/5xx uniquement ; 4xx =
définitif), config par env (`HOLAF_WEBHOOK_URL`, `HOLAF_WEBHOOK_TOKEN`,
`HOLAF_WEBHOOK_TIMEOUT`), jamais de secret dans les erreurs.

Voir [`python/README-holaf-notify.md`](python/README-holaf-notify.md) et le
design [`docs/design-webhooks-mcp.md`](docs/design-webhooks-mcp.md) (§3 couche
evénements, §5 convention `<source>.<objet>.<verbe>`).

### HolafViewport 0.1.3 — viewport image (géométrie + interactions, SANS rendu)

Nouvelle brique : `HolafViewport.create(container, opts)` calcule le zoom / le
pan / le fit d'une image et, en mode **content**, applique le CSS transform à un
élément fourni (ex. une `<img>` object-fit:contain). En mode **headless**
(ex. canvas), elle ne fait que la géométrie : l'hôte dessine lui-même.

- `content` (optionnel) : si fourni, la brique applique `translate(tx,ty)
  scale(s)` (origin `0 0`) et gère la transition (none pendant le drag,
  `transform .2s ease-out` au relâchement). Absent → headless.
- `minZoom` (`'fit'` par défaut = ne pas dézoomer sous le fit) | nombre,
  `maxZoom` (30), `zoomFactor` (1.1), `panClamp` (true), `doubleClickZoom`
  (true), `wheel` (true), `drag` (true), `dragButton` (0), `dragTarget`.
- `canDrag(e)` : garde-fou par événement, consulté AVANT d'amorcer un drag.
  Défaut `() => true` (aucun filtre). Renvoyer `false` interdit le pan depuis
  la cible de l'événement (ex. un overlay de dessin crop/masque).
- `onChange(instance)` appelé après chaque changement de transform.
- Multi-subscription : `on(cb)` / `off(cb)` — cb appelé avec l'instance après
  chaque changement de transform, EN PLUS de `opts.onChange` (utile pour
  plusieurs consommateurs d'un même viewport, ex. overlays).
- API : `setImageSize`, `fit`, `getFitScale`, `getScale`, `getTransform`,
  `zoomBy`, `setScale`, `panBy`, `screenToImage`, `imageToScreen`,
  `getImageRect`, `reset`, `destroy`, `refit` (ResizeObserver si dispo).
- **Zéro CSS injecté** : brique sans style, l'hôte fournit conteneur/contenu.

Voir [`js/README-holaf-viewport.md`](js/README-holaf-viewport.md).

## Nouveautés v0.5

### HolafToast 0.4.0 → 0.5.0 — position configurable + empilement & animations par position

- `configure({ position })` accepte les **6 presets** : `top-right` (défaut),
  `top-center`, `top-left`, `bottom-right`, `bottom-center`, `bottom-left`.
  Une position inconnue retombe **sûrement sur `top-right`**.
- **Empilement adapté à la position** : pour les `bottom-*`, le toast le plus
  récent reste **collé au bord bas** (la pile monte vers le haut), même avec
  `newestFirst: true` (qui ne s'applique qu'aux positions `top-*`).
- **Animations par position** : slide d'entrée / fondu de sortie depuis le côté
  du bord auquel colle le conteneur (droite / gauche / haut / bas). Keyframes
  homonymes historiques conservés comme base.

100 % rétro-compatible : sans configuration, position `top-right` et
comportement historique inchangés.

## Nouveautés v0.5

Mise à jour **100 % additive** (rétro-compatible : les projets existants ne
changent pas de comportement — les deux nouvelles options sont neutres par
défaut). Une seule brique concernée.

### HolafAmbient 0.2.0 → 0.3.0 — options de performance `scale` / `fps`

- **`scale`** (0.25..1, défaut 1) : facteur de résolution du **buffer interne**.
  Backing store = `round(css × dpr × scale)` (min 1 px), le canvas garde ses
  dimensions CSS → l'agrandissement (bilinéaire) est fait par le compositeur,
  `image-rendering` auto. Coexiste avec le `ResizeObserver` (buffer recalculé au
  resize) et le dpr (un seul produit `css × dpr × scale`, jamais doublé). Le flou
  et le grain suivent le même ratio.
- **`fps`** (entier ≥ 10, défaut `0` = non plafonné) : plafond de framerate. La
  boucle rAF continue mais ne redessine qu'à échéance ; l'horloge d'effet avance
  à chaque tick et le dt est cumulé entre deux paints → la **vitesse horloge de
  l'animation est inchangée**, seul son taux de rafraîchissement baisse.
- Priorités préservées : `visibilitychange` (pause) et `prefers-reduced-motion`
  (frame unique) restent **au-dessus** du throttle `fps`.
- `setConfig({ scale })` redimensionne le buffer et redessine immédiatement ;
  `setConfig({ fps })` prend effet au tick suivant. **Zéro breaking**.

## Nouveautés v0.4

Mise à jour **100 % additive** (rétro-compatible : les projets existants ne
changent pas de comportement). Une seule brique concernée.

### HolafToast 0.3.0 → 0.4.0 — fonds teintés par type

- Nouvelles variables de thème **optionnelles** : `--ht-bg-info`,
  `--ht-bg-success`, `--ht-bg-warning`, `--ht-bg-error` — fond du toast par
  type, avec **fallback** sur le fond global `--ht-bg` : sans ces vars (thèmes
  existants, hôtes anciens), rien ne change visuellement.
- Un `--ht-bg` posé en inline (override par toast) reste gagnant dans la
  chaîne de fallback ; un `--ht-bg-<type>` inline (par toast ou via
  `theme.vars`) gagne sur tout.
- Les presets `dark` / `light` / `midnight` / `slate` définissent désormais
  des teintes harmonisées (~15 % de l'accent du type mélangé dans `--ht-bg`,
  hex calculés à la main) pour success / warning / error. Le type **info**
  reste neutre (aucune var `--ht-bg-info` dans les presets, fond `--ht-bg`).

## Nouveautés v0.3

Mise à jour **100 % additive** (rétro-compatible : les projets existants ne
changent pas de comportement). Toutes les nouvelles options sont **désactivées
par défaut**.

### HolafModal 0.2.1 → 0.3.0 — fenêtre (opt-in)

- `draggable: true` — déplacement par le header (clamp viewport).
- `resizable: true` — 8 poignées de redimensionnement (`minWidth`/`minHeight`).
- `storageKey` + `persistPos`/`persistSize` — persistance position/taille
  (localStorage par défaut, ou callbacks `storageGet`/`storageSet`).
- `zoom` — boutons −/+ sur le contenu (persisté sous `holaf-modal-zoom:<key|id>`).
- `headerRight` (Node) — inséré dans le header avant le bouton fermer.
- `content` fonction — `opts.content(body)`.
- `labels: { ok, cancel, close, loading }` — libellés des boutons/fermeture/chargement.
- `alert(title, msg, { icon })` — icône au-dessus du message.
- `themes.update(name, vars)` — fusionne les vars d'un thème enregistré.

### HolafModal 0.3.0 → 0.4.0 — modale à contenu libre

- Nouvelle option additive `actions` sur `open()` pour héberger un formulaire
  du projet hôte : une action avec `form` (id d'un `<form>` du contenu) est
  rendue en `type="submit"` + attribut HTML `form="…"` → la soumission NATIVE
  du formulaire est déclenchée au clic (validation/PATCH gérés par le hôte),
  le focus trap couvre les champs du contenu, Échap/overlay/thème inchangés.
- 100 % additive/rétro-compatible : `buttons`, helpers (alert/confirm/prompt/
  busy), fenêtre et registre de thèmes strictement inchangés.

### HolafToast 0.2.1 → 0.3.0

- `show({ id })` / `update(idOrCtrl, opts)` / `hide(idOrCtrl)` — id métier.
- `progress: 'manual'` — barre visible pilotée par `update({ progress: 0-100 })`,
  sans timer de fermeture auto.
- `html: true` — message en `innerHTML` (défaut `textContent`).
- `configure({ newestFirst: true })` — nouveaux toasts en premier (prepend).
- `themes.update(name, vars)` — fusionne les vars d'un thème enregistré.

### HolafFetch 0.1.1 → 0.2.0

- Forward des **options natives** du fetch (`cache`, `priority`, `mode`,
  `redirect`, `credentials`, `integrity`, `referrer`, `referrerPolicy`,
  `keepalive`, `duplex`).
- `configure({ timeout, retry })` — défauts globaux (résolution
  `opts ?? config ?? défaut`), retourne la config courante.

---

## Le script `holaf`

Toute la gestion passe par un seul script, écrit en français et pensé pour
quelqu'un qui n'est pas programmeur. Il suffit de se placer dans ce dépôt et de
lancer :

```bash
./scripts/holaf <commande> ...
```

Les commandes :

- **`list`** — liste les briques et versions disponibles dans la lib.
- **`install <brique> <DEST>`** — copie (pinne) une brique dans un projet
  `DEST`, sous `DEST/vendor/holaf/`, et note sa version dans
  `DEST/vendor/holaf/holaf-manifest.json`. Option `--version X` pour demander
  une version précise. Ne fait **jamais** d'écrasement silencieux.
- **`check <DEST>`** — compare les copies installées dans un projet à la lib :
  ✓ à jour / ⚠️ EN RETARD / ? inconnue.
- **`upgrade <brique> <DEST>`** — réinstalle la version actuelle de la lib dans
  un projet (avec avertissement + diff + confirmation).
- **`adopt <brique> <DEST>`** — remonte une copie **améliorée** d'un projet
  dans la lib, incrémente la version PATCH et met à jour l'en-tête du fichier.

Exemples :

```bash
DEST=/projects/mon-site          # n'importe quel projet
./scripts/holaf install modal "$DEST"
./scripts/holaf check    "$DEST"
./scripts/holaf upgrade  modal "$DEST"
./scripts/holaf adopt    modal "$DEST"
```

Tapez `./scripts/holaf help` pour l'aide complète et le détail du workflow.

## Workflow d'édition depuis un projet

1. **Éditer la copie dans le projet** : un projet possède sa propre copie de
   la brique (dans `vendor/holaf/`). Vous pouvez l'éditer librement — c'est
   justement permis (copie pinnée).
2. **Adopter l'amélioration** : quand votre amélioration est prête et testée,
   remontez-la dans la lib pour qu'elle profite à tous les autres projets :
   ```bash
   # depuis ce dépôt holaf-lib
   ./scripts/holaf adopt modal /projects/mon-site
   ```
   Le script affiche la différence, demande confirmation, copie votre fichier
   dans la lib, incrémente la version PATCH (ex. 0.1.0 → 0.1.1) dans le
   manifest central **et** dans l'en-tête du fichier brique. Pensez ensuite à
   committer/pusher.
3. **Mettre à jour les autres projets** : dès qu'une amélioration est adoptée,
   les autres projets qui utilisent la même brique verront `check` afficher
   **⚠️ EN RETARD**, et pourront récupérer la nouveauté avec :
   ```bash
   ./scripts/holaf upgrade modal /projects/autre-site
   ```

## Vérifier si un projet est à jour

```bash
./scripts/holaf check /projects/mon-site
```

Le manifest central porte la version *courante* ; le manifest local du projet
porte sa version *installée* (et son **sha256**). Trois cas :

- **✓ à jour** — même version **et** le fichier local a le sha256 enregistré.
- **⚠️ EN RETARD** — la lib propose une version plus récente.
- **⚠️ MODIFIÉ LOCALEMENT** — le fichier local ne correspond plus au sha256
  enregistré (copie éditée à la main, tronquée…) : la version seule ne suffit
  pas à dire « à jour ». `upgrade` restaure la copie de la lib.

Le sha256 est enregistré dans le manifest local par `install`, `upgrade` et
`adopt` (`{ "modal": { "version": "0.8.0", "sha256": "…", "file": "holaf-modal.js" } }`).
Une installation **antérieure** (manifeste sans hash, forme chaîne `"modal": "0.8.0"`)
reste lisible : `check` affiche une note « hash absent » et invite à relancer
`install` — **ce n'est pas une erreur**.

## Intégrer une brique dans un projet (3 étapes)

### 1. Installer la brique avec le script

```bash
./scripts/holaf install modal /chemin/vers/mon-projet
```

Le script copie le fichier vers `mon-projet/vendor/holaf/` (dossier créé s'il
n'existe pas) et écrit `mon-projet/vendor/holaf/holaf-manifest.json`.

### 2. Inclure la brique dans la page

Les briques sont des modules ES : utilisez `type="module"`.

```html
<!-- Chargement global : HolafModal devient disponible partout (window.HolafModal) -->
<script type="module" src="vendor/holaf/holaf-modal.js"></script>

<!-- Ensuite, n'importe quel script classique de la page peut l'utiliser -->
<script>
    HolafModal.alert("Bonjour", "La brique est chargée !");
</script>
```

Ou en JavaScript moderne (import ES Module) :

```html
<script type="module">
    import { HolafModal } from "./vendor/holaf/holaf-modal.js";
    HolafModal.alert("Bonjour", "La brique est chargée !");
</script>
```

### 3. Utiliser

Chaque brique a sa doc détaillée avec tous les exemples :
voir [`js/README-holaf-modal.md`](js/README-holaf-modal.md) pour modal.

## Structure du dépôt

```
holaf-lib/
├── manifest.json               ← manifest central : briques + versions + fichiers + catégorie
├── js/                         ← les briques JS (1 fichier = 1 brique, + sa doc)
│   ├── holaf-modal.js
│   ├── README-holaf-modal.md
│   ├── holaf-toast.js
│   ├── README-holaf-toast.md
│   ├── holaf-fetch.js
│   ├── README-holaf-fetch.md
│   ├── holaf-viewport.js
│   ├── README-holaf-viewport.md
│   ├── holaf-color.js
│   ├── README-holaf-color.md
│   ├── holaf-tokens.js
│   ├── README-holaf-tokens.md
│   ├── holaf-ambient.js
│   ├── README-holaf-ambient.md
│   ├── holaf-icons.js
│   ├── README-holaf-icons.md
│   ├── holaf-collection.js
│   ├── README-holaf-collection.md
│   ├── holaf-thumbcache.js
│   ├── README-holaf-thumbcache.md
│   ├── holaf-virtual-grid.js
│   ├── README-holaf-virtual-grid.md
│   ├── holaf-lightbox.js
│   ├── README-holaf-lightbox.md
│   ├── holaf-infopane.js
│   ├── README-holaf-infopane.md
│   ├── holaf-qrcode.js
│   ├── README-holaf-qrcode.md
│   ├── holaf-gallery.js
│   ├── README-holaf-gallery.md
│   ├── holaf-image-editor.js
│   ├── README-holaf-image-editor.md
│   ├── holaf-charts.js
│   ├── README-holaf-charts.md
│   └── chat/                   ← les 11 briques de la famille chat (1 fichier = 1 brique, + sa doc)
├── python/                     ← les briques Python (stdlib pur, + leur doc)
│   ├── holaf-notify.py
│   └── README-holaf-notify.md
├── tests/                      ← tests automatisés (vitest + jsdom)
├── scripts/
│   └── holaf                   ← commande de gestion (install / check / upgrade / adopt / list)
└── README.md                   ← ce fichier
```

## Brique fondation : tokens

`tokens` (`js/holaf-tokens.js`) est la **brique fondation** du kit — celle qui pose
le **thème global de page**. Elle implique une doctrine particulière qu'il vaut
mieux comprendre avant de s'en servir.

### La doctrine

- **La SEULE brique autorisée à poser des variables sur `:root`.** Dans tout le kit,
  la règle reste stricte : *« chaque brique scope son CSS sous ses propres classes,
  jamais sur l'élément racine »*. `tokens` est **l'exception à cette règle**, par
  contrat **explicite et opt-in** : on ne la met pas par accident, on décide de
  l'installer parce qu'on veut un thème global.
- **Préfixe réservé `--holaf-*`.** Toutes les variables qu'elle pose vivent sous ce
  préfixe réservé (`--holaf-surface`, `--holaf-text`, `--holaf-accent`, `--holaf-danger`…).
  Aucune autre brique n'a le droit de poser de variable sur `:root`, et aucune ne
  s'appuie sur un `--holaf-*` que `tokens` n'aurait pas garanti.
- **Sans rendu.** `tokens` ne rend **aucun** élément : son CSS auto-injecté est
  minimal (un simple marqueur) ; elle ne fait que poser/retirer des variables
  sur `document.documentElement`.
- **Contrat de surface.** Les noms posés sont documentés (voir
  [`js/README-holaf-tokens.md`](js/README-holaf-tokens.md)) et la brique peut
  retirer ce qu'elle a posé. Installer `tokens`, c'est savoir (opt-in) qu'on
  installe un thème global : elle prend le contrôle de la palette de la page.

### Rupture 0.4.0 — catalogue V2

- **Le catalogue à 2 axes est REMPLACÉ** : 6 familles × clair/sombre = **12
  presets** `corail` / `ambre` / `emeraude` / `turquoise` / `amethyste` /
  `neutre`, aux **valeurs figées en hex** (calculées une fois depuis la maquette
  V2 validée ; aucun moteur OKLCH embarqué). Chaque preset porte **16 clés** :
  les 15 clés standard + `surface-hover` (4ᵉ palier de profondeur).
- **Les 10 anciens presets disparaissent** (`indigo` / `midnight` / `slate` /
  `emerald` / `amber`). Les **4 alias** (`dark` / `light` / `midnight` /
  `slate`) sont **conservés mais remappés** vers les nouvelles familles (voir la
  [note de migration](js/README-holaf-tokens-migration.md)).
- **`HolafTokens.MIGRATIONS`** : table `ancien → nouveau` exportée ; **les hôtes
  l'appliquent eux-mêmes** à leur préférence stockée.
- **Garde V2 rejouée en test** (`tests/holaf-tokens.test.js`) : fonds et accents
  distincts par mode, texte (et texte atténué)/fond ≥ 4,5:1, non-textuel ≥ 3:1,
  profondeur ≥ seuil — **preuve de non-vacuité** incluse (self-test).

> ⚠️ **Rupture de données** : un thème mémorisé (ex. `"indigo-dark"`) n'est plus
> un preset valide → `setTheme` **throw**. Migrez avec `MIGRATIONS`.

### Nouveautés 0.3.0

- **23 clés optionnelles** (ex. `accent-soft`, `accent-glow`, `accent-gradient`,
  `chrome-header`, `text-faint`, `surface-hover` ; états `ok`/`ok-text`/`ok-soft`
  et `warn`/`warn-text` ; identité `bg-image`/`txt-glow`/`radius-sm`/
  `font-sans`/`font-mono`), **jamais ajoutées aux 14 presets intégrés** — elles
  viennent d'un **pack hôte** et/ou sont **dérivées** par la brique.
- **Registre de packs hôte** : `registerPreset` / `updatePreset` /
  `unregisterPreset` / `getPreset` / `alpha`. Un projet enregistre son identité
  (ex. `bxrgb-neon`) avec `extends` un intégré, sans forker la brique. Registre
  **volatile** (à ré-enregistrer au boot).
- **Purge par possession d'ensemble** : passer d'un preset riche à un preset
  pauvre ne laisse plus de résidu `--holaf-*` ; les variables posées hors brique
  ne sont jamais touchées.
- **Fichier classic-compatible** : l'`export { HolafTokens }` a été retiré, la
  brique est chargeable en **`<script>` classique (`file://` ET HTTP)**, en
  `<script type="module" src>` et en **import par effet de bord**
  (`import "./holaf-tokens.js"; const { HolafTokens } = window;`).

> ⚠️ **Rupture d'inclusion** : `import { HolafTokens } from …` ne fonctionne
> plus (volontairement). Migrer vers l'import par effet de bord ci-dessus.

Voir le design dans [`js/README-holaf-tokens.md`](js/README-holaf-tokens.md).

## Notes techniques

- **Zéro dépendance runtime** : une brique n'exige rien d'autre que le navigateur.
- **Dual ESM + global** : chaque brique s'importe en module ES **et** expose un
  global `window.Holaf*` (pratique avec les pages/scripts classiques).
- **CSS auto-injecté** : chaque brique injecte son style une seule fois, scopé
  sous ses propres classes, avec des variables surchargeables par instance.
- **Version en deux endroits, gardés synchronisés** : la version d'une brique
  est dans le manifest central ET dans l'en-tête du fichier (et dans
  `HolafModal.version`). `adopt` met à jour les deux.
- **Pas de commit automatique** : ce dépôt est poussé à la main par son auteur.
