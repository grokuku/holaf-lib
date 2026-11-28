# HolafGallery — doc d'usage (brique holaf-lib v0.1.0)

**Le contrat commun d'une galerie média**, en code **pur** : un seul fichier
(`holaf-gallery.js`), zéro dépendance, **zéro DOM, zéro CSS, zéro transport**
(aucun `fetch`, aucune URL construite, aucun élément touché).

La brique ne rend rien et ne parle à personne. Elle **gèle le vocabulaire** que
les hôtes partageaient déjà à moitié : forme canonique d'un item, matrice de
capacités, filtres/tri, actions. Les briques d'affichage (`collection`,
`thumbcache`, `virtualgrid`, `lightbox`, `infopane`) étaient déjà identiques
dans les trois copies ; ce qui divergeait, c'était le contrat.

> Règle unique : **l'UI dérive tout des capacités**, jamais de l'identité de la
> source. Aucun `if (source === 'remote')` — sinon le contrat ne sert à rien.

---

## 1. Inclure la brique

**Option A — global (scripts classiques de page) :**

```html
<script type="module" src="vendor/holaf/holaf-gallery.js"></script>
<script>
    const gallery = window.HolafGallery;
    const item = gallery.normalizeItem(raw, { source_id: "remote" });
</script>
```

**Option B — import ES Module :**

```js
import HolafGallery, { normalizeItem, buildQuery, dispatch } from "./vendor/holaf/holaf-gallery.js";
```

---

## 2. Schéma d'item canonique

