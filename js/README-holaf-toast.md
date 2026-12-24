# HolafToast — notifications flottantes (toasts)

Brique autonome, **zéro dépendance runtime** : un seul fichier
`holaf-toast.js` à copier dans un projet. Notifications en coin d'écran,
empilées, avec auto-dismiss, pause au survol, actions cliquables, **fonds
teintés par type** (avec fallback), **thèmes** (registre + presets) et
**6 positions**.

**Version : 0.8.1**

---

## Nouveautés v0.5.0 — position configurable

`HolafToast.configure({ position })` accepte désormais les **6 presets** et
l'**empilement / les animations sont adaptés à chaque position** :

- **Position configurable** : `top-right` (défaut), `top-center`, `top-left`,
  `bottom-right`, `bottom-center`, `bottom-left`. Une valeur inconnue (ou une
  configuration sans position) retombe **sûrement sur `top-right`**.
- **Empilement bottom** : pour les positions `bottom-*`, le toast le plus
  récent reste **collé au bord bas** (la pile grimpe vers le haut) — même avec
  `newestFirst: true` (qui ne s'applique qu'aux positions `top-*`).
- **Animations par position** : slide depuis le côté du bord auquel colle le
  conteneur (droite pour `*-right`, gauche pour `*-left`, vers le haut pour
  `bottom-center`, vers le bas pour `top-center`), sortie en fondu du même
  côté. Les keyframes homonymes historiques restent la base.

Rétrocompatible : sans configuration, le comportement historique est
strictement inchangé.

## Inclusion

```html
<!-- Chargement global : window.HolafToast devient disponible partout -->
<script type="module" src="vendor/holaf/holaf-toast.js"></script>

<script>
    HolafToast.success("Enregistré !");
</script>
```

Ou en import ES Module :

```html
<script type="module">
    import { HolafToast } from "./vendor/holaf/holaf-toast.js";
    HolafToast.info("Bonjour");
</script>
```

Le CSS est **auto-injecté une seule fois** (`<style id="holaf-toast-style">`).
Classes scoppées `.holaf-toast-*`, variables `--ht-*` déclarées sur la racine
du conteneur (`.holaf-toast-container`), jamais sur `:root` — surchargez-les
par sélecteur CSS dans votre projet si besoin.

## CSP strict (nonce) — optionnel et rétrocompatible

Un hôte à CSP stricte (`style-src 'self'`, **sans** `'unsafe-inline'`) bloque
le `<style id="holaf-toast-style">` injecté par la brique. Fournissez le
**nonce** de la page, de deux façons (la seconde prime sur la première) :

```js
// 1) Nonce GLOBAL (une fois à l'init) :
HolafToast.setStyleNonce(monNonce);
HolafToast.setStyleNonce(null);   // réinitialiser → comportement par défaut

// 2) Nonce PAR APPEL (prime sur le global) :
HolafToast.show({ message: "…" }, { nonce: monNonce });
HolafToast.show({ message: "…", nonce: monNonce }); // ou champ `nonce` des options
// Les helpers transmettent `nonce` :
HolafToast.success("Enregistré", { nonce: monNonce });
```

- **Optionnel** : sans nonce configuré, le `<style>` est injecté exactement
  comme avant — même `id`, même CSS, même point d'insertion, **aucun attribut
  ajouté**. Un appelant existant n'a rien à modifier.
- Le nonce est posé sur l'élément **avant** son insertion dans le `<head>`.
- `setStyleNonce(null)` (ou `""`) réinitialise ; une valeur `null`/`""`
  passée par appel est un « aucun nonce » explicite qui surcharge le global.

## Mode CSS Externe — alternative au nonce (v0.5.2)

Alternative propre au nonce pour un hôte à CSP strict (`style-src 'self'`) :
**servir le CSS comme fichier `.css` statique** et désactiver l'injection JS.

