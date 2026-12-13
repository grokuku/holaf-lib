# HolafChatComposer — doc d'usage (brique holaf-lib v0.1.0)

**Zone de saisie d'un chat** : textarea auto-redimensionnée (1…N lignes) +
**bouton unique ➤/⏹** + **tray de pièces jointes**. Un fichier
(`js/chat/holaf-chat-composer.js`), zéro dépendance, aucun réseau.

Elle porte aussi le **contrat clavier commun aux chats** :
`Entrée` envoie, `Maj+Entrée` fait un retour à la ligne, une **composition IME
n'est jamais envoyée**.

---

## 1. Deux contrats portés par la brique

1. **Décision clavier PURE** — `resolveSubmitKey(ev, opts)` rend
   `'submit' | 'newline' | 'ignore'` et rien d'autre. Aucun DOM requis : la
   règle est testable seule et peut être appliquée à n'importe quel champ d'un
   hôte qui n'utilise pas le composer (React, vanilla…).
   - `Entrée` → `submit`
   - `Maj+Entrée` → `newline`
   - `Ctrl`/`Méta+Entrée` → `submit` (commodité)
   - `Échap` → `ignore` (la décision appartient à l'hôte)
   - composition IME (`isComposing`, `keyCode === 229`, fin de composition)
     → `ignore` **toujours**
   - `Ctrl+Alt+Entrée` (AltGr) → `ignore`
2. **Un seul chemin d'envoi** — aucun `<form>` : le clavier et le clic passent
   par la même fonction `submit()`. Impossible de partir deux fois
   (`keydown` + soumission de formulaire).

## 2. Cœur pur

```js
import { resolveSubmitKey, sendButtonState, categorizeFile } from "./vendor/holaf/holaf-chat-composer.js";

// Dans un hôte React/vanilla qui garde son propre champ :
function onKeyDown(e) {
    const action = resolveSubmitKey(e);
    if (action === "submit") { e.preventDefault(); send(); }
    else if (action === "newline") { e.preventDefault(); insertNewline(); }
}
```

`sendButtonState(active, labels)` rend
`{active, glyph, title, danger}` — **mêmes défauts** que `sendButtonState` de
`HolafChatStatusLine` (➤ au repos, `⏹ Stop` pendant un tour, gravité danger).
La logique est **dupliquée volontairement** : aucune brique n'en importe une
autre.

## 3. Usage (zone de saisie créée par la brique)

```js
import HolafChatComposer from "./vendor/holaf/holaf-chat-composer.js";

const composer = HolafChatComposer.createComposer({
    mount: inputArea,                       // hôte (appendChild)
    placeholder: "Écrivez un message…",
    maxRows: 6,
    onSubmit: (text, attachments) => {
        if (!text) return false;            // false ⇒ la saisie est CONSERVÉE
        send(text);                         // l'hôte ajoute la bulle, pas la brique
        return true;                        // true ⇒ texte + tray remis à zéro
    },
    onStop: () => abortTurn(),              // clic quand setBusy(true)
    uploadFile: (file) => api.upload(file), // absent ⇒ sélection LOCALE seule
    labels: { sendTitle: "Envoyer", stopTitle: "Arrêter" },
});
composer.setBusy(true);                     // ➤ devient ⏹ Stop
```

Handle : `{element, input, button, tray, getText, setText, clear, focus,
setBusy, setPlaceholder, setLabels, addFiles, removeAttachment,
getAttachments, submit, isBusy, destroy}`.

`element` est un `<div>` : `tray` (masqué quand vide) + `row`
(`attach`, `textarea`, `send`) + `input[type=file]` caché + `notice`
(`role="status"`, messages « Too many files » / « File too large »).

> `sendBtn.onclick` est une **propriété** (pas `addEventListener`) : un hôte ou
> un banc peut invoquer le geste sans passer par le DOM. Ne pas l'écraser —
> utiliser `onSubmit` / `onStop`.

## 4. Pièces jointes

La brique ne transporte **rien**. Elle tient un modèle
`{id, name, size, type, category, status, remoteId, error}`,
`category ∈ image|pdf|audio|video|text|file`.

- `uploadFile(file) => Promise` fourni : `status` passe
  `uploading` → `done` (valeur `{id}` ou scalaire) | `error` (message).
- `uploadFile` **absent** : `status: 'done'` immédiat, **aucun octet envoyé** —
  la sélection reste locale et c'est `getAttachments()` que l'hôte interroge.
- `attachments: false` : aucun tray, aucun bouton d'attachement. **C'est ce que
  fait un hôte sans endpoint d'upload** — mieux vaut pas de bouton qu'une fausse
  promesse.
- Plafonds : `maxFiles` (10) et `maxFileSize` (25 Mio ; `false` = aucun).
  Dépassement ⇒ message dans `notice`, fichier refusé (un seul fichier refusé,
  le lot continue).
- Glisser-déposer, collage (items `kind === 'file'`) et sélection multiple
  passent tous par `addFiles()`.

## 5. Apparence

CSS **scopé** `.holaf-chat-composer*`, exposé par `getCss()` ; injection unique
via `ensureCss(doc, nonce)` (`injectStyles: false` par appel quand l'hôte
possède déjà une feuille — cas de Blobby, dont la feuille du chat est partagée
avec la fenêtre déportée). Variables
`--holaf-chat-composer-accent|border|field-bg|text|muted|error|stop-bg|chip-*`
posées sur la racine, jamais sur `:root` ; l'accent retombe sur
`--aih-accent` puis sur l'orange historique `#D8700D`, l'arrêt sur `#b91c1c`.

## 6. Contraintes connues

- `Maj+Entrée` insère le saut de ligne **par la brique** (et non par le
  défaut du navigateur) : le résultat est identique dans tous les moteurs,
  y compris sans layout, mais ce saut n'entre pas dans la pile d'annulation
  native du champ.
- Une exception levée par `onSubmit` est traitée comme un refus (`false`) :
  la saisie n'est **jamais** perdue par une erreur d'hôte.
- Aucune clé i18n : libellés anglais par défaut, injectables (`labels`), un
  libellé qui lève retombe sur l'anglais.
