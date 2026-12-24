# HolafModal — doc d'usage (brique holaf-lib v0.8.1)

Modale autonome : **un seul fichier** (`holaf-modal.js`), zéro dépendance.
Elle gère pour vous : l'overlay sombre, le centrage, la pile de modales
(Échap ne ferme que la dernière ouverte), le blocage du scroll de fond, la
navigation clavier (focus piégé dans la modale), l'accessibilité (aria), le
mobile (92 % de largeur), une **bibliothèque de thèmes** (presets et thèmes
customs, §3), quatre raccourcis tout prêts : `alert`, `confirm`, `prompt`,
`busy` — et, depuis **v0.4.0**, une **modale à contenu libre** (option
`actions`, §2ter) pensée pour les formulaires du projet hôte.

---

## 1. Inclure la brique

Après sync (voir plus bas), le fichier se trouve dans `vendor/holaf/` de votre
projet.

**Option A — chargement global (le plus simple) :**

```html
<script type="module" src="vendor/holaf/holaf-modal.js"></script>

<!-- Ensuite, n'importe quel script de la page peut utiliser HolafModal -->
<script>
    HolafModal.alert("Bonjour", "Ça marche !");
</script>
```

> Note : `type="module"` est obligatoire (le fichier est un module ES). Le
> module s'expose aussi sur `window.HolafModal`, donc vos scripts classiques
> n'ont rien à importer.

**Option B — import ES Module (code moderne, bundler, etc.) :**

```html
<script type="module">
    import { HolafModal } from "./vendor/holaf/holaf-modal.js";
    HolafModal.alert("Bonjour", "Ça marche !");
</script>
```

Le CSS est injecté automatiquement au premier `open()` — rien à inclure.

---

## 2. Usage simple : `HolafModal.open(options)`

```js
const ctrl = HolafModal.open({
    title: "Préférences",
    content: "<p>Le HTML est accepté ici (contenu de confiance).</p>",
    size: "md", // sm | md | lg | xl  (ou width: 560)
    buttons: [
        { text: "Annuler", value: false, type: "cancel" },
        { text: "Enregistrer", value: true, type: "primary",
          onClick: (c) => console.log("enregistré") },
    ],
    onClose: (value) => console.log("fermée avec", value),
});

// Plus tard, fermeture par code :
ctrl.close();
```

### Contrôleur retourné

| Membre                | Rôle                                                        |
|-----------------------|-------------------------------------------------------------|
| `ctrl.el`             | Élément racine de la modale (`.holaf-modal-root`)           |
| `ctrl.body`           | Zone de contenu                                             |
| `ctrl.overlay`        | Le fond sombre (pour tests/positionnement)                  |
| `ctrl.close(value)`   | Ferme la modale (idempotent) ; `value` transmis à `onClose` |
| `ctrl.setTitle(str)`  | Change le titre (toujours en `textContent`, jamais innerHTML) |
| `ctrl.setContent(c)`  | Remplace le contenu (string ou Node DOM)                    |
| `ctrl.setBusy(true, "msg")` | Voile interne avec spinner (attente dans la modale)   |
| `ctrl.bringToFront()` | Passe la modale au premier plan (et au sommet de la pile)   |

### Options de `open()`