1. **Récupérer le CSS** via `HolafToast.getCss()` (chaîne complète, strictement
   identique au contenu du `<style id="holaf-toast-style">` injecté par défaut) :

   ```js
   HolafToast.getCss(); // → chaîne CSS complète → ex. vendor/holaf/holaf-toast.css
   ```

   ```html
   <link rel="stylesheet" href="/vendor/holaf/holaf-toast.css">
   ```

2. **Désactiver l'injection** avec l'option `injectStyles` (boolean, défaut
   `true`) :

   ```js
   // Global (une fois à l'init) :
   HolafToast.configure({ injectStyles: false });
   HolafToast.configure({ injectStyles: true });  // rétablir le défaut

   // …ou par appel (prime sur le réglage global) :
   HolafToast.show({ message: "…", injectStyles: false });
   // Les helpers acceptent aussi l'option :
   HolafToast.success("OK", { injectStyles: false });
   ```

- **Priorité** : option par appel (2ᵉ argument, puis champ `opts`) >
  `configure({ injectStyles })` global > défaut `true`. Seul `false` désactive
  l'injection.
- Avec `injectStyles: false`, **aucune** balise `<style>` n'est créée ni
  insérée : la brique considère que le CSS est déjà chargé.
- **Avantage majeur** : compatibilité **totale** avec `style-src 'self'`
  **sans nonce** — inutile de gérer/passer un nonce côté backend. Le mode nonce
  (section précédente) reste disponible si l'on préfère l'injection JS.
- **Rétrocompatible** : sans configuration, le comportement historique
  (injection du `<style>`) est strictement inchangé.

## Usage

### `HolafToast.show(options)` → `{ close, update }`

```js
const t = HolafToast.show({
    message: "Traitement terminé",        // texte (obligatoire en pratique)
    title: "Export",                       // titre optionnel
    type: "success",                       // info | success | warning | error (info)
    duration: 4000,                        // ms avant fermeture auto (4000 ; 0 = persistant)
    position: "top-right",                 // voir § Positions (top-right)
    theme: "light",                        // voir § Thèmes (aucun par défaut)
    closeOnClick: true,                    // fermer en cliquant le toast (false)
    onShow: (ctrl) => {},
    onClose: (reason) => {},               // 'timeout' | 'click' | 'manual' | 'replaced'
    injectStyles: true,                    // v0.5.2 : false → pas d'injection du <style> (CSS externe)
});

t.update({ message: "Fini à 100 %", type: "success" }); // modifie à chaud
t.close();                                                // ferme ('manual')
```

### Helpers raccourcis

```js
HolafToast.success("Opération réussie");
HolafToast.error("Échec de la connexion", { duration: 0 }); // reste affiché
HolafToast.warning("Espace disque faible", { position: "bottom-right" });
HolafToast.info("Nouvelle version disponible");
```

Équivalents à `show({ message, type, ...opts })`.

### id métier : `show({ id })`, `update(idOrCtrl, opts)`, `hide(idOrCtrl)` (v0.3.0)

Vous pouvez donner un **id métier** (string) à un toast. Si un toast **vivant**
porte déjà cet id, `show({ id })` **met à jour son contenu** au lieu d'en créer
un nouveau (pratique pour une progression, un état unique…) :

```js
HolafToast.show({ id: "upload", message: "Démarrage…", duration: 0 });
HolafToast.show({ id: "upload", message: "50 %", title: "Upload", type: "warning", duration: 0 });
// → un SEUL toast, mis à jour (même contrôleur retourné)
```

Deux fonctions module acceptent un **id string** OU la **référence ctrl** :

```js
HolafToast.update("upload", { message: "100 %", type: "success" }); // par id
HolafToast.update(ctrl, { message: "100 %" });                        // par référence
HolafToast.hide("upload");                                            // ferme par id
HolafToast.hide(ctrl);                                                 // ferme par référence
```

