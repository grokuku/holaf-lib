# 03 — HolafChatMarkdown (spécification normative)

Fichier : `js/chat/holaf-chat-markdown.js` · version **0.1.0** · catégorie `logic`.
Tests : `tests/holaf-chat-markdown.test.js`. Doc d'usage : `js/chat/README-holaf-chat-markdown.md`.

**Objectif** : parseur **incrémental** + rendu HTML **STRING** sûr. Aucun
`createElement`, aucun CSS injecté, aucune dépendance.

---

## 1. Surface publique

```js
export const VERSION = "0.1.0";

export const HolafChatMarkdown = {
    createBlockParser, toBlocks, tokenizeInline, renderBlocks, renderTail, toHtml,
    escapeHtml, normalizeUrlInput, safeUrl, isSafeLink, isSafeImageSrc,
    COPY_LABEL, COPIED_LABEL, COPY_FAILED_LABEL, DEFAULT_STYLES,
};
// + window.HolafChatMarkdown (typeof window !== "undefined")
```

Libellés par défaut (**ANGLAIS**, injectables par option) :
`COPY_LABEL = "Copy code"`, `COPIED_LABEL = "Copied!"`,
`COPY_FAILED_LABEL = "Copy failed: select the text manually"`.

---

## 2. Blocs (discriminés)

```js
{ type: "heading", level, text }
{ type: "paragraph", text }
{ type: "list", ordered, items: [] }
{ type: "quote", text }
{ type: "code", info, text }
{ type: "table", header: [], rows: [[]], aligns: [] }
{ type: "hr" }
```

---

## 3. Parseur incrémental

```js
createBlockParser() → { push(delta) → {blocks, tail}, flush() → {blocks, tail:""}, text(), reset() }
toBlocks(text, final = false) → { blocks, tail }
```

**Règle centrale** : `push` n'émet **que** les blocs **nouveaux et COMPLETS**
depuis l'offset courant — jamais de re-parse d'un bloc déjà émis (coût borné).
Le parseur conserve la source reçue et un offset de reprise ; chaque `push`
n'analyse que la région non résolue.

Reste dans `tail` (résidu, **jamais** rendu comme définitif) :

- fence ```/~~~ non fermée (ou ligne de fermeture encore incomplète) ;
- tableau qui touche la fin du flux (une ligne peut encore arriver) ;
- titre / paragraphe / liste / citation non terminés par un saut de ligne ;
- **tout bloc dont la lecture s'arrête sur une ligne PARTIELLE**
  (`terminated === false`) : cette ligne peut encore grandir, donc changer de
  nature (« - » → « - b », « 3 » → « 3 | 4 | »). Règle appliquée à TOUTES les
  boucles de continuation (citation, tableau, liste, paragraphe) ; sans elle une
  liste streamée se fragmente en un `<ul>` par item. Désactivée en
  `final === true`.

`flush()` analyse le résidu en mode `final` : `tail` vaut alors `""`.
`reset()` vide la source et l'offset. Les fins de ligne sont normalisées comme
`normalizeSource` (`\r\n` et `\r` seul → `\n`) ; un `\r` final de delta est
retenu jusqu'au delta suivant (il peut être le début d'un `\r\n` coupé).

---

## 4. `tokenizeInline(text, opts = {autolink:false})`

Portage de `Yuki/public/ui/markdown.js` (jetons typés) :

`{type:"text", value}` · `{type:"code", value}` ·
`{type:"strong"|"em"|"del", children}` ·
`{type:"link", children, href, title}` (URL nue → même jeton + `autolink:true`
quand `opts.autolink`) · `{type:"image", alt, src}`.

Règles : code inline protégé (`[^`\n]+`), lien `[l](url "titre")` avec **un
niveau** de parenthèses imbriquées, **frontière de mot** pour `_`
(`snake_case` / `a_b_c` jamais mis en italique), **repli texte** si un marqueur
n'est pas fermé, borne de récursion (`MAX_INLINE_DEPTH = 8`).

---

## 5. Rendu

```js
renderBlocks(blocks, opts) → HTML string
renderTail(text)           → texte échappé dans un conteneur (.holaf-md-tail)
toHtml(text, opts)         → toBlocks(text, true) + renderBlocks
```

Options : `styles` (écrase `DEFAULT_STYLES` clé par clé), `images` (défaut
`false`), `autolink` (défaut `false`), `copyLabel` / `copiedLabel` /
`copyFailedLabel`.