| Option           | Défaut | Rôle                                                                    |
|------------------|--------|-------------------------------------------------------------------------|
| `title`          | `""`   | Titre (texte brut, sécurisé)                                            |
| `content`        | —      | String HTML **de confiance** ou Node DOM (recommandé)                   |
| `size`           | `md`   | `sm` (340px), `md` (440px), `lg` (640px), `xl` (860px)                  |
| `width`          | —      | Largeur custom (nombre px ou string CSS) — surcharge `size`             |
| `buttons`        | `[]`   | Voir ci-dessous                                                         |
| `modal`          | `true` | `true` : fond sombre cliquable ; `false` : boîte centrée sans fond (la page reste cliquable) |
| `id`             | —      | Anti-doublon : si déjà ouverte, elle repasse au premier plan (pas de 2e copie) |
| `closeOnEscape`  | `true` | Échap ferme la modale — **seulement si elle est au sommet de la pile**  |
| `closeOnOverlay` | `true` | Clic sur le fond = fermer                                               |
| `scrollLock`     | `true` | Bloque le scroll de la page tant qu'une modale est ouverte              |
| `focusTrap`      | `true` | Tab circule uniquement dans la modale                                   |
| `theme`          | —      | Thème de CETTE instance : string (nom de thème enregistré), objet `--hm-*`, ou `{ preset, vars }` — voir §3 |
| `onOpen(ctrl)`   | —      | Appelé après l'ouverture                                                |
| `onClose(value)` | —      | Appelé à la fermeture avec la valeur passée à `close()`                 |
| `draggable`      | `false`| **v0.3.0** : la fenêtre se déplace par le header (drag, clamp viewport)  |
| `resizable`      | `false`| **v0.3.0** : 8 poignées de redimensionnement (minWidth 280 / minHeight 120) |
| `minWidth`/`minHeight` | 280/120 | **v0.3.0** : bornes du resize (si `resizable`)                    |
| `storageKey`     | —      | **v0.3.0** : persiste position/taille (voir § Fenêtre)                  |
| `persistPos`/`persistSize` | `true`/`true` | **v0.3.0** : quelles dimensions persister            |
| `storageGet`/`storageSet` | — | **v0.3.0** : callbacks de stockage personnalisés (défaut localStorage) |
| `zoom`           | —      | **v0.3.0** : `true` ou `{ key, min, max, step }` → boutons −/+ sur le contenu |
| `headerRight`    | —      | **v0.3.0** : Node inséré dans le header avant le bouton fermer          |
| `labels`         | —      | **v0.3.0** : `{ ok, cancel, close, loading }` — libellés des boutons/fermeture/chargement |
| `actions`        | `[]`   | **v0.4.0** : modale à contenu libre — boutons du footer, dont la soumission de formulaires (§2ter) |
| `injectStyles`   | `true` | **v0.4.2** : `false` → la brique n'injecte PAS son `<style>` (mode CSS externe, §5ter) |
| `contentHtml`    | `true` | **v0.8.0** : `content` en **string** → `true` = interprété comme du HTML (rétro-compatible), `false` = affiché **tel quel** (`textContent`, aucun balisage). Sans effet sur un Node ou une fonction. Voir §5quater |

### Boutons

```js
buttons: [{
    text: "Supprimer",       // libellé (texte brut)
    value: "deleted",        // valeur passée à onClose
    type: "danger",          // primary (défaut) | danger | cancel
    onClick: (ctrl) => {…},  // callback au clic (retour false = ne pas fermer)
    close: false,            // true (défaut) : le clic ferme la modale
    guard: false,            // false : ce bouton ignore le guard global
}]
```

### Thème par instance

Les variables (`--hm-*`) vivent sur la racine de la modale — jamais sur
`:root` — donc chaque instance peut être re-colorée indépendamment. L'option
`theme` accepte un objet de variables, un nom de thème enregistré, ou un
`{ preset, vars }` : tout est détaillé dans la section suivante.

---

## 2bis. Fenêtre (v0.3.0) — drag / resize / persistance / zoom

Toutes les options de cette section sont **OPT-IN** : sans elles, la modale
reste **centrée, non-draggable, non-resizable** (comportement historique
strictement inchangé). Le markup et le CSS par défaut ne changent pas ; les
classes ajoutées (poignées, boutons zoom) n'apparaissent que si l'option
correspondante est activée.

### `draggable: true`

La fenêtre se déplace par le **header** (les clics sur un bouton/input/select/
textarea/lien du header ne déclenchent pas le drag). Position clampée au
viewport (marge 10 px) :

```js
HolafModal.open({ title: "Fenêtre", content: "…", draggable: true });
```

### `resizable: true`

8 poignées (`n/s/e/w/ne/nw/se/sw`) sur la racine redimensionnent la fenêtre,
avec `minWidth` (280) / `minHeight` (120) et clamp viewport :

```js
HolafModal.open({ title: "Fenêtre", content: "…", resizable: true, minWidth: 320, minHeight: 200 });
```

### Persistance : `storageKey` + `persistPos` / `persistSize`

Avec `storageKey`, la position/taille est **restaurée à l'ouverture** (clampée
viewport) et **sauvegardée à la fermeture** ainsi qu'à la fin de chaque
drag/resize :

```js
HolafModal.open({ title: "Fenêtre", content: "…", draggable: true, resizable: true, storageKey: "ma-fenetre" });
```

- `persistPos` (défaut `true`) : persiste `left`/`top` ;
- `persistSize` (défaut `true`) : persiste `width`/`height`.