- `update(idOrCtrl, opts)` retourne le contrôleur mis à jour (ou `null` si
  introuvable) ; `hide(idOrCtrl)` retourne `true` si un toast a été fermé.
- L'id est **libéré à la fermeture** : un `show({ id })` ultérieur crée un
  nouveau toast.

### Progression manuelle : `progress: 'manual'` (v0.3.0)

Par défaut, la barre de progression est **temporelle** (animée sur `duration`,
avec timer d'auto-dismiss). En mode **manuel**, la barre est **visible**
(largeur 0) même avec `duration: 0`, et **aucun timer** de fermeture auto
n'est armé — vous pilotez la largeur à la main :

```js
const t = HolafToast.show({ message: "Téléchargement…", progress: "manual", duration: 0 });
HolafToast.update(t, { progress: 30 }); // largeur = 30 %
HolafToast.update(t, { progress: 100 }); // largeur = 100 %
HolafToast.hide(t);
```

- `update({ progress: 0-100 })` règle la largeur de la barre (clampée 0-100).
- Le mode temporel reste le **défaut** : sans `progress`, timer + barre animée
  inchangés.

### `html: true` (v0.3.0)

Par défaut, le message est posé en `textContent` (aucune injection). Avec
`html: true`, il passe par `innerHTML` (contenu de confiance) :

```js
HolafToast.show({ message: "<b>Important</b>", html: true });
```

### `newestFirst` (v0.3.0)

`configure({ newestFirst: true })` fait s'insérer les nouveaux toasts **en
premier** dans le conteneur (`prepend`) au lieu d'ajouter à la fin (`append`,
défaut historique) :

```js
HolafToast.configure({ newestFirst: true });
```

Sans configuration, le comportement historique (append) est strictement
conservé.

### Actions cliquables

```js
HolafToast.show({
    message: "Fichier supprimé.",
    type: "warning",
    duration: 6000,
    actions: [
        { label: "Annuler", onClick: () => restaurer() },        // ferme après clic
        { label: "Détails", onClick: () => ouvrirLog(), close: false }, // ne ferme PAS
    ],
});
```

### Pause au survol

Quand la souris survole un toast, **le timer d'auto-dismiss ET la barre de
progression se mettent en pause** (l'animation CSS est gelée à sa position
courante via `animation-play-state: paused`) ; au départ de la souris, le
compte à rebours (et la barre) reprend là où ils en étaient. Pratique pour
laisser le temps de lire ou de cliquer une action.

La barre de progression est **animée en temps réel** : sa durée est calée sur
le `duration` du toast et elle se vide linéairement de `scaleX(1)` à
`scaleX(0)`. En `prefers-reduced-motion`, la barre reste **visible mais
statique** (pleine, sans animation) ; le timer JS ferme toujours le toast.
Pour un toast persistant (`duration: 0`), aucune barre n'est affichée.

### Comportement de pile

- Chaque **position** a son propre conteneur fixe (créé à la demande,
  supprimé quand vide).
- **Maximum 5 toasts visibles** par position : au-delà, le plus ancien est
  fermé automatiquement (`onClose` reçoit la raison `"replaced"`).
- **Empilement adapté à la position (v0.5.0)** : pour les positions `top-*`,
  la pile descend depuis le haut (défaut : récent en bas ; `newestFirst`
  place le récent en haut) ; pour les positions `bottom-*`, la pile monte
  depuis le bas — le **plus récent reste collé au bord bas**, et ce même
  avec `newestFirst: true` (le prépend au haut irait à l'opposé du bord de
  référence).
- Les toasts entrent avec un slide-in adapté à la position (v0.5.0) et
  sortent en fondu du même côté. Les animations sont désactivées si
  l'utilisateur préfère `prefers-reduced-motion`.
- Sur mobile (< 600 px), les toasts passent en **pleine largeur en bas**
  d'écran, quelle que soit la position demandée.

### Accessibilité

