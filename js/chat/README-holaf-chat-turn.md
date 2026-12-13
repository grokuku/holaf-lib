# HolafChatTurn — doc d'usage (brique holaf-lib v0.1.0)

**Machine à états d'UN tour de chat**, purement temporelle : un seul fichier
(`js/chat/holaf-chat-turn.js`), zéro dépendance, aucun `fetch`, aucun DOM,
aucune liste de messages.

La brique ne sait pas ce qu'est un message. Elle sait qu'un tour (un envoi
utilisateur) traverse *attente → streaming → (reprise | blocage) → fin*, qu'il
possède un `AbortController`, un **watchdog d'inactivité** et **un** libellé
d'activité.

---

## 1. Inclure la brique

```html
<script type="module" src="vendor/holaf/chat/holaf-chat-turn.js"></script>
<script>
    const turn = HolafChatTurn.createTurn({ idleMs: 45000 });
</script>
```

```js
import { HolafChatTurn } from "./vendor/holaf/chat/holaf-chat-turn.js";
```

---

## 2. Utilisation typique

```js
const turn = HolafChatTurn.createTurn({
    idleMs: 45000,               // watchdog (0 = désactivé)
    autoAbortOnIdle: true,       // le timeout avorte le controller
    labels: {                    // anglais par défaut, tout est injectable
        inProgress: "Working…",
        thinking: "Thinking…",
        generating: "Generating…",
        stalled: "No response detected — the server may be busy…",
        aborting: "Aborting…",
        retry: (attempt, total) => `Retry ${attempt}/${total}`,
    },
    onChange(state, prev, event) {
        render(state.activityLabel);   // une exception ici est AVALÉE
    },
});

turn.begin();                                    // idle → streaming, watchdog armé
const res = await fetch("/api/chat", { signal: turn.getSignal() });

for await (const chunk of res.body) {
    turn.feed(chunk.text);                       // réarme le watchdog, thinking → generating
    appendChunk(chunk.text);
}
turn.done();                                     // streaming → settled
```

Bouton d'arrêt :

```js
stopButton.onclick = () => turn.abort({ duringTool: toolInFlight });
// → state "aborted", activityLabel "Aborting…", signal avorté, timers purgés
// → le flux se dénoue ; l'hôte appelle turn.done() (ou dispose())
```

Reprise automatique (bandeau « Retry 2/4 ») :

```js
turn.retryStart({ attempt: 1, maxAttempts: 3, delayMs: 2000 });
// → state "retrying", activityLabel "Retry 2/4" (essai initial inclus)

// Modèle d'affichage (bandeau) — reprend l'état de reprise + son instant de départ :
const retry = { attempt: 1, maxAttempts: 3, delayMs: 2000, startedAt: Date.now() };
HolafChatTurn.computeRetryModel(retry, Date.now());
// { phase: "scheduled", attempt: 2, total: 4, seconds: 2 }

turn.retryEnd();                                 // → streaming
```

---

## 3. États et transitions

| État | Sens |
| --- | --- |
| `idle` | aucun tour (état initial et de repos) |
| `streaming` | tour actif, le flux peut produire des deltas |
| `stalled` | plus rien depuis `idleMs` |
| `retrying` | reprise programmée (backoff), `retry` renseigné |
| `aborted` | abandon demandé, le flux se dénoue |
| `error` | échec du tour |
| `settled` | tour terminé proprement |

Autorisées :

```
idle            → streaming        begin()
streaming       → stalled          watchdog
stalled         → streaming        feed()
streaming       ↔ retrying         retryStart / retryEnd
retrying        → stalled          watchdog
actif           → aborted          abort()
actif | aborted → error            fail()
actif | aborted → settled          done()
TOUT état       → streaming        begin()  (pré-nettoyage)
```

**Interdites = no-op retournant `false`, jamais une exception** : `feed`,
`retryEnd`, `setActivity` hors état actif ; `retryStart` hors état actif ;
`abort` hors état actif (double abort inoffensif) ; `done`/`fail` une seconde
fois ; `done` en `idle`.