Par défaut le stockage est `localStorage` sous la clé
`holaf-modal-rect:<storageKey>`. Pour brancher votre propre store, fournissez
les callbacks `storageGet(key)` / `storageSet(key, rect)` :

```js
HolafModal.open({
    title: "Fenêtre", content: "…", draggable: true, storageKey: "ma-fenetre",
    storageGet: (k) => monStore.get(k),
    storageSet: (k, rect) => monStore.set(k, rect),
});
```

### `zoom`

`zoom: true` (ou `{ key, min, max, step }`) ajoute deux petits boutons **−/+**
dans le header qui appliquent un facteur de zoom sur le **contenu** (via
`style.zoom` sur le body, repli `transform: scale` si non supporté). Le niveau
est persisté sous `holaf-modal-zoom:<key|id>` :

```js
HolafModal.open({ title: "Canevas", content: "…", zoom: { key: "canevas", min: 0.5, max: 2, step: 0.1 } });
```

### `headerRight`

Un **Node** inséré dans le header, avant le bouton fermer :

```js
const badge = document.createElement("span");
badge.textContent = "BETA";
HolafModal.open({ title: "Réglages", content: "…", headerRight: badge });
```

### `content` fonction

Si `content` est une **fonction**, elle est appelée avec le body :

```js
HolafModal.open({
    title: "Formulaire",
    content: (body) => {
        const input = document.createElement("input");
        input.className = "holaf-modal-input";
        body.appendChild(input);
    },
});
```

### `labels`

`labels: { ok, cancel, close, loading }` personnalise les libellés des boutons
des helpers, du bouton fermer et du chargement (`busy`) :

```js
await HolafModal.confirm("Supprimer ?", "Sûr ?", { labels: { ok: "Oui", cancel: "Non" } });
HolafModal.busy(undefined, { labels: { loading: "Patientez…" } });
```

### `alert` icon

`alert(title, msg, { icon })` affiche un div icône au-dessus du message (défaut :
aucune icône) :

```js
await HolafModal.alert("Attention", "Action irréversible.", { icon: "⚠️" });
```

---

## 2ter. Modale à contenu libre (v0.4.0) — `actions`

L'option `actions` étend `open()` en **additif** pour le cas d'une modale
qui héberge un **formulaire du projet hôte** (ex. la modale de config de
Homy). Le `content` est un Node DOM (votre `<form>`), et les `actions` sont
des boutons rendus dans le footer. Les API existantes (`buttons`, helpers,
fenêtre, thèmes) sont **strictement inchangées** — on peut même utiliser
`buttons` et `actions` ensemble.

```js
const form = document.createElement("form");
form.id = "settings-form-1";
form.setAttribute("novalidate", "");
form.innerHTML = `
    <label>Nom<input name="name" value="Alice"></label>
    <label>Couleur<input name="color" value="#ff8800"></label>
    <div id="errorEl" role="alert"></div>
`;

const ctrl = HolafModal.open({
    title: "Configurer le widget",
    content: form,                     // contenu libre : votre formulaire
    actions: [{
        label: "Enregistrer",
        type: "primary",
        form: "settings-form-1",       // → bouton type="submit" + form="settings-form-1"
    }],
});

// Le projet hôte pilote TOUTE la logique de validation :
form.addEventListener("submit", (e) => {
    e.preventDefault();
    const ok = collect();              // votre collect()/validation
    if (!ok) { errorEl.textContent = "…"; return; } // erreur dans errorEl
    await patch(...);
    ctrl.close();                      // fermeture décidée par le hôte
});
```

### Comment ça marche