- `aria-live="polite"` + `role="status"` pour info/success/warning ;
- `aria-live="assertive"` + `role="alert"` pour error (annonce immédiate) ;
- bouton ✕ étiqueté `aria-label="Fermer la notification"`.

---

## Positions

Six positions disponibles, chacune avec son propre conteneur fixe (créé à la
demande, empilement propre). Chaque position a son **animation d'entrée/sortie
adaptée** (v0.5.0) :

| Position         | Description            | Animation d'entrée      | Sortie      |
|------------------|------------------------|------------------------|-------------|
| `top-right`      | coin haut droit (**défaut**) | slide depuis la droite | vers la droite |
| `top-left`       | coin haut gauche       | slide depuis la gauche | vers la gauche |
| `bottom-right`   | coin bas droit         | slide depuis la droite | vers la droite |
| `bottom-left`    | coin bas gauche        | slide depuis la gauche | vers la gauche |
| `top-center`     | centré en haut         | slide depuis en haut   | vers le haut  |
| `bottom-center`  | centré en bas          | slide depuis en bas    | vers le bas   |

```js
HolafToast.show({ message: "En haut au centre", position: "top-center" });
HolafToast.show({ message: "En bas au centre", position: "bottom-center" });
```

Sans configuration, la position par défaut reste **`top-right`** (comportement
historique inchangé). Une position inconnue passée à `configure()` retombe
sûrement sur `top-right`.

---

## Thèmes

La brique embarque une **bibliothèque de thèmes** : des palettes prédéfinies
génériques (aucune couleur propre à un projet) et la possibilité de déclarer
vos propres thèmes. Miroir de la philosophie de `HolafModal`.

### Priorité de résolution (à chaque `show()`)

    show({ theme })   >   HolafToast.setTheme()   >   défauts de la brique

- un toast **sans** option `theme` reçoit le thème global s'il existe, sinon
  les défauts sombres historiques ;
- `theme: null` (ou `""`) : **aucun** thème pour ce toast, y compris le thème
  global (opt-out explicite) ;
- l'option `theme` reste acceptée sous sa forme historique (objet de
  variables) — comportement strictement inchangé.

### Catalogue de thèmes : 6 familles × 2 modes (V2 — v0.7.0 ; valeurs v0.8.0 — variante C)

Enregistrés au chargement de la brique : **12 combinaisons `<famille>-<mode>`**
(catalogue aligné sur `HolafTokens` 0.6.0) plus les **4 noms historiques**
remappés en alias. Contraste des textes ≥ 4.5:1, radius 10px partout. ⚠️ **Depuis
la variante C**, les 6 familles **partagent la même surface** (gris neutre,
chroma 0) : c'est **l'accent** qui les distingue.

| Famille    | `<famille>-light`                       | `<famille>-dark`                        |
|------------|-----------------------------------------|-----------------------------------------|
| `corail`   | fond #eeeeee · accent #9c045e           | fond #171717 · accent #fa7fb5           |
| `ambre`    | fond #eeeeee · accent #7a4800           | fond #171717 · accent #f29a2d           |
| `emeraude` | fond #eeeeee · accent #276701           | fond #171717 · accent #7fc765           |
| `turquoise`| fond #eeeeee · accent #07606c           | fond #171717 · accent #0ec7de           |
| `amethyste`| fond #eeeeee · accent #4d41b0           | fond #171717 · accent #a1a3ff           |
| `neutre`   | fond #eeeeee · accent #515457           | fond #171717 · accent #aeb1b5           |

Cohérence **stricte** page ↔ toast sur les surfaces/texte/bordure : les 12
presets sont les miroirs des presets homonymes de `HolafTokens` 0.6.0
(`--ht-bg` ← `surface`, `--ht-fg` ← `text`, `--ht-border` ← `border`). Les
accents de **type** (`--ht-accent-info/success/warning/error`) sont propres au
toast : `--ht-accent-info` reprend l'accent de la famille et `--ht-accent-error`
reprend le `danger` de la famille. Les fonds teintés par type
(`--ht-bg-success/warning/error`, mix sRGB 15 %) sont recalculés sur la nouvelle
surface.

