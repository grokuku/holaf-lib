# HolafChatMarkdown — doc d'usage (brique holaf-lib v0.1.0)

**Parseur markdown incrémental + rendu HTML STRING sûr** : un seul fichier
(`js/chat/holaf-chat-markdown.js`), zéro dépendance, **aucun DOM**, aucun CSS
injecté.

Tout sort sous forme de **chaîne HTML** que l'hôte pose où il veut : `innerHTML`,
rendu serveur, Worker, test. La brique n'appelle jamais `document`.

---

## 1. Inclure la brique

```html
<script type="module" src="vendor/holaf/chat/holaf-chat-markdown.js"></script>
<script>
    document.querySelector("#bulle").innerHTML = HolafChatMarkdown.toHtml(md);
</script>
```

```js
import { HolafChatMarkdown } from "./vendor/holaf/chat/holaf-chat-markdown.js";
```

---

## 2. Rendu complet (message fini)

```js
HolafChatMarkdown.toHtml("## Titre\n\nBonjour **toi**");
// → "<h2 …>Titre</h2><p …>Bonjour <strong>toi</strong></p>"
```

`toHtml(null | undefined | "" | blancs)` renvoie `""`.

---

## 3. Rendu INCRÉMENTAL (streaming)

```js
const parser = HolafChatMarkdown.createBlockParser();

function onDelta(piece) {
    const { blocks, tail } = parser.push(piece);
    // blocks : NOUVEAUX blocs COMPLETS → à ajouter définitivement au DOM
    container.insertAdjacentHTML("beforeend", HolafChatMarkdown.renderBlocks(blocks));
    // tail : le résidu (bloc encore incomplet) → affiché en TEXTE brut
    tailEl.innerHTML = HolafChatMarkdown.renderTail(tail);
}

function onEnd() {
    const { blocks } = parser.flush();     // résout le résidu
    container.insertAdjacentHTML("beforeend", HolafChatMarkdown.renderBlocks(blocks));
    tailEl.innerHTML = "";
}
```

**Règle centrale** : `push()` n'émet que les blocs **nouveaux et complets**
depuis l'offset courant. Un bloc déjà émis n'est **jamais** ré-analysé (coût
borné par la taille du bloc en cours, pas par celle du message).

Reste dans `tail` (jamais rendu comme définitif) :