- Une action avec `form: "id"` (id d'un `<form>` du contenu) est rendue en
  `type="submit"` avec l'attribut HTML `form="id"`. Le clic déclenche la
  **soumission native** du formulaire → votre écouteur `submit` (qui fait la
  validation, le PATCH… et appelle `ctrl.close()` quand tout est bon). C'est
  le même mécanisme qu'un bouton situé hors du `<form>` mais associé via
  `form=`. Le **bouton Save reste donc hors du formulaire** tout en
  soumettant : le focus trap, Échap et le clic overlay fonctionnent dans la
  coque, le hôte garde toute sa logique.
- Une action **sans** `form` se comporte comme un `button` : elle peut porter
  `value`, `onClick(ctrl)` (retour `false` = ne pas fermer), `className`,
  `autoFocus`, `close`, `guard`. La fermeture est alors gérée par la brique
  (comme les `buttons`).

### Signature d'une action

```js
actions: [{
    label: "Enregistrer", // libellé (texte brut)
    type: "primary",      // primary (défaut) | danger | cancel
    className: "",        // classe(s) supplémentaire(s) sur le bouton
    value: true,          // valeur passée à onClose (si fermeture gérée par la brique)
    form: "settings-form-1", // id d'un <form> du contenu → bouton submit natif
    autoFocus: true,      // focus initial (1er focusable de la modale)
    onClick: (ctrl) => {}, // callback (retour false = ne pas fermer)
    close: true,          // false : le clic ne ferme pas la modale
    guard: true,          // false : ce bouton ignore le guard global
}]
```

### Focus trap, Échap, overlay — dans la coque

- Le **focus trap couvre le contenu injecté** : `Tab`/`Shift+Tab` parcourent
  en boucle les champs du formulaire, le bouton fermer et les actions (c'est
  le sélecteur focusable historique, qui inclut `input`/`select`/`textarea`).
- **Échap** ferme le sommet de la pile (si `closeOnEscape !== false`),
  **clic overlay** ferme (si `closeOnOverlay !== false`) — comportement
  inchangé, appliqué au contenu libre.
- **Thèmes** : `theme` / `setTheme` s'appliquent aux variables de la racine
  de la modale, et le contenu injecté les hérite (le formulaire de votre
  projet est ainsi coloré par le thème de la coque).

---

## 3. Thèmes

La brique embarque une **bibliothèque de thèmes** : des palettes prédéfinies
génériques (aucune couleur propre à un projet — elles servent à harmoniser
tous vos outils) et la possibilité de déclarer vos propres thèmes.

### Priorité de résolution (à chaque `open()`)

    open({ theme })   >   HolafModal.setTheme()   >   défauts de la brique

- une modale **sans** option `theme` reçoit le thème global s'il existe, sinon
  les défauts sombres historiques ;
- `theme: null` (ou `""`) : **aucun** thème pour cette modale, y compris le
  thème global (opt-out explicite) ;
- l'option `theme` reste acceptée sous sa forme historique (objet de
  variables) — comportement strictement inchangé.

### Catalogue de thèmes : 6 familles × 2 modes (V2 — v0.6.0 ; valeurs v0.7.0 — variante C)

Enregistrés au chargement de la brique : **12 combinaisons `<famille>-<mode>`**
(catalogue aligné sur `HolafTokens` 0.6.0) plus les **4 noms historiques**
remappés en alias. Contraste des textes ≥ 4.5:1, radius 12px et font-size 14px
partout. ⚠️ **Depuis la variante C**, les 6 familles **partagent la même
surface** (gris neutre, chroma 0) : c'est **l'accent** qui les distingue.

| Famille    | `<famille>-light`                       | `<famille>-dark`                        |
|------------|-----------------------------------------|-----------------------------------------|
| `corail`   | fond #eeeeee · accent #9c045e           | fond #171717 · accent #fa7fb5           |
| `ambre`    | fond #eeeeee · accent #7a4800           | fond #171717 · accent #f29a2d           |
| `emeraude` | fond #eeeeee · accent #276701           | fond #171717 · accent #7fc765           |
| `turquoise`| fond #eeeeee · accent #07606c           | fond #171717 · accent #0ec7de           |
| `amethyste`| fond #eeeeee · accent #4d41b0           | fond #171717 · accent #a1a3ff           |
| `neutre`   | fond #eeeeee · accent #515457           | fond #171717 · accent #aeb1b5           |

Les 12 presets sont les **miroirs** des presets homonymes de `HolafTokens` 0.6.0
(variante C — mêmes surfaces, même texte, même accent) — pour que page, modale
et toast restent alignés quelle que soit la famille/mode choisie. Correspondance :

| Variable modale       | Clé HolafTokens | Variable modale         | Clé HolafTokens   |
|-----------------------|-----------------|-------------------------|-------------------|
| `--hm-bg`             | `surface`       | `--hm-accent`           | `accent`          |
| `--hm-bg-secondary`   | `surface-elev`  | `--hm-accent-hover`     | `accent-hover`    |
| `--hm-bg-input`       | `surface-raised`| `--hm-accent-text`      | `accent-text`     |
| `--hm-text`           | `text`          | `--hm-danger`           | `danger`          |
| `--hm-text-secondary` | `text-muted`    | `--hm-danger-text`      | `danger-text`     |
| `--hm-border`         | `border`        | `--hm-danger-hover`     | `danger-hover`    |