**Noms historiques (remappés V2)** — alias exacts (règles `HolafTokens.MIGRATIONS`) :

| Nom historique | Alias de (V2)     |
|----------------|-------------------|
| `dark`         | `amethyste-dark`  |
| `light`        | `amethyste-light` |
| `midnight`     | `amethyste-dark`  |
| `slate`        | `neutre-dark`     |

> **v0.8.0 — miroir de la VARIANTE C** (`HolafTokens` 0.6.0) : les 12 presets sont
> recopiés à l'identique (surfaces gris neutre chroma 0, rampe unique partagée,
> accent inchangé) ; les fonds teintés par type et le défaut du CSS injecté
> (`amethyste-dark`) suivent. API inchangée — **bump MINOR** (rupture de valeurs).
>
> **v0.7.0 — fin du gel de `dark`.** Historiquement, `dark` était **gelé**
> (fond #2b2b2b / texte #f0f0f0 / bordure #4a4a4a, distinct de l'ancien
> `indigo-dark` #1e1e1e) pour préserver le défaut CSS du toast. La rupture de
> catalogue 0.4.0 a rendu cet ancien gel **orphelin** : `#2b2b2b` ne correspond
> à aucune famille V2. `dark` est donc désormais **aligné** sur `amethyste-dark`,
> et le défaut CSS injecté (sans thème) est aligné à l'identique —
> `theme: "dark"` ≡ aucune option `theme`. Pour un toast neutre sombre, utilisez
> `neutre-dark`.

```js
HolafToast.show({ message: "Réglages", theme: "light" });         // amethyste-light
HolafToast.show({ message: "Analyse",  theme: "emeraude-dark" }); // émeraude sombre
HolafToast.show({ message: "Détail",   theme: "turquoise-dark" }); // turquoise sombre
```

> Les presets ne figent **pas** `--ht-width` : la largeur reste gouvernée par
> la brique (et le responsive mobile), même avec un thème actif.

### Fond teinté par type (v0.4.0)

Quatre variables de thème **optionnelles** colorent le fond du toast selon
son type :

| Variable          | Rôle                       | Définie dans les presets ?  |
|-------------------|----------------------------|-----------------------------|
| `--ht-bg-info`    | fond des toasts `info`     | non — info reste **neutre** |
| `--ht-bg-success` | fond des toasts `success`  | oui (teinte verdâtre)       |
| `--ht-bg-warning` | fond des toasts `warning`  | oui (teinte ambrée)         |
| `--ht-bg-error`   | fond des toasts `error`    | oui (teinte rougeâtre)      |

Le CSS de la brique applique, pour chaque type, une règle avec **fallback** :

```css
.holaf-toast--success { background: var(--ht-bg-success, var(--ht-bg)); }
```

- Si la var du type n'est **pas définie** (thèmes customs anciens, hôtes qui
  n'ont pas migré), le fond global `--ht-bg` s'applique :
  **rétrocompatibilité totale**, aucun changement visuel.
- Un `--ht-bg` posé **en inline** sur le toast (override par toast, ex. via
  `theme: { "--ht-bg": … }`) l'emporte dans la chaîne de fallback.
- Un `--ht-bg-<type>` posé **en inline** (par toast ou via `theme.vars`)
  gagne sur tout le reste.

Teintes embarquées dans les presets (≈ 15 % de l'accent du type mélangé dans
le `--ht-bg` du preset, hex calculés à la main — pas de `color-mix()`, pour
une compatibilité maximale) :

| Preset     | `--ht-bg-success` | `--ht-bg-warning` | `--ht-bg-error` |
|------------|-------------------|-------------------|-----------------|
| `dark` ≡ `amethyste-dark`      | `#213a3e` | `#3f372d` | `#3f2b38` |
| `light` ≡ `amethyste-light`    | `#c1d2de` | `#d9ccd6` | `#dac4d9` |
| `midnight` ≡ `amethyste-dark`  | `#213a3e` | `#3f372d` | `#3f2b38` |
| `slate` ≡ `neutre-dark`        | `#344d46` | `#524a34` | `#513f41` |

Les 12 combinaisons `<famille>-<mode>` suivent la même formule (mix 15 %).

Le type **info** n'a pas de var dans les presets : il garde le fond neutre
`--ht-bg` du preset. Un thème custom qui veut un fond info dédié ajoute
simplement `--ht-bg-info` à ses variables.

```js
// Override par toast : fond success verdâtre spécifique
HolafToast.success("OK", {
    theme: { preset: "midnight", vars: { "--ht-bg-success": "#123528" } },
});
```

### Thème global par défaut : `setTheme` / `clearTheme`

Pour harmoniser TOUS les toasts d'un outil, réglez le thème une fois à
l'init du projet :

```js
HolafToast.setTheme("light");                                  // nom de thème enregistré
HolafToast.setTheme({ preset: "midnight", vars: { "--ht-radius": "16px" } }); // preset + surcharges
HolafToast.setTheme({ "--ht-accent-info": "#0ea5e9" });        // objet brut (comme show)
HolafToast.clearTheme();                                       // retour aux défauts sombres
```

- **Volatil, en mémoire uniquement** : rien n'est écrit en localStorage. La
  persistance du choix de l'utilisateur (s'il y en a une) est l'affaire du
  projet hôte, qui rejouera `setTheme` à l'init.