`normalizeItem(raw, { source_id })` accepte les **deux schémas réels** et rend
**toujours** les mêmes 21 clés (jamais de `undefined` dans l'UI). Il ne mute pas
`raw` et est **idempotent**.

| Champ | Type | Rôle |
|-------|------|------|
| `path_canon` | `string \| null` | **clé OPAQUE** et stable : chemin local, ou `srv:<id>` côté serveur. Un seul id pour la sélection, le dataset, la lightbox, la collection. |
| `server_id` | `number \| null` | identifiant serveur (`_media_json.id`). **`null` en local** : l'`id` local est une clé SQLite, pas un id d'API. |
| `filename` | `string` | nom **avec** extension (`""` si absent). |
| `subfolder` | `string` | sous-dossier relatif (`""` = racine). |
| `format` | `string` | extension en **MAJUSCULES** (`"PNG"`, `"MP4"`, `"WAV"`) ; déduite du `filename` si la source ne la donne pas. |
| `mtime` | `number` | **secondes** epoch (`0` si inconnu) — utilisable tel quel comme `sortKey` de `HolafCollection`. |
| `size_bytes` | `number` | octets (`0` si inconnu). |
| `kind` | `"image"\|"video"\|"audio"\|""` | déduit du format si la source ne le donne pas (listes `VIDEO_FORMATS` / `AUDIO_FORMATS` du pack). |
| `is_trashed` | `boolean` | corbeille. |
| `status` | `"complete"\|"trashed"\|string` | état ; cohérent avec `is_trashed` par construction. |
| `favorite` | `boolean` | drapeau unique « à exposer ». |
| `tags` | `string[]` | jamais `null`. |
| `has_prompt` / `has_workflow` | `boolean` | présence de prompt / workflow. |
| `created_at` | `string` | ISO (`""` en local : le pack n'a que `mtime`). |
| `width` / `height` | `number \| null` | **`null` dans les listes** (dispo via `/metadata`). |
| `duration_ms` / `codec` | `number \| null` / `string \| null` | vidéo/audio si la source les fournit. |
| `source_id` | `"local"\|"remote"\|"online"\|string` | provenance. |
| `has_edit_file` | `boolean` | *hors contrat minimal*, conservé pour le pack (fichier d'édition à côté de l'original). |

Les booléens d'item tolèrent `0`/`1` (SQLite) **et** `true`/`false` (JSON) :
`_bool()`. Les **capacités**, elles, exigent strictement `true` (§ 3).

### 2.1 Les deux schémas source

```js
// LOCAL — holaf_image_viewer_backend/routes/image_routes.py (query_fields)
{ id, filename, subfolder, format: "PNG", mtime, size_bytes, path_canon,
  is_trashed: 0, has_edit_file: 1, has_workflow: 1, has_prompt: 1, has_tags: 0 }

// REMOTE / ONLINE — backend/routes/media.py `_media_json`
{ id, path, filename, subfolder, size, created_at, kind, favorite, tags,
  status, trashed, has_prompt, has_workflow, duration_ms }
```

```js
normalizeItem(localRow, { source_id: "local" });
// → path_canon: "output/upscale/ComfyUI_00042_.png", server_id: null, kind: "image"

normalizeItem(serverItem, { source_id: "remote" });
// → path_canon: "srv:421", server_id: 421, size_bytes: 512000
```

### 2.2 `source_id` déduit

Sans option explicite, `inferSourceId` applique dans l'ordre : `path_canon`
`srv:*` → `remote` · `path_canon` non vide → `local` · `server_id` non nul →
`remote` · une marque de schéma **serveur** (`kind`, `status`, `trashed`,
`created_at`, `size`, `tags` — absentes de la ligne locale) → `remote` · sinon
`local`. **`online` n'est jamais déduite** : elle doit être déclarée.

### 2.3 Helpers de clé

| Helper | Rôle |
|--------|------|
| `itemKey(item)` | `path_canon`, sinon `srv:<server_id>`, sinon `null` — à passer en `getId` de `HolafCollection`. |
| `serverIdOf(item)` | `server_id` direct, sinon décodé de `srv:<id>`. |
| `itemSortKey(item)` | `mtime` numérique — à passer en `sortKey` de `HolafCollection`. |
| `normalizeItems(list, opts)` | liste ; les entrées non-objet sont ignorées. |

---

## 3. Matrice de capacités

15 clés, **toujours toutes présentes** :

| Booléens | Sens |
|----------|------|
| `edit` | éditeur d'image (reste côté pack) |
| `trash` / `restore` | corbeille / restauration |
| `tags` / `autoTag` | tags manuels / auto-tag |
| `favorite` | drapeau favori |
| `export` | export média |
| `extractInject` | extraction / injection prompt-workflow |
| `serverDownload` | téléchargement serveur |
| `pollDelta` | poll incrémental |
| `mediaPlayback` | lecture vidéo/audio plein écran |
| `preloadFull` | préchargement du plein média |
| `videoPreview` | aperçu vidéo au survol |

| Listes fermées | Valeurs admises |
|----------------|-----------------|
| `searchScopes` | sous-ensemble de `"filename"`, `"prompt"`, `"workflow"` |
| `sortOptions` | sous-ensemble de `SORT_OPTIONS` (les 6 tris serveur) |

```js
const caps = normalizeCapabilities({
    trash: true, edit: "true",            // "true" (truthy) ≠ true → edit: false
    searchScopes: ["filename", "bogus"],  // "bogus" éliminé
    sortOptions: ["name_asc"],
});
// → { edit: false, trash: true, …, searchScopes: ["filename"], sortOptions: ["name_asc"] }
```

`DEFAULT_CAPABILITIES` = tout `false`, listes vides : une capacité ne se devine
jamais. `defineSource({ id, label, capabilities, … })` fige un descripteur de
provider (id non vide requis) et normalise ses capacités.

### 3.1 Capacités → boutons

```js
deriveButtons(caps);    // [{ id, capability, enabled }] — ordre du contrat
enabledButtons(caps);   // ["edit", "favorite", …]
```

Un bouton dont la capacité est `false` **n'est jamais proposé** — c'est ce que
l'UI doit consommer, à la place de tout branchement sur `source_id`.
Seule politique liée à l'item : `itemAllowsButton("trash", item)` exige un média
vivant, `("restore", item)` un média corbeillé.

---

## 4. Filtres et tri → query

Vocabulaire canonique, aligné sur le `buildMediaListQuery` du pack et sur
l'API `/api/media` :

| Filtre | Émis en | Règle |
|--------|---------|-------|
| `filename_search` | `q` | portée `filename` déclarée exigée |
| `prompt_search` / `workflow_search` | `prompt_q` / `workflow_q` | portées `prompt` / `workflow` déclarées exigées |
| `tags[]` | `tags[]` | dédupliqué, vides retirés |
| `subfolders[]` | `subfolders[]` | `"root"` → `""` ; `"trashcan"` → statut `trashed` (pas de dossier émis) |
| `kind` | `kind` | `"all"`/inconnu → pas de filtre |
| `status` | `status` | `complete` (défaut) non émis ; inconnu → `complete` |
| `from` / `to` | `from` / `to` | chaînes transmises |
| `favorite` | `favorite` | tri-état : `true` / `false` / absent |
| `sort` | `sort` | **doit être déclaré** dans `sortOptions` ; sinon défaut, non émis |
| `page` / `limit` | `page` / `limit` | entiers ≥ 1, sinon ignorés |

```js
const query = buildQuery(
    { filename_search: "chat", subfolders: ["trashcan"], sort: "name_asc", limit: 60 },
    caps,
);
// → { status: "trashed", q: "chat", sort: "name_asc", limit: 60 }
```

**Union fermée des tris** (`SORT_OPTIONS`, miroir de `_SORT_SQL`) :
`created_at_desc` (défaut) · `created_at_asc` · `name_asc` · `name_desc` ·
`size_desc` · `size_asc`. `resolveSort(sort, caps)` rend toujours un tri
**connu et déclaré** : tri inconnu → défaut déclaré, sinon premier tri déclaré,
sinon `DEFAULT_SORT`. `sortChoices(caps)` donne la liste à mettre dans un
`<select>`.

`unsupportedFilters(filters, caps)` nomme les filtres **demandés mais non
honorés** (une recherche prompt sur une source `filename`-only est signalée, pas
silencieusement perdue) — c'est le garde-fou de la mesure avant/après.

`queryToPairs(query)` rend `[[clé, valeur], …]` (multi-valeurs répétées,
booléens en `"1"`/`"0"`, `""` conservé pour la racine) : l'hôte en fait un
`URLSearchParams`, un corps JSON ou du SQL. **La brique, elle, ne sérialise
rien.**

---

## 5. Actions null-safe

`ACTION_CAPABILITIES` associe chaque **action réelle des providers** à la
capacité qui l'autorise :

| Action | Capacité |
|--------|----------|
| `deleteImages`, `emptyTrashcan` | `trash` |
| `restoreImages` | `restore` |
| `favorite` | `favorite` |
| `setTags` | `tags` |
| `runMetadataOperation` | `autoTag` |
| `prepareExport` | `export` |
| `extractMetadata`, `injectMetadata` | `extractInject` |
| `download` | `serverDownload` |
| `loadEdits` | `edit` |

```js
getAction(source, "deleteImages");   // fonction liée, ou null
hasAction(source, "deleteImages");   // boolean
dispatch(source, "deleteImages", [["a.png"], { permanent: false }]); // résultat, ou null
```

Règles : action **absente**, action **inconnue**, source nulle ou **capacité
`false`** → `dispatch` rend `null` et **n'appelle rien**. Une capacité `true`
sans méthode ne suffit pas. Les exceptions de l'hôte, elles, **remontent**
(aucun `catch` silencieux).

---

## 6. Recette : un adaptateur de source

```js
import { defineSource, normalizeItems, buildQuery, dispatch } from "./vendor/holaf/holaf-gallery.js";

const remote = defineSource({
    id: "remote",
    label: "Server",
    capabilities: {
        favorite: true, serverDownload: true, pollDelta: true, videoPreview: true,
        searchScopes: ["filename"],           // D3 : pas de prompt/workflow ici
        sortOptions: ["created_at_desc", "created_at_asc", "name_asc", "name_desc"],
    },
    normalize: (raw) => normalizeItems(raw, { source_id: "remote" }),
    buildQuery: (filters) => buildQuery(filters, remote.capabilities),
    deleteImages: null,                       // corbeille non supportée → null + cap false
});
```

L'UI, ensuite, ne lit que `remote.capabilities` (via `deriveButtons`,
`enabledButtons`, `sortChoices`) et `dispatch(remote, "favorite", [paths])`.
Aucun test de l'identité de la source.

---

## 7. Ce que la brique ne fait pas (par conception)

- **Aucun rendu, aucun style, aucune icône, aucun libellé i18n** : les libellés
  (et les icônes) restent chez l'hôte — côté pack, `js/aih_icons.js` et
  `js/aih_strings.js` (FR/EN), jamais d'emoji.
- **Aucun réseau, aucun Bearer, aucune URL** : `queryToPairs` n'est pas un
  transport.
- **Aucune politique de comptes ni d'isolation** : la barrière reste celle des
  hôtes (Caddy/Authentik côté pack, session applicative côté web).
- **Aucun cache de vignettes** : `blob` (pack, un `<img src>` ne porte pas de
  Bearer) vs `url` (web) est une asymétrie **intrinsèque**, portée par
  `HolafThumbCache`.
- **Aucun éditeur d'image, aucun album, aucune source `output/`** : hors
  contrat, assumé par les hôtes.

---

## 8. Tests

`tests/holaf-gallery.test.js` (vitest) : normalisation des **deux schémas
réels**, idempotence, déduction de source, matrice de capacités → boutons,
mapping filtres/tri → query, `queryToPairs`, dispatch null-safe, et
l'intégration des matrices **réelles** du pack (`local` / `remote`).

```bash
cd /projects/holaf-lib && npx vitest run tests/holaf-gallery.test.js
```
