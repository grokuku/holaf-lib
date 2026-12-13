# HolafDiscussions 0.1.0 — Discussions (plusieurs conversations)

Brique de chat qui gère un INDEX de conversations en LOCAL : création,
bascule, renommage (doublons refusés), épinglage, suppression, rétention bornée
et liste DOM instanciable. Modèle « sessions » de Yuki, transposé en store
sérialisable sans serveur.

## Contenu

- **Cœur pur** (aucun DOM) : `createIndex`, `makeId`, `deriveTitle`
  (titre = texte du 1er message utilisateur tronqué, JAMAIS génératif),
  `addDiscussion`, `removeDiscussion`, `renameDiscussion`, `touchDiscussion`,
  `setActive`, `getActive`, `sortIndex` (épinglées d'abord puis `updatedAt`
  DESC), `enforceLimits`, `serialize`/`deserialize`, `migrateLegacy` (le format
  legacy est fourni par l'HÔTE via `readMessages()`/`title`).
- **Couche DOM** : `createDiscussionList({container, labels?, onSelect, onNew,
  onRename, onPin, onDelete, onDeleteAll})` → `{render(index), getEl(),
  destroy()}`. État vide rendu, menu contextuel ⋮ par ligne, « Nouvelle
  discussion » et « Tout effacer » en pied de panneau, navigation clavier
  (↑/↓/Entrée/Échap). CSS scopé `.holaf-discussions-*`, `getCss()` pour CSP
  stricte, nonce supporté.

## Rétention (politique figée)

- `maxMessages` (défaut 50) par discussion : les N **derniers** messages sont
  gardés (`slice(-N)`).
- `maxDiscussions` (défaut 20) : à saturation, l'éviction protège d'abord la
  discussion active, puis évince les non-épinglées les plus anciennes
  (`updatedAt`), puis les épinglées. Le cap ne descend jamais sous 1.

## Intégration

Un fichier dual : `import { HolafDiscussions } from "./holaf-discussions.js"`
ou script classique (`window.HolafDiscussions`).

**Règle d'hébergement** : le conteneur de la liste doit vivre EN FRÈRE du fil
d'un chat qui publie chacun de ses enfants (fenêtre miroir…) — jamais enfant
direct de la zone de messages — sinon la liste y est publiée sans sa feuille de
style.

Les libellés sont INJECTÉS (défauts anglais, aucune clé i18n dans la brique) :
`labels = {panelTitle, new, empty, rename, pin, unpin, remove, removeAll,
messageCount({count}), formatAge({ts}), activeTitle, pinnedTitle,
removeAllTitle}`.

Consommateur known : ComfyUI-AI-Helper (Blobby), vendé dans `js/vendor/holaf/`.