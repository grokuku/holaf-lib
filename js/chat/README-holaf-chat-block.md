# HolafChatBlock — doc d'usage (brique holaf-lib v0.1.0)

**Blocs non textuels d'un fil de chat** — image, fichier, capture d'écran,
accusé de réception. Un seul fichier (`js/chat/holaf-chat-block.js`), zéro
dépendance, **aucun réseau, aucun innerHTML**.

---

## 1. Cœur pur

| Fonction | Résultat |
| --- | --- |
| `categorizeAttachment(file\|meta)` | `image` \| `pdf` \| `audio` \| `video` \| `text` \| `other` |
| `formatBytes(bytes, locale?)` | `1.2 MB` (en) / `1,2 Mo` (fr) |
| `attachmentMeta(attachment)` | `{mime, name, size}` normalisés |

`categorizeAttachment` accepte un `File`/`Blob` (`{type, name}`) ou un objet nu
(`{mime|type, name|filename, size}`). Le **MIME prime**, l'**extension**
dépannage (fichier sans type), tout le reste tombe en `other`. La table
MIME/extensions est **recopiée** de `HolafChatComposer` (mêmes règles, `other`
au lieu de `file`) : aucune brique n'en importe une autre.

`formatBytes` : 1 Ko = 1024 o, unité la plus haute tenable, **une** décimale
(`1.5 KB`), décimale nulle supprimée (`2 MB`), valeur absente/non numérique/
négative = `0 B`. Les unités suivent la locale (`fr*` → o/Ko/Mo/Go, sinon
B/KB/MB/GB).

## 2. Blocs

```js
import { createImageBlock, createFileBlock, createAckBlock, createScreenshotBlock } from "./holaf-chat-block.js";

createImageBlock({ src, alt, name, href?, labels?, classNames?, onOpen? });
createFileBlock({ name, size, mime, href?, labels?, locale?, onOpen? });
createAckBlock({ text?, labels? });
createScreenshotBlock({ src, url?, name?, onOpen? });
```

* **image** — `<figure>` : bouton d'ouverture (nom accessible
  `labels.open + nom`), `<img loading="lazy" decoding="async">`, lien
  `download`. En cas d'**erreur de chargement**, l'image est remplacée par un
  placeholder (`…__placeholder`, `labels.imageFailed`, `data-failed="1"`,
  classe `…--failed`) : jamais de vignette cassée ni de bloc vide trompeur.
* **fichier** — carte `data-category="…"` : glyphe de catégorie (IMG/PDF/…,
  `aria-hidden`), nom, taille (`labels.sizeUnknown` si absente — jamais `0 o`),
  lien de téléchargement. Un clic sur la carte (hors lien) appelle `onOpen`.
* **accusé** — bulle discrète `role="note"` (classe `…--ack`).
* **capture** — une image + l'URL de la page d'origine
  (`.…__url`, `data-url`).

## 3. Ce que la brique ne fait pas

Aucune **visionneuse** (branchez `onOpen` sur `HolafLightbox` ou autre), aucun
**téléchargement** (le lien `<a download>` est tout), aucun **upload**, aucune
persistance, aucune clé i18n (libellés anglais injectables). Tout texte est posé
en `textContent` : un nom de fichier hostile reste du texte.

## 4. Styles

`getCss()` renvoie la feuille (scopée `.holaf-chat-block*`, variables
`--holaf-chat-block-*`, jamais `:root`), `ensureCss(doc, nonce)` l'injecte une
seule fois, `configure({injectStyles: false, nonce})` (ou `injectStyles: false`
par bloc) la désactive pour un hôte qui a déjà son style. Les blocs restent
lisibles **sans** la feuille.

```js
HolafChatBlock.configure({ nonce: window.__CSP_NONCE });
```

## 5. Classes injectées

`classNames` accepte une entrée par rôle : `root`, `image`, `file`, `ack`,
`screenshot`, `failed`, `open`, `thumb`, `placeholder`, `caption`, `name`,
`size`, `url`, `download`, `icon`, `body`, `ackText`. Défauts neutres
`holaf-chat-block*` — aucune classe d'hôte n'est imposée.