- La résolution se fait à chaque `show()` : re-enregistrer un thème prend
  effet sur les toasts affichés ensuite (les toasts déjà affichés ne sont pas
  retouchés).

### Thèmes customs : `register` / `get` / `list` / `update`

```js
// Un thème = un objet de variables --ht-* (les mêmes clés que l'option theme).
HolafToast.themes.register("foret", {
    "--ht-bg": "#12211a",
    "--ht-fg": "#e6f0ea",
    "--ht-border": "#2c4a3a",
    "--ht-accent-info": "#38bdf8",
    "--ht-accent-success": "#34d399",
    "--ht-accent-warning": "#fbbf24",
    "--ht-accent-error": "#f87171",
});

HolafToast.show({ message: "Atelier", theme: "foret" }); // utilisable comme un preset

HolafToast.themes.list();        // → ["corail-light", …, "neutre-dark", "dark", "light", "midnight", "slate", "foret"]
HolafToast.themes.get("foret");  // → copie des variables (le registre est protégé)
HolafToast.themes.get("nul");    // → null
```

- `register(name, vars)` : enregistre ou **remplace** un thème. Seules les
  clés commençant par `--` sont conservées (valeurs stringifiées) — même
  règle que l'option `theme` de `show()`. Le retour est une **copie
  protégée** : muter ce que renvoie `register` ne corrompt pas le registre.
- `get(name)` retourne une **copie** : muter le résultat ne touche pas le
  registre.
- `update(name, vars)` (v0.3.0) : **fusionne** les variables d'un thème
  enregistré (les clés fournies écrasent, les autres restent) — utile pour un
  hôte qui recalcule ses vars. Si le thème n'existe pas, il est enregistré à
  la place (avec un avertissement). Retourne une copie protégée du thème
  résultant :

```js
HolafToast.themes.update("foret", { "--ht-accent-info": "#0ea5e9" });
```

### Preset + surcharge (override)

```js
HolafToast.show({
    message: "Suppression",
    theme: {
        preset: "midnight",                 // base = thème enregistré
        vars: {                             // surcharges : priorité maximale
            "--ht-accent-error": "#f43f5e",
        },
    },
});
```