`begin()` est la **seule** fonction qui repart de n'importe où : elle abandonne
le tour résiduel (abort du controller) et purge les timers — aucun indicateur ni
timer fantôme ne survit d'un envoi à l'autre.

---

## 4. Watchdog d'inactivité

- `begin()` l'arme, `feed()` et `setActivity()` le réarment ;
- au timeout : état `stalled`, libellé `labels.stalled` ;
- `autoAbortOnIdle: true` (défaut) → le controller est **avorté** (le signal
  reste avorté ensuite — un `begin()` en ouvre un neuf, `feed()` ne fait que
  relancer l'affichage) ;
- pas de réarmement automatique après un stall : on attend un `feed()` ou une
  fin ;
- `idleMs: 0` désactive le watchdog.

---

## 5. API

| Membre | Rôle |
| --- | --- |
| `getState()` | copie de `{state, activityLabel, retry, startedAt, firstTokenAt, abortedDuringTool}` |
| `getSignal()` | `AbortSignal` du tour, `undefined` si `AbortController` est indisponible |
| `begin()` | ouvre un tour (pré-nettoyage + watchdog + libellé `thinking`) |
| `feed(delta)` | activité : réarme le watchdog, `thinking` → `generating`, stalled/retrying → streaming |
| `setActivity(phase)` | `thinking` \| `generating` \| `tool` \| `routing` (tool/routing → `inProgress`) |
| `retryStart({attempt,maxAttempts,delayMs})` | état `retrying` + libellé `Retry (n+1)/(m+1)` |
| `retryEnd()` | `retrying` → `streaming` |
| `abort({duringTool})` | `aborted`, signal avorté, `duringTool` mémorisé |
| `fail({code,message})` | `error`, libellé purgé (l'hôte qui a appelé `fail` connaît le code) |
| `done()` | `settled`, libellé purgé — **le signal n'est PAS avorté** (cf. § 6) |
| `dispose()` | libération **silencieuse** (pas de `onChange`), signal avorté, timers purgés |

Fonctions de module :

- `computeRetryModel(retryState, now)` → `{phase, attempt, total, seconds}`
  (portage strict de `Pi-Web/frontend/src/utils/retry-banner.ts`) ;
- `estimateTokens(text)` → `Math.round(text.length / 4)` ;
- `DEFAULT_IDLE_MS` = `45000` (valeur historique de Blobby).

---

## 6. Choix explicites

- **`abort()` laisse `activityLabel = "Aborting…"`** : l'abandon est un état
  *transitoire* (le flux se dénoue encore). Le libellé est purgé par `done()`,
  `fail()` ou `dispose()` — il ne reste jamais d'indicateur fantôme.
- **`done()` n'aborte PAS le signal** (contrairement à `abort()`, `fail()`,
  `dispose()` et au watchdog en `stalled`). C'est **volontaire** : un tour
  réussi ne doit pas laisser derrière lui un `AbortSignal` avorté. Un hôte qui
  garde le signal du tour pour d'autres requêtes (upload, fetch annexe, appel
  d'outil) les verrait annulées alors que tout s'est bien passé. Corollaire :
  après `done()`, `getSignal()` renvoie encore le signal **non avorté** du tour
  terminé ; il est remplacé (et l'ancien avorté) par le `begin()` suivant.
- `fail()` ne transporte pas code/message dans l'état : l'hôte qui a appelé
  `fail` les connaît déjà, et `TurnState` reste minimal.
- `dispose()` **ne notifie pas** : il est appelé au démontage d'un composant,
  où rappeler `onChange` (un `setState` React) serait une faute.
- `onChange` est appelé **à chaque** transition, dans l'ordre, avec
  `(nouvel état, état précédent, événement)` où `event` vaut `begin`, `feed`,
  `activity`, `retryStart`, `retryEnd`, `abort`, `fail`, `done` ou `stalled`.
  Une exception de l'hôte est avalée : un rendu cassé ne casse pas le tour.
