# HolafImagegen — doc d'usage (brique holaf-lib v0.1.0)

Panneau « générer une image », **purement interface**, **générique** et
**instanciable** : un seul fichier (`holaf-imagegen.js`), zéro dépendance
runtime, **zéro import croisé**. Il porte le **formulaire** (scène, format,
style), le **bouton Générer**, les **états** (`idle` → `running` → `ready`
| `error`) et l'**image de résultat**. Il ne connaît **ni le transport, ni les
workflows, ni le stockage** : l'hôte fournit les listes (formats, styles), les
libellés (i18n de l'hôte) et **un seul callback** `onGenerate`.

Le **cœur** (états, transitions, composition de la demande) est **PUR**
(testable sans DOM) ; le **rendu** est séparé et instanciable.

---

## 1. Inclure la brique

**Option A — chargement global :**

```html
<script type="module" src="vendor/holaf/holaf-imagegen.js"></script>
<script>
    const panel = HolafImagegen.create(document.getElementById("gen"), {
        formats: [{ id: "square", label: "Carré", width: 1024, height: 1024 }],
        workflows: [{ id: "aquarelle", label: "Aquarelle" }],
        labels: { generate: "Générer", scene: "Scène", format: "Format", workflow: "Style" },
        onGenerate: (request, { signal }) => myGenerate(request, signal),
    });
</script>
```

**Option B — import ES Module :**

```js
import { HolafImagegen } from "./vendor/holaf/holaf-imagegen.js";
```

CSS : la brique **auto-injecte** son `<style id="holaf-imagegen-style">` (CSS
scopé `.holaf-imagegen-*`, variables `--hg-*` posées sur la racine du panneau,
jamais sur `:root`). Pour un hôte à CSP strict (ou un fichier CSS statique) :
`HolafImagegen.getCss()` + `{ css: { injectStyles: false } }` (ou
`HolafImagegen.configure({ injectStyles: false })`), et un nonce via
`{ css: { nonce } }` / `HolafImagegen.setStyleNonce(nonce)`. Le `<style>`
partagé n'est retiré qu'à la destruction de la **dernière** instance qui l'a
demandé.

---

## 2. Le contrat d'injection (le cœur du design)

### 2.1 `onGenerate(request, ctx)` — L'HÔTE GÉNÈRE

```js
onGenerate(request, { signal, state, instance })
```

- `request` : la **demande composée** (`composeRequest`) — par défaut la scène
  trimée ;
- `signal` : un `AbortSignal` **propre à cette génération**, avorté par le
  bouton Annuler, par `cancel()`, par `setResult()`/`setError()` et par
  `destroy()` ;
- `state` : une copie de l'état au moment du clic (`scene`, `format`,
  `workflow`, `status`).

Retour — trois formes acceptées :

