# HolafChatScroll — doc d'usage (brique holaf-lib v0.1.0)

**Suivi du bas d'un fil de chat + bouton « aller en bas »**, instanciable : un
seul fichier (`js/chat/holaf-chat-scroll.js`), zéro dépendance, aucune icône
externe (tracé SVG en ligne).

La brique ne connaît ni messages, ni protocole, ni transport : elle observe un
conteneur défilant qui grandit.

---

## 1. Le problème qu'elle résout

Un fil qui grandit (streaming, blocs d'outils, images) doit rester collé en bas,
**sauf** si l'utilisateur a délibérément remonté pour lire. Le piège est de
confondre un déplacement de `scrollTop` venu du navigateur (ancrage de scroll,
écriture programmatique) avec un geste **utilisateur** : on décroche alors pour
rien, et le fil « remonte » sous les yeux de quelqu'un qui lisait.

Règle de la brique : **on ne décroche que sur un geste explicite vers le haut ;
une croissance de contenu ne décroche jamais.**

---

## 2. Inclure la brique

```html
<script type="module" src="vendor/holaf/chat/holaf-chat-scroll.js"></script>
<script>
    const ctrl = HolafChatScroll.createScrollController({ container: el });
</script>
```

```js
import { createScrollController } from "./vendor/holaf/chat/holaf-chat-scroll.js";
```

---

## 3. Utilisation typique

```js
import { createScrollController } from "./vendor/holaf/chat/holaf-chat-scroll.js";

const scroll = createScrollController({
    container: document.getElementById("chat-msgs"), // overflow-y: auto
    mount: document.getElementById("chat-body"),     // position: relative
    labels: { scrollToBottom: "Revenir en bas" },    // anglais par défaut
    onVisibilityChange: (visible) => { /* aria-live, analytics… */ },
});

// Après CHAQUE croissance du contenu (flux, nouveau message, image chargée) :
// ne JAMAIS écrire `container.scrollTop = container.scrollHeight` soi-même.
scroll.update();

// Programmatique (ex. ouverture du fil, envoi d'un message) :
scroll.scrollToBottom();

// Démontage :
scroll.destroy();
```

`mount` doit être **positionné** (`position: relative`). La classe utilitaire
`.holaf-chat-scroll-anchor` fait exactement ça si l'hôte préfère ne pas toucher
ses styles en ligne.

---

## 4. Décision pure (testable sans DOM)

| Fonction | Rôle |
| --- | --- |
| `distanceFromMetrics({scrollHeight, scrollTop, clientHeight})` | distance au bas, bornée à ≥ 0 |
| `isNearBottom(distance, proximityPx = 48)` | « collé en bas » |
| `shouldShowScrollButton(visible, distance, pinned, threshold = 80)` | visibilité du bouton, **hystérésis** anti-clignotement |
| `rectsIntersect(a, b)` | chevauchement de deux rectangles viewport |
| `resolveScrollAction(state, kind, opts)` | décision `{pinned, follow, showButton, clearUnread}` |
| `measure(container)` | mesures + `usable` (clientHeight/clientWidth > 0) |

`resolveScrollAction(state, kind)` — `state = {distanceFromBottom, scrollDelta,
wasPinned}`, `scrollDelta > 0` = vers le **haut** :

| `kind` | Décroche quand |
| --- | --- |
| `"growth"` | **jamais** (le contenu a grandi ; on suit seulement si on était collé) |
| `"scroll"` | geste franc : delta vers le haut **supérieur** à `userScrollUpPx` (12 px) |
| `"intent"` | geste **explicite** prouvé (molette, toucher, clavier) : tout delta vers le haut suffit |

Sous `proximityPx` (48 px) du bas, le fil est **toujours** ré-épinglé, quel que
soit le signal.

Constantes exportées : `SCROLL_BUTTON_SHOW_PX` (80), `BOTTOM_PROXIMITY_PX` (48),
`USER_SCROLL_UP_PX` (12), `SCROLL_EVENT_KINDS`, `DEFAULT_LABELS`.

---

## 5. API du contrôleur

| Membre | Rôle |
| --- | --- |
| `update()` | signal **croissance** : suit le bas si épinglé (retourne `follow`), sinon laisse l'utilisateur où il est et affiche le bouton |
| `scrollToBottom({smooth}?)` | colle en bas **et ré-épingle** immédiatement |
| `refresh()` | recalcule la visibilité du bouton sans toucher au scroll |
| `isPinned()` | état d'épinglage courant (source de vérité) |
| `isVisible()` | le bouton est-il affiché ? |
| `getButton()` | élément bouton (créé ou fourni), `null` après `destroy()` |
| `destroy()` | retire les écouteurs et le bouton **créé** ; le contrôleur devient inerte |

Options : `container` (requis), `button` (bouton fourni par l'hôte, jamais
retiré), `mount`, `threshold`, `proximityPx`, `userScrollUpPx`, `labels`,
`onVisibilityChange`, `smooth` (défaut `true`), `injectStyles`, `nonce`,
`document`, `window`.

Signaux écoutés sur le conteneur : `scroll` (décision), et
`wheel` / `touchstart` / `keydown` / `pointerdown` (preuve d'un geste explicite,
consommée par le `scroll` suivant).

---

## 6. CSS et CSP

- classes scopées `.holaf-chat-scroll-*`, variables
  `--holaf-chat-scroll-*` posées sur le **bouton** (jamais sur `:root`) :
  `edge`, `size`, `z`, `bg`, `bg-hover`, `border`, `border-hover`, `color`,
  `shadow`, `focus` ;
- `HolafChatScroll.getCss()` renvoie la feuille complète : l'hôte peut la servir
  comme fichier `.css` et couper l'injection (`{ injectStyles: false }` ou
  `configure({ injectStyles: false })`) ;
- `setStyleNonce(nonce)` (global) ou `{ nonce }` par instance : le nonce est posé
  sur la balise `<style>` **avant** insertion (CSP `style-src` avec nonce) ;
- une seule balise `#holaf-chat-scroll-style` par document, partagée par toutes
  les instances.

---

## 7. Choix explicites

- **`update()` ne déplace jamais un fil décroché** : c'est la garantie que lire
  en remontant ne se fait pas « télescoper » par le flux.
- **`follow` est faux quand on est déjà exactement au fond** : sans ça, une
  croissance provoquerait un `scrollTop` inutile à chaque jeton (boucle
  croissance → pin → croissance).
- **Le bouton est masqué dès le clic**, avant même que le défilement fluide
  n'arrive au fond : l'épinglage est immédiat, l'animation est cosmétique.
- **Un conteneur non mesuré** (`clientHeight`/`clientWidth` nuls : panneau
  masqué, onglet inactif, DOM de test) n'affiche jamais le bouton et ne décide
  rien.
- **Aucune clé i18n** : `labels.scrollToBottom` a un défaut anglais, l'hôte
  traduit.