**Parité de rendu avec `_blobbyMarkdownToHtml`** (cas par cas) : titres
`#`→`h1`..`######`→`h6` avec les tailles 15/14/13/12/12/12 ; tableaux `thead`/
`tbody` avec `text-align` déduit de la ligne séparatrice ; listes `ul`/`ol` ;
code inline protégé ; fences ```/~~~ avec info-string assainie
(`[A-Za-z0-9_+#.-]`, classe `language-X`) ; blockquote avec `<br>` ; `hr` ;
paragraphes avec `<br>` ; emphases appliquées **après** échappement ; liens
`[l](url "titre")` avec `title`, URL refusée → **libellé en texte**.

**Divergences assumées** : `autolink=false` et `images=false` par défaut (Blobby
ne les rendait pas) ; marqueurs `data-copy*` sur les blocs de code ; couleurs en
cascade `var(--holaf-accent, var(--aih-accent, <valeur Blobby>))` (holaf d'abord,
puis le thème de Blobby, puis la valeur d'origine — rendu inchangé dans les trois
cas) ; frontière de mot `_` plus stricte
(`_a_b_` reste littéral) ; un tableau collé à un paragraphe sans ligne vide est
reconnu comme tableau (règle de Yuki, Blobby l'avalait dans le paragraphe).
L'ordre de classification des blocs reste celui de Blobby (citation testée
avant tableau).

---

## 6. Sûreté (normative)

1. Tout texte passe par `escapeHtml` (`& < > " '`) — aucune balise fournie par
   le texte ne survit ;
2. `normalizeUrlInput` retire `\t\n\r` **partout** puis les espaces/contrôles de
   **bord** ;
3. `safeUrl` refuse toute URL où **subsiste** un caractère de contrôle C0/DEL
   (`java\tscript:` tué), autorise `http`, `https`, `mailto:`, `tel:`, `#ancre`,
   refuse `javascript:`, `data:`, `vbscript:`, `file:`, `//hôte`, URL relative ;
4. `isSafeLink(href)` = `safeUrl(href) !== ""` ;
5. `isSafeImageSrc` : `data:image/*` (MIME image) ou **même origine** seulement ;
6. liens externes rendus avec `target="_blank" rel="noopener noreferrer"`
   (parité Blobby : tout lien est sortant) ;
7. **aucun attribut fourni par le texte** : pas de handler inline possible ;
   `href`, `title`, `alt`, `class` sont échappés ou assainis ;
8. l'échec de copie est signalable via `COPY_FAILED_LABEL` (marqueur
   `data-copy-failed` sur les blocs de code ; l'hôte branche le bouton).

---

## 7. Tests exigés (couverts)

- blocs incomplets en streaming : fence ouverte → `tail`, fermeture → **un seul**
  bloc, tableau en cours → `tail`, titre partiel → `tail`, paragraphe non
  terminé → `tail`, ligne partielle → `tail` (liste et corps de tableau
  compris) ;
- **parité incrémentale** : pour chaque fixture (liste à puces 3 items, liste
  ordonnée 3 items, tableau 3x3 avec alignements, paragraphe → liste → tableau,
  tableau collé à un paragraphe, CR isolé), pousser le texte par tranches de 1,
  2, 3, 4, 5 et 7 caractères doit produire **exactement** la séquence de blocs
  de `toBlocks(text, true)` (mêmes types, mêmes champs, même ordre) — c'est ce
  test qui interdit la fragmentation d'une liste en plusieurs `<ul>`. Une tranche
  qui se termine pile après « - » (puce incomplète) est testée explicitement ;
- **fuzz déterministe** : un corpus seedé (mulberry32, graine fixe — aucun
  `Math.random`, donc reproductible) d'une centaine de textes assemblés à partir
  de fragments (paragraphes, listes, tableaux, fences, citations, lignes blanches
  vides / en espaces / en tabulations, fins sans saut de ligne, CRLF) est poussé
  par tranches de 1 à 5 caractères ; il doit redonner `toBlocks(text, true)` à
  l'identique, `tail === ""` après `flush()`, `text()` égal à la source
  normalisée et un HTML identique à `toHtml(text)` ;
- **indentation d'une ligne blanche partielle** (régression) : `push(" ")` puis
  `push("b")` conserve l'espace de tête du paragraphe (parité `toBlocks`), de
  même pour une tabulation et pour `"a\n\n  b\n\n"` streamé en chunks de 1 ;
- **jamais de re-parse** : aucun doublon après N `push`, résultat identique à
  `toBlocks(full, true)` ;
- `flush` / `reset` / `text` / deltas nuls / normalisation CR ;
- **parité Blobby sur 20 fixtures** (titres, tableaux, listes, code inline,
  fences, citation, hr, paragraphes, emphases, liens avec titre, URL refusée) ;
- XSS : `javascript:`, `java\tscript:`, `JaVaScRiPt:`, contrôle interne,
  `![a](data:text/html,<script>…)`, `<script>` brut, titre de lien piégé ;
- `safeUrl` : `mailto`/`tel`/`#` acceptés, `//hôte` refusé, vide refusé,
  `data:` refusé, contrôle résiduel refusé ;
- `toHtml(null | "" | undefined) === ""` ;
- `tokenizeInline` : `snake_case` littéral, marqueur non fermé = texte,
  autolink off/on, ponctuation de fin d'URL retirée ;
- rejouer les mêmes deltas = même sortie HTML ;
- options : styles et libellés de copie injectables, entrées non-blocs ignorées.