- une fence ```/~~~ non refermée (ou dont la ligne de fermeture est encore
  incomplète) ;
- un tableau qui touche la fin du flux (une ligne peut encore arriver) ;
- un titre / paragraphe / liste / citation pas encore terminé par un saut de
  ligne ;
- **tout bloc dont la lecture s'arrête sur une ligne PARTIELLE**.

### Ligne partielle = frontière instable

La dernière ligne d'un delta n'est pas terminée par `\n` : elle peut encore
**grandir**, donc changer de nature (« - » devient « - b », « 3 » devient
« 3 | 4 | »). `push()` ne conclut donc **jamais** sur une ligne non terminée
(`terminated === false`) : le bloc entier reste dans `tail` jusqu'au `push`
suivant. En fin de flux (`flush()`, donc `final === true`) la règle est
désactivée et le découpage est tranché.

Conséquence à connaître côté hôte : **pour les blocs à ligne unique** (titre,
`hr`, fence refermée) le bloc apparaît au `push` qui **termine sa ligne** ; pour
les blocs à **continuation** (liste, tableau, citation, paragraphe) il apparaît
au plus tôt au `push` **SUIVANT**. Une liste de 3 items arrive donc d'un seul
coup (quand la frontière est stabilisée), pas item par item — c'est ce qui
garantit **un seul `<ul>` par liste** au lieu d'un `<ul>` par item.

> Cette règle est vérifiée par les tests de **parité incrémentale** : pour
> chaque fixture (listes, tableaux, enchaînements), pousser le texte par tranches
> de 1, 2, 3, 4, 5 et 7 caractères doit produire **exactement** la séquence de blocs de
> `toBlocks(text, true)`.

`flush()` résout le résidu (fin de flux) : `tail` est alors toujours `""`.

> Afficher la queue en texte brut est ce qui évite le clignotement d'un bloc à
> moitié reçu (mise en forme → texte → mise en forme). C'est le comportement de
> `Yuki/public/ui/markdown.js`.

---

## 4. Blocs

```js
{ type: "heading", level, text }              // level 1..6
{ type: "paragraph", text }                   // lignes séparées par \n
{ type: "list", ordered, items: [] }
{ type: "quote", text }                       // lignes séparées par \n
{ type: "code", info, text }                  // info = info-string assainie
{ type: "table", header: [], rows: [[]], aligns: [] }
{ type: "hr" }
```

`toBlocks(text, final = false)` renvoie `{ blocks, tail }` sans passer par un
parseur incrémental.

---

## 5. Options de rendu

```js
HolafChatMarkdown.renderBlocks(blocks, {
    styles: { p: "margin:0;", … },   // écrase DEFAULT_STYLES clé par clé
    images: false,                   // défaut : image → texte alternatif
    autolink: false,                 // défaut : URL nue = texte
    copyLabel: "Copy code",          // marqueurs data-copy* des blocs de code
    copiedLabel: "Copied!",
    copyFailedLabel: "Copy failed: select the text manually",
});
```

`toHtml(text, opts)` et `renderBlocks(blocks, opts)` acceptent les mêmes
options ; `tokenizeInline(text, { autolink })` découpe un fragment en jetons
(public, testable) sans passer par un bloc.

---

## 6. Parité de rendu avec Blobby

Reprise **cas par cas** de `_blobbyMarkdownToHtml` (`ComfyUI-AI-Helper/js/blobby_companion.js`) :

| Élément | Rendu |
| --- | --- |
| titres | `#`→`h1` … `######`→`h6`, tailles 15/14/13/12/12/12 px |
| tableaux | `thead`/`tbody`, `text-align` déduit de la ligne séparatrice (`:---`, `---:`, `:---:`), en-tête à gauche par défaut |
| listes | `ul` / `ol` (un seul niveau, comme Blobby) |
| code inline | `<code>` protégé des emphases |
| fences | ``` et ~~~, classe `language-X` (info-string assainie `[A-Za-z0-9_+#.-]`) |
| citation | `<blockquote>` avec `<br>` entre les lignes |
| séparateur | `<hr>` |
| paragraphes | `<p>` avec `<br>` entre les lignes |
| emphases | `**a**`, `__a__`, `*a*`, `_a_`, `~~a~~`, appliquées **après** échappement |
| liens | `[l](url "titre")`, URL refusée → le libellé reste du **texte** |

### Divergences assumées

1. **`autolink: false` et `images: false` par défaut** : Blobby ne rendait ni
   les URL nues ni les images. Une image devient son **texte alternatif** (ou
   son URL), jamais une requête tierce.
2. **Marqueurs de copie** : chaque bloc de code porte `data-copy`,
   `data-copy-done` et `data-copy-failed` (les libellés sont des constantes de
   la brique, injectables). L'hôte branche le bouton et peut afficher
   `COPY_FAILED_LABEL` quand l'API de copie échoue — Blobby n'avait pas de
   bouton.
3. **Couleurs** : l'accent passe par la cascade
   `var(--holaf-accent, var(--aih-accent, <valeur Blobby>))` (`#D8700D` pour les
   liens, `#FF8F00` pour les titres et les `th`). L'ordre est **normatif** :
   `--holaf-accent` d'abord (la brique reste maîtresse du thème), puis
   `--aih-accent` (thème déjà posé par Blobby), puis la valeur d'origine — le
   rendu actuel de Blobby est donc **inchangé**, et la brique reste thémable
   ailleurs.
4. **Emphase `_`** : frontière de mot exigée (`snake_case` et `a_b_c` restent
   littéraux). Règle plus stricte que le regex de Blobby sur `_a_b_`, alignée
   sur celle de Yuki.
5. **Tableau collé à un paragraphe** (sans ligne vide) : il est reconnu comme
   tableau (règle de Yuki), là où Blobby l'avalait dans le paragraphe. Un
   tableau correctement séparé est identique dans les deux. La classification
   garde sinon l'ordre de Blobby (citation testée avant tableau).

---

## 7. Sûreté (normative)

Le texte vient d'un LLM, donc potentiellement d'une page web hostile.

- **Tout** texte passe par `escapeHtml` (`& < > " '`) : `<script>` reste du
  texte, aucune balise fournie par le modèle ne survit ;
- le HTML produit ne contient que des balises **écrites ici** ;
- `normalizeUrlInput` retire les tabulations/sauts de ligne **partout** (le
  navigateur les ignore : `java\tscript:` **est** `javascript:`) puis les
  contrôles/espaces de **bord** ;
- `safeUrl` refuse toute URL où **subsiste** un caractère de contrôle C0/DEL, et
  n'autorise que `http://`, `https://`, `mailto:`, `tel:` et `#ancre`. Refusés :
  `javascript:`, `data:`, `vbscript:`, `file:`, `//hôte`, URL relative ;
- `isSafeLink(href)` = `safeUrl(href) !== ""` ;
- `isSafeImageSrc(src)` n'accepte que `data:image/*` (MIME image) ou une source
  de **même origine** ;
- tout lien porte `target="_blank" rel="noopener noreferrer"` (parité Blobby :
  un lien est toujours sortant) ;
- **aucun attribut fourni par le texte** : pas de handler inline possible (les
  valeurs d'attribut — `href`, `title`, `alt`, `class` — sont toujours échappées
  ou assainies).

```js
HolafChatMarkdown.safeUrl("javascript:alert(1)");   // ""
HolafChatMarkdown.safeUrl("java\tscript:alert(1)"); // ""
HolafChatMarkdown.safeUrl("#section");              // "#section"
HolafChatMarkdown.safeUrl("//evil.example");        // ""
```

---

## 8. Coût : O(n) par bloc fermé, O(n²) sur UN bloc qui ne se ferme jamais

Le coût de `push()` dépend de ce qui reste dans `tail`, pas de la taille du
message :

- **cas normal — O(n) au total** : chaque `push` ne re-analyse que la région non
  résolue, et le résidu se referme à chaque ligne/bloc terminé. Un message de
  N caractères poussé en k deltas coûte O(N) au total (chaque caractère est lu
  un petit nombre de fois). Ordre de grandeur mesuré : **~0,2 s pour 100 KB** de
  markdown multi-paragraphes (≈ 1 500 blocs) poussé par tranches de 5
  caractères.
- **cas pathologique — O(n²)** : si le flux ne contient **aucune ligne vide ni
  aucun bloc refermable** (un unique paragraphe géant, un tableau ou une fence
  jamais fermée), le résidu grossit à chaque `push` et il est **re-scanné en
  entier** à chaque fois. Ordre de grandeur mesuré : **~40 s pour 252 KB**
  poussé par tranches de 5 caractères sans ligne vide. Ce n'est pas une fuite :
  c'est le prix du re-scan, borné par la taille du résidu — un hôte qui reçoit
  ce genre de flux doit espacer ses rendus (ou n'afficher qu'en fin de tour).

Aucun bloc déjà émis n'est jamais re-parsé : le coût ne dépend donc jamais de la
longueur totale du message **une fois les blocs refermés**.

### Repli recommandé pour l'hôte (rendu final)

Le streaming est une **optimisation d'affichage**, pas la source de vérité. En fin
de tour, l'hôte doit reposer le HTML **final** d'un seul appel :

```js
function onEnd(md) {
    parser.flush();                                   // résout le résidu
    bubble.innerHTML = HolafChatMarkdown.toHtml(md);   // rendu de référence
}
```

Bénéfices : `toHtml(md)` est O(n) garanti (un seul passage, `final === true`),
c'est **exactement** le découpage que `push()` aurait produit (parité testée),
et cela absorbe les cas limites du streaming (bloc resté ouvert, texte reçu
partiellement). Un hôte qui n'a pas besoin d'afficher avant la fin du tour peut
même se passer complètement du parseur incrémental.

---

## 9. Ce que la brique ne fait pas

- aucun `createElement`, aucun `innerHTML` : c'est l'hôte qui pose le HTML ;
- aucune feuille de style : les styles sont **inline**, fournis par
  `DEFAULT_STYLES` et remplaçables ;
- pas de coloration syntaxique, pas de listes imbriquées, pas de HTML brut,
  pas de liens de référence (mêmes limites assumées que Blobby) ;
- les tableaux `\n` internes aux blocs sont rendus en `<br>` (comme Blobby).