`--hm-radius` / `--hm-font-size` / `--hm-shadow` reprennent les valeurs de PAGE
de `HolafTokens` (radius 12px, font-size 14px, ombre `0 18px 50px` par mode),
tandis que `--hm-overlay-bg` / `--hm-busy-bg` sont dérivés du mode (clair :
scrim zinc + busy 0.82 ; sombre : scrim teinté du fond à 0.55 + busy 0.85).

**Alias historiques (remappés V2)** — valeurs rigoureusement identiques :

| Nom historique | Alias de (V2)     |
|----------------|-------------------|
| `dark`         | `amethyste-dark`  |
| `light`        | `amethyste-light` |
| `midnight`     | `amethyste-dark`  |
| `slate`        | `neutre-dark`     |

Ces remaps suivent la table `HolafTokens.MIGRATIONS` (0.4.0).

> **v0.7.0** : **miroir de la VARIANTE C** (`HolafTokens` 0.6.0) — les 12 presets
> sont recopiés à l'identique (surfaces gris neutre chroma 0, rampe unique
> partagée, accent inchangé) ; mapping et API inchangés. Le défaut du CSS injecté
> (`amethyste-dark`) suit. **Bump MINOR** (rupture de valeurs de palette).
>
> **v0.6.1 (PATCH)** : miroir du correctif de contraste `HolafTokens` 0.4.1 — les
> 6 `--hm-text-secondary` mirorant un `text-muted` corrigé (`ambre-light`,
> `emeraude-light`, `turquoise-light`, `corail-dark`, `amethyste-dark`,
> `neutre-dark`) sont mis à jour à l'identique ; le défaut du CSS injecté
> (`amethyste-dark`) suit. Aucune API ne change.

`dark` reproduit **strictement** les défauts de la brique :
`theme: "dark"` ≡ aucune option `theme` (zéro surprise visuelle).

```js
HolafModal.open({ title: "Réglages", content: "…", theme: "light" });          // amethyste-light
HolafModal.open({ title: "Analyse",  content: "…", theme: "emeraude-dark" }); // famille émeraude sombre
HolafModal.open({ title: "Détail",   content: "…", theme: "turquoise-dark" }); // famille turquoise sombre
```

> Les presets ne figent **pas** `--hm-width` : la largeur reste gouvernée par
> `size` / `width`, même avec un thème actif.

### Thème global par défaut : `setTheme` / `clearTheme`

Pour harmoniser TOUTES les modales d'un outil, réglez le thème une fois à
l'init du projet :

```js
HolafModal.setTheme("light");                                  // nom de thème enregistré
HolafModal.setTheme({ preset: "midnight", vars: { "--hm-radius": "16px" } }); // preset + surcharges
HolafModal.setTheme({ "--hm-accent": "#0ea5e9" });             // objet brut (comme open)
HolafModal.clearTheme();                                       // retour aux défauts sombres
```

- **Volatil, en mémoire uniquement** : rien n'est écrit en localStorage. La
  persistance du choix de l'utilisateur (s'il y en a une) est l'affaire du
  projet hôte, qui rejouera `setTheme` à l'init.
- La résolution se fait à chaque `open()` : re-enregistrer un thème prend
  effet sur les modales ouvertes ensuite (les modales déjà affichées ne sont
  pas retouchées).
- Les helpers (`alert`, `confirm`, `prompt`, `busy`) héritent du thème global
  comme n'importe quelle modale ; `alert`/`confirm`/`prompt` acceptent aussi
  une option `theme` individuelle.

### Thèmes customs : `register` / `get` / `list` / `update`

```js
// Un thème = un objet de variables --hm-* (les mêmes clés que l'option theme).
HolafModal.themes.register("foret", {
    "--hm-bg": "#12211a",
    "--hm-bg-secondary": "#1a2f24",
    "--hm-bg-input": "#0d1812",
    "--hm-text": "#e6f0ea",
    "--hm-text-secondary": "#9db8aa",
    "--hm-border": "#2c4a3a",
    "--hm-accent": "#34d399",
    "--hm-accent-hover": "#6ee7b7",
    "--hm-accent-text": "#0c1f16",
});

HolafModal.open({ title: "Atelier", theme: "foret" }); // utilisable comme un preset

HolafModal.themes.list();        // → ["corail-light", …, "neutre-dark", "dark", "light", "midnight", "slate", "foret"]
HolafModal.themes.get("foret");  // → copie des variables (le registre est protégé)
HolafModal.themes.get("nul");    // → null
```