Ordre de priorité des variables : surcharges `vars` > preset > défauts de la
brique. Si le `preset` cité n'existe pas, un avertissement est émis et les
surcharges seules s'appliquent (repli gracieux sur les défauts pour le reste).

Les clés `--ht-*` posées **à la racine** du spec, à côté de `preset`, sont
aussi acceptées : elles sont fusionnées dans les surcharges, après le preset.
L'écriture courte `theme: { preset: "dark", "--ht-accent-info": "#123" }` est
donc équivalente à `theme: { preset: "dark", vars: { "--ht-accent-info": "#123" } }`.
En cas de doublon entre une clé racine et `vars`, c'est `vars` (champ
officiel) qui garde la priorité.

> Note : un nom de thème inconnu ne déclenche l'avertissement qu'**une seule
> fois par nom** (au `show()` ou au `setTheme` selon le cas) — pas de spam
> console à chaque affichage. Le compteur est remis à zéro si le thème est
> enregistré ensuite ou après `clearTheme()`.

---

## Défauts globaux : `configure()`

Pour changer les **défauts** de la brique (position, durée, thème) pour tous
les toasts qui ne passent pas d'option explicite :

```js
HolafToast.configure({
    position: "bottom-center",   // position par défaut (top-right) ; 6 presets
    duration: 3000,              // durée par défaut en ms (4000 ; 0 = persistant)
    theme: "light",              // thème global par défaut (aucun) — équivaut à setTheme
    newestFirst: true,           // v0.3.0 : nouveaux toasts en premier (top-* uniquement)
    injectStyles: false,         // v0.5.2 : désactive l'injection du <style> (mode CSS externe)
});
```

- **Volatil, en mémoire uniquement** : rien n'est écrit en localStorage.
- Une option explicite dans `show()` (ou un helper) **prime toujours** sur le
  défaut configuré.
- `position` (v0.5.0) accepte les 6 presets ci-dessus. Une valeur inconnue
  retombe **sûrement sur `top-right`** — sans appel à `configure()`,
  top-right reste le défaut. Pour les positions `bottom-*`, le plus récent
  reste collé au bord bas (l'empilement monte vers le haut), même avec
  `newestFirst`.
- `injectStyles` (v0.5.2) : `false` désactive l'injection du `<style>`
  (mode CSS externe, voir § Mode CSS Externe) ; l'option par appel prime.
- Sans appel à `configure()`, les défauts historiques sont strictement
  conservés : position `top-right`, durée `4000 ms`, aucun thème, `newestFirst`
  désactivé.

---

## Procédure de sync (copie pinnée)

HolafToast suit le même workflow que les autres briques via le script
`scripts/holaf` du dépôt holaf-lib :

```bash
# Installer / réinstaller la brique dans un projet
./scripts/holaf install toast /projects/mon-site
# (avec une version précise : --version 0.2.1)

# Vérifier si la copie d'un projet est à jour
./scripts/holaf check /projects/mon-site

# Mettre à jour la copie d'un projet vers la version courante de la lib
./scripts/holaf upgrade toast /projects/mon-site

# Remonter une amélioration faite dans un projet vers la lib
./scripts/holaf adopt toast /projects/mon-site
```

Le fichier copié atterrit dans `DEST/vendor/holaf/holaf-toast.js` et sa
version est notée dans `DEST/vendor/holaf/holaf-manifest.json`. La version
vit en 3 endroits synchronisés : le **manifest central** (`manifest.json`),
l'**en-tête** du fichier et la constante `HolafToast.version`.
Mettre à jour les 3 ensemble (le script `adopt` le fait automatiquement).

## Version

- **0.8.1** — **CORRECTIF (bug secondaire 7)** : la règle `@media (max-width:
  600px)` de `--ht-width: 100%` porte désormais `!important` — une surcharge
  INLINE de `--ht-width` par l'hôte ne l'écrase plus.
- **0.8.0** — variante C « Neutres purs + accent » (miroirs de HolafTokens).
