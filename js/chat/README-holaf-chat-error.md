# HolafChatError — doc d'usage (brique holaf-lib v0.1.0)

**Erreurs de chat** : normalisation d'un code, description typée, carte en
**HTML string sûr**. Un fichier (`js/chat/holaf-chat-error.js`), zéro
dépendance, aucun DOM requis.

---

## 1. Codes canoniques

| Code | `kind` | `retryable` | Sens |
| --- | --- | --- | --- |
| `stream_idle` | `idle` | ✅ | le flux s'est tu (silence dépassé) |
| `stream_network` | `network` | ✅ | erreur réseau / flux interrompu |
| `http_error` | `http` | ✅ | le serveur a répondu un statut d'erreur |
| `llm_error` | `llm` | ✅ | le backend signale une erreur de génération |
| `turn_aborted` | `aborted` | ❌ | abandon **volontaire** de l'utilisateur |
| `unknown` | `unknown` | ❌ | tout autre code (jamais assimilé) |

Alias reconnus (`CODE_ALIASES`) : `llm_idle_timeout`/`timeout` → `stream_idle`,
`network_error` → `stream_network`, `turn_error` → `llm_error`, `aborted` →
`turn_aborted`, etc. **Tout autre code → `unknown`** : ni retryable, ni fatal,
et le code **brut** reste exposé (`rawCode`).

## 2. Description typée

```js
import HolafChatError from "./vendor/holaf/holaf-chat-error.js";

HolafChatError.describeError({ code: "http_error", status: 503 });
// { code: "http_error", rawCode: "http_error", kind: "http", title: "Server error",
//   message: "The server answered HTTP 503.", retryable: true, status: 503 }
```

Le **message réel** de l'erreur (`data.error` puis `message`) prime sur le
message générique : il porte le statut, le seuil d'inactivité, la panne exacte.
`errorMessage(err)` expose cette extraction seule (portage de `_blobbyErrText`).

## 3. Carte HTML string

```js
const html = HolafChatError.renderErrorCard(err, {
  labels: { title: { http_error: "Serveur" }, message: { http_error: (p) => `HTTP ${p.status}` }, retry: "Réessayer" },
  action: { enabled: true },   // DÉSACTIVÉ par défaut
});
container.insertAdjacentHTML("beforeend", html);
```

Structure rendue :

```html
<div class="holaf-chat-error" role="alert" data-error-code="http_error" data-error-kind="http">
  <div class="holaf-chat-error__title">…</div>
  <div class="holaf-chat-error__message">…</div>
  <div class="holaf-chat-error__actions">
    <button type="button" class="holaf-chat-error__retry" data-holaf-chat-error-action="retry" disabled>Retry</button>
  </div>
</div>
```

- Le bouton n'est **jamais** actif par défaut (`action.enabled === true` **et**
  `retryable` requis) ; `action: false` n'en rend aucun.
- **Tout est échappé** (`& < > " '`) : titre, message, libellés, classes, id et
  l'attribut du bouton. Aucune donnée d'erreur ne peut ouvrir une balise ni
  injecter un handler.
- `action.attribute` permet à l'hôte de choisir son attribut de délégation
  (défaut `data-holaf-chat-error-action`) : aucun écouteur n'est posé par la
  brique, c'est l'hôte qui délègue.

## 4. Libellés (anglais par défaut, injectables)

`labels = { title: { <code>: string }, message: { <code>: (params) => string }, retry: string }`
avec `params = { code, rawCode, kind, status, message }`. Un libellé absent,
vide ou qui lève retombe sur le défaut anglais.

## 5. CSS

`getCss()` (scopé `.holaf-chat-error*`, variables `--holaf-chat-error-*`) et
`ensureCss(doc, nonce)` (idempotent, nonce CSP). Facultatif : un hôte qui a son
propre style passe `className` et n'injecte rien.