- `register(name, vars)` : enregistre ou **remplace** un thème. Seules les
  clés commençant par `--` sont conservées (valeurs stringifiées) — même
  règle que l'option `theme` de `open()`. Le retour est une **copie
  protégée** : muter ce que renvoie `register` ne corrompt pas le registre.
- `get(name)` retourne une **copie** : muter le résultat ne touche pas le
  registre.
- `update(name, vars)` (v0.3.0) : **fusionne** les variables d'un thème
  enregistré (les clés fournies écrasent, les autres restent) — utile pour un
  hôte qui recalcule ses vars. Si le thème n'existe pas, il est enregistré à
  la place (avec un avertissement). Retourne une copie protégée du thème
  résultant :

```js
HolafModal.themes.update("foret", { "--hm-accent": "#0ea5e9" });
```

### Preset + surcharge (override)

```js
HolafModal.open({
    title: "Suppression",
    theme: {
        preset: "midnight",                 // base = thème enregistré
        vars: {                             // surcharges : priorité maximale
            "--hm-danger": "#f43f5e",
            "--hm-danger-hover": "#e11d48",
        },
    },
    buttons: [{ text: "Supprimer", value: true, type: "danger" }],
});
```

Ordre de priorité des variables : surcharges `vars` > preset > défauts de la
brique. Si le `preset` cité n'existe pas, un avertissement est émis et les
surcharges seules s'appliquent (repli gracieux sur les défauts pour le reste).

Les clés `--hm-*` posées **à la racine** du spec, à côté de `preset`, sont
aussi acceptées (v0.2.1) : elles sont fusionnées dans les surcharges, après
le preset. L'écriture courte `theme: { preset: "dark", "--hm-accent": "#123" }`
est donc équivalente à `theme: { preset: "dark", vars: { "--hm-accent": "#123" } }`.
En cas de doublon entre une clé racine et `vars`, c'est `vars` (champ
officiel) qui garde la priorité.

> Note : un nom de thème inconnu ne déclenche l'avertissement qu'**une seule
> fois par nom** (à l'`open()` ou au `setTheme` selon le cas) — pas de spam
> console à chaque ouverture. Le compteur est remis à zéro si le thème est
> enregistré ensuite ou après `clearTheme()`.

---

## 4. Les raccourcis (helpers Promise)

```js
// Alerte — se referme avec OK (ou Échap)
await HolafModal.alert("Sauvegarde", "Ton backup est terminé ✅");

// Confirmation → true / false. danger:true → bouton rouge.
const ok = await HolafModal.confirm("Supprimer le dossier ?", "Action irréversible.", {
    danger: true,
    confirmText: "Supprimer",
    guard: async () => {
        // validation async avant fermeture ; retourner false = rester ouverte
        return await checkNoFileOpen();
    },
});
if (ok) deleteFolder();

// Saisie → string (ou null si annulé). Entrée dans le champ = valider.
const name = await HolafModal.prompt("Nom du profil", "Comment l'appeler ?", {
    placeholder: "ex: Atelier",
    initial: "Mon profil",
});
if (name !== null) createProfile(name); // "" = chaîne vide acceptée

// Attente non fermable (ni croix, ni Échap, ni fond) → close() par code
const wait = HolafModal.busy("Upload en cours…");
try {
    await doUpload();
    wait.set("Presque fini…");   // changer le message
} finally {
    wait.close();                // refermer
}
```

Les helpers refusent la fermeture par clic sur le fond (anti-dismiss
accidentel) ; `alert`/`confirm`/`prompt` se ferment par leurs boutons ou Échap.
Ils héritent du thème global et acceptent une option `theme` (string, objet
ou `{ preset, vars }`) transmise à `open()` :

```js
await HolafModal.confirm("Passer en clair ?", "Toute l'app suivra.", { theme: "light" });
```

---

## 5. Comportements garantis

- **Pile d'overlays** : toutes les modales s'empilent ; une pression sur Échap
  ne ferme que la plus récente (le sommet). Si le sommet interdit Échap
  (`closeOnEscape:false`), rien ne se ferme — jamais de cascade.
- **Z-index** : compteur global unique, base 100 000 → chaque modale ouverte
  ou `bringToFront()` passe au-dessus, sans jamais écraser les valeurs du site.
- **Scroll-lock** : le body reçoit `holaf-modal-open { overflow:hidden }` ;
  avec plusieurs modales empilées, le scroll n'est rendu qu'à la dernière
  fermeture (compteur interne).
- **Anti-doublon** : `open({ id: "reglages" })` appelé deux fois ne crée pas
  de doublon — la modale existante est remise au premier plan.
- **Mobile (<768px)** : la modale se centre en 92vw.
- **Sans localStorage, sans drag, sans resize** : c'est le rôle de la future
  brique HolafWindow.
- **Thèmes** : variables résolues à l'ouverture (`open.theme` > `setTheme`
  global > défauts) ; rien n'est posé sur `:root`, rien n'est persisté.