| Retour de `onGenerate` | Effet |
| --- | --- |
| `Promise<result>` | `resolve` → `ready` (image affichée) ; `reject` → `error` |
| objet résultat (`{ url }`) | `ready` **immédiat** |
| `false` | **refus explicite** (« je n'ai rien lancé ») → retour à `idle`, évènement `cancel` (l'option `onCancel` n'est PAS appelée) |
| `undefined` | la brique **reste en `running`** : l'hôte pilotera avec `setResult()` / `setError()` |

Une exception **synchrone** de `onGenerate` est rattrapée : elle passe le
panneau en `error` (jamais d'exception qui remonte au clic).

`ctx.` n'est pas requis pour fonctionner : sans `onGenerate`, le panneau est un
simple formulaire dont l'hôte pilote les états.

### 2.2 `compose(ctx)` — composer la demande

```js
compose: (ctx) => "…",   // ctx = { scene, formatId, workflowId, format, workflow }
```

- `format` / `workflow` sont les **entrées normalisées** choisies
  (`{ id, label, width?, height?, description? }`), ou `null` si aucun choix ne
  correspond ;
- si `compose` est absent, **ou lève**, la brique rend la **scène trimée** ;
- `compose` est appelé **au clic** (et par `getRequest()`).

### 2.3 Listes et libellés

```js
formats:   [{ id: "square", label: "Carré", width: 1024, height: 1024 }, …],
           ["carré", …],                       // chaîne = id = libellé
workflows: [{ id: "aquarelle", label: "Aquarelle", description: "…" }, …],
```

- dédoublonnées par `id`, entrées vides/invalides ignorées ;
- `width`/`height` ne sont conservés que s'ils sont **positifs** ;
- un sélecteur n'est rendu **que si sa liste est non vide** ;
- un choix initial inconnu retombe sur le **premier** de la liste ;
- `labels` : défauts neutres en anglais (`DEFAULT_LABELS`), surcharge partielle
  autorisée — **toute clé est un texte libre**, la brique n'en code aucun en
  dur :
  `title`, `scene`, `scenePlaceholder`, `format`, `workflow`, `generate`,
  `cancel`, `running`, `ready`, `open`, `error`, `imageAlt`.

### 2.4 `onOpenImage(result)` — l'hôte ouvre (visionneuse, onglet…)

Sans `onOpenImage`, la brique **n'affiche aucun bouton Ouvrir** et le clic sur
l'image est inerte. Avec, le bouton et le clic sur l'image appellent le
callback.

---

## 3. API de l'instance

```js
const panel = HolafImagegen.create(container, options);
```

| Membre | Rôle |
| --- | --- |
| `el` (lecture) | élément racine `.holaf-imagegen` créé par la brique |
| `getState()` | copie de `{ status, scene, format, workflow, result, error }` |
| `setState(patch)` | fusion **partielle normalisée** (échappatoire) |
| `setScene(v)` / `setFormat(id)` / `setWorkflow(id)` | mêmes transitions que l'interface (ignorées pendant `running`) |
| `setResult(result)` | affiche un résultat **à tout moment** → `ready` |
| `setError(err)` | affiche une erreur → `error` |
| `cancel()` | annule la génération (abort + `idle`) |
| `reset()` | `idle`, résultat effacé, **scène/format/style conservés** |
| `getRequest()` | demande composée pour l'état courant |
| `focusScene()` | donne le focus au textarea de scène |
| `on(evt, cb)` / `off(evt, cb)` | événements `submit`, `ready`, `error`, `cancel`, `reset`, `open` |
| `destroy()` | abort la génération en cours, retire le panneau du DOM |

Le panneau rend `container.appendChild(<.holaf-imagegen>)` : `destroy()` le
retire. `container` doit être un **élément** (`nodeType === 1`) ; sinon le
panneau est construit mais pas attaché (utile en test).

---

## 4. Le cœur PUR (réutilisable sans DOM)

```js
HolafImagegen.STATES                    // ["idle", "running", "ready", "error"]
HolafImagegen.normalizeOptions(opts)    // { formats, workflows, labels, maxSceneChars, … }
HolafImagegen.createState(opts)         // état initial { status: "idle", … }
HolafImagegen.reduce(state, action)     // transition PURE
HolafImagegen.canGenerate(state)        // scène non vide et pas déjà en cours
HolafImagegen.composeRequest(state, opts)
HolafImagegen.normalizeResult(raw)      // { url, caption, width, height } | null
HolafImagegen.normalizeError(raw, fallback)  // { message, code } | null
```

Actions de `reduce` :

| Action | Effet |
| --- | --- |
| `{ type: "scene" \| "format" \| "workflow", value }` | change la valeur ; **ignorée** pendant `running` ; éditer après une `error` revient à `idle` ; un résultat déjà affiché reste affiché |
| `{ type: "submit" }` | `idle`/`ready`/`error` → `running` (refusé si `canGenerate` est faux) |
| `{ type: "success", result }` | `running` → `ready` ; résultat sans URL = **no-op** ; hors `running` = **ignoré** (résultat périmé) |
| `{ type: "failure", error }` | `running` → `error` ; hors `running` = ignoré |
| `{ type: "cancel" }` | `running` → `idle` |
| `{ type: "reset" }` | → `idle` sans résultat (refusé pendant `running`) |

**Règle cardinale** : une action refusée renvoie **le MÊME objet état**
(`===`), jamais une exception. Un hôte qui garde l'état ainsi ne re-rend donc
jamais pour rien.

`normalizeResult(raw)` accepte une chaîne (`url`) ou un objet (`url` / `src` /
`imageUrl`, `caption`, `width`, `height`). `normalizeError(raw, fallback)`
accepte une chaîne, une `Error`, un objet `{ message?, error?, code? }` ; le
`code` est rendu dans l'attribut `data-code` du bloc d'erreur (l'hôte y traduit
son message via son propre dictionnaire).

---

## 5. États et accessibilité

| État | Bouton Générer | Annuler | Spinner | Statut (`role="status"`) |
| --- | --- | --- | --- | --- |
| `idle` | actif si scène non blanche | masqué | masqué | vide |
| `running` | désactivé (`aria-busy="true"`), libellé `labels.running` | visible | visible | `labels.running` |
| `ready` | actif | masqué | masqué | `labels.ready` |
| `error` | actif | masqué | masqué | vide (l'erreur est dans `role="alert"`) |

- l'erreur vit dans un bloc `role="alert"` distinct (`hidden` quand il n'y en a
  pas) ;
- le `data-state` du panneau porte l'état (`[data-state="running"]`…) ;
- la scène et les sélecteurs sont désactivés pendant `running` (en plus du
  verrou du `reduce`) ;
- **aucun `innerHTML`** : titres, erreurs, légendes passent par `textContent` ;
  un `<b>` dans un libellé reste du texte ;
- le spinner est **désactivé** sous `prefers-reduced-motion: reduce` ;
- `maxSceneChars` (défaut 2000, `0` = illimité) pose l'attribut `maxlength`.

---

## 6. Thématiser la brique

Variables posées sur la racine du panneau, **chacune avec un token holaf puis
un repli hex obligatoire** :

| Variable | Défaut |
| --- | --- |
| `--hg-text` | `var(--holaf-text, #c0c0c0)` |
| `--hg-strong` | `var(--holaf-text-bright, #e8eaf0)` |
| `--hg-muted` | `var(--holaf-text-muted, #a8adbd)` |
| `--hg-border` | `var(--holaf-border, #2a2a33)` |
| `--hg-surface` | `var(--holaf-surface-elev, #16161a)` |
| `--hg-input-bg` | `var(--holaf-code-inline-bg, rgba(0, 0, 0, 0.3))` |
| `--hg-accent` | `var(--holaf-accent, #f29a2d)` |
| `--hg-accent-text` | `var(--holaf-accent-text, #101010)` |
| `--hg-danger` | `var(--holaf-danger, #f87171)` |
| `--hg-radius` | `var(--holaf-radius-sm, 4px)` |

Surcharger : poser les variables sur un ancêtre
(`.mon-conteneur { --hg-accent: … }`) ou sur `container` (le panneau est un
enfant de `container`).

---

## 7. Exemple complet (hôte HTTP)

```js
const panel = HolafImagegen.create(document.getElementById("gen"), {
    formats: [
        { id: "square", label: "Carré 1024", width: 1024, height: 1024 },
        { id: "wide", label: "Paysage 1536×1024", width: 1536, height: 1024 },
    ],
    workflows: workflowsFromApi.map((w) => ({ id: w.id, label: w.name })),
    labels: {
        title: "Essayer un workflow",
        scene: "Scène décrite",
        format: "Format",
        workflow: "Style",
        generate: "Générer",
        running: "Génération en cours…",
        error: "La génération a échoué",
    },
    compose: (ctx) => ctx.scene,
    onGenerate: async (request, { signal }) => {
        const res = await fetch("/api/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ request, format: panel.getState().format }),
            signal,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw { message: data.error, code: data.code };
        return { url: data.url, caption: data.caption, width: data.width, height: data.height };
    },
    onOpenImage: (result) => window.open(result.url, "_blank"),
});
```

---

## 8. Ce que la brique ne fait PAS (volontairement)

- le **transport** (HTTP, outil d'agent, file locale) : `onGenerate` ;
- la connaissance des **workflows** (noms, graphe, consignes) : l'hôte fournit
  la liste ;
- la **destination** des fichiers, la persistance, l'historique ;
- la **visionneuse plein écran** du résultat : `onOpenImage` ;
- la **traduction** des messages serveur en langue d'affichage : l'hôte fournit
  `labels` + `code` d'erreur.

---

## 9. Tests

`tests/holaf-imagegen.test.js` couvre le **cœur pur** (normalisation, `reduce`
— identité sur action refusée, verrou `running`, résultat périmé ignoré,
`cancel`/`reset` —, `composeRequest`, `normalizeResult`, `normalizeError`) et
le **rendu DOM** (libellés, options, bouton désactivé sans scène, clic Générer
avec Promise / objet / rejet / exception / sans callback, verrouillage,
Annuler + `AbortSignal`, `setResult`/`setError`/`setState`/`reset`,
`onOpenImage`, `on`/`off`, `destroy`, absence d'`innerHTML`, CSS + nonce +
cycle de vie du `<style>` partagé).