---

## 5bis. CSP strict (nonce) — optionnel et rétrocompatible

Un hôte à CSP stricte (`style-src 'self'`, **sans** `'unsafe-inline'`) bloque
le `<style id="holaf-modal-style">` injecté par la brique. Fournissez le
**nonce** de la page, de deux façons (la seconde prime sur la première) :

```js
// 1) Nonce GLOBAL (une fois à l'init) :
HolafModal.setStyleNonce(monNonce);
HolafModal.setStyleNonce(null);   // réinitialiser → comportement par défaut

// 2) Nonce PAR APPEL (prime sur le global) :
HolafModal.open({ title: "…" }, { nonce: monNonce });
HolafModal.open({ title: "…", nonce: monNonce }); // ou champ `nonce` des options
// Les helpers acceptent aussi `nonce` :
await HolafModal.alert("Titre", "Message", { nonce: monNonce });
```

- **Optionnel** : sans nonce configuré, le `<style>` est injecté exactement
  comme avant — même `id`, même CSS, même point d'insertion, **aucun attribut
  ajouté**. Un appelant existant n'a rien à modifier.
- Le nonce est posé sur l'élément **avant** son insertion dans le `<head>`.
- `setStyleNonce(null)` (ou `""`) réinitialise ; une valeur `null`/`""`
  passée par appel est un « aucun nonce » explicite qui surcharge le global.

---

## 5ter. Mode CSS Externe (`getCss()` + `injectStyles`) — v0.4.2

Alternative propre au nonce pour un hôte à CSP strict (`style-src 'self'`) :
**servir le CSS comme fichier `.css` statique** et désactiver l'injection JS.

1. **Récupérer le CSS** via `HolafModal.getCss()` (chaîne complète, strictement
   identique au contenu du `<style id="holaf-modal-style">` injecté par défaut).
   Écrivez-la une fois dans un fichier servi par votre projet :

   ```js
   HolafModal.getCss(); // → chaîne CSS complète → ex. vendor/holaf/holaf-modal.css
   ```

   ```html
   <link rel="stylesheet" href="/vendor/holaf/holaf-modal.css">
   ```

2. **Désactiver l'injection** avec l'option `injectStyles` (boolean, défaut
   `true`) :

   ```js
   // Global (une fois à l'init) :
   HolafModal.configure({ injectStyles: false });
   HolafModal.configure({ injectStyles: true });  // rétablir le défaut

   // …ou par appel (prime sur le réglage global) :
   HolafModal.open({ title: "…" }, { injectStyles: false });
   HolafModal.open({ title: "…", injectStyles: false }); // champ des options
   // Les helpers acceptent aussi l'option :
   await HolafModal.alert("Titre", "Message", { injectStyles: false });
   ```

- **Priorité** : option par appel (2ᵉ argument, puis champ `opts`) >
  `configure({ injectStyles })` global > défaut `true`. Seul `false` désactive
  l'injection.
- Avec `injectStyles: false`, **aucune** balise `<style>` n'est créée ni
  insérée : la brique considère que le CSS est déjà chargé.
- **Avantage majeur** : compatibilité **totale** avec `style-src 'self'`
  **sans nonce** — inutile de gérer/passer un nonce côté backend. Le mode nonce
  (§5bis) reste disponible si l'on préfère l'injection JS.
- **Rétrocompatible** : sans configuration, le comportement historique
  (injection du `<style>`) est strictement inchangé.

---

## 5quater. SÉCURITÉ — `content` en string : HTML ou texte ? (`contentHtml`, v0.8.0)

C'était le **seul** endroit du kit où une *string* était du HTML par défaut
(`HolafToast` exige `html: true`, `HolafInfopane` exige `html` au niveau
instance, et les helpers `alert`/`confirm`/`prompt`/`busy` passent par
`textContent`). Conséquence : un simple

```js
HolafModal.open({ content: "<p>" + err.message + "</p>" });   // ⚠ XSS stocké
```

injectait le message serveur comme du balisage.

Le contrat est désormais **explicite** :

| `contentHtml` | Effet sur une **string**                    |
| ------------- | ------------------------------------------- |
| `true` (défaut) | `innerHTML` — rétro-compatible, le contenu est réputé de confiance |
| `false`       | `textContent` — la chaîne est affichée **littéralement**, aucun balisage interprété |
| —             | un **Node** ou une **fonction** est rendu comme avant, quel que soit le drapeau |

Pourquoi le défaut reste `true` : les projets hôtes passent massivement du
HTML légitime (formulaires, tableaux, listes) et changer le défaut casserait
leur UI. En contrepartie, la forme risquée est signalée :

```js
// UN SEUL console.warn par page, et seulement si la chaîne contient "<"
// sans que l'hôte ait choisi explicitement :
[HolafModal] `content` est interprété comme du HTML. Si la chaîne contient
une donnée serveur (message d'erreur, nom…), passez `contentHtml: false`
(ou un Node) pour éviter un XSS.
```

Bonnes pratiques :

```js
// 1) Donnée serveur → texte brut (aucun balisage interprété) :
HolafModal.open({ title: "Erreur", content: err.message, contentHtml: false });

// 2) HTML légitime construit par l'hôte → Node (le plus sûr), ou string :
const p = document.createElement("p"); p.textContent = userInput;
HolafModal.open({ title: "Détail", content: p });

// 3) Changer d'avis sur une modale déjà ouverte :
ctrl.setContentHtml(false); ctrl.setContent(err.message);
```

`ctrl.setContent(c)` hérite du `contentHtml` passé à `open()` (et de
`ctrl.setContentHtml(flag)`) : une modale ouverte en mode texte le reste
pour ses re-rendus.

---

## 6. Procédure de sync (mettre à jour / installer dans un projet)

Le fichier consommé vit dans `vendor/holaf/` du projet cible. Depuis ce dépôt
holaf-ui :

```bash
# Copier toutes les briques vers le projet cible :
DEST=/chemin/vers/mon-projet ./scripts/sync-holaf-ui.sh
# → copie js/*.js vers /chemin/vers/mon-projet/vendor/holaf/
```

Puis, dans le projet cible, committer `vendor/holaf/` pour figer la version
utilisée. Pour mettre à jour plus tard : `git pull` dans holaf-ui, relancer le
même script, committer à nouveau. Vérifier la version avec
`HolafModal.version` (v0.7.0).

---

## 7. Notes techniques

- Fichier **dual** : module ES (export) **et** global `window.HolafModal`.
- Un **seul** listener `keydown` au niveau document pour tout le module
  (Échap + Tab du focus trap), en capture, supprimé… jamais : installé une
  fois, il est inactif quand aucune modale n'est ouverte.
- `content` en string passe par `innerHTML` **par défaut** (le HTML fourni est
  réputé de confiance). Pour toute donnée utilisateur, passez `contentHtml:
  false`, ou un **Node** :
  `const p = document.createElement("p"); p.textContent = userInput;`
  (voir §5quater).
- **Thèmes** : le registre (`HolafModal.themes`) vit en mémoire — les presets
  sont déclarés au chargement du fichier, les thèmes customs par le projet ;
  `setTheme` est lui aussi volatil (pas de localStorage, par conception).
- Tests : `npm test` (vitest + jsdom) dans ce dépôt.
## 8. Version

- **0.8.1** — **CORRECTIF (bug secondaire 6)** : `actions[].className` peut
  contenir PLUSIEURS classes (séparées par des espaces) — `classList.add("a b")`
  levait `InvalidCharacterError` et la modale ne s'ouvrait pas. Décomposition
  sur `\s+` + `try/catch` par jeton ; le préfixe `.` est retiré classe par
  classe.
- **0.8.0** — `contentHtml` (sécurité) : `content` en string n'est plus du HTML
  implicite.
