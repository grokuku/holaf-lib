# 02 — HolafChatTurn (spécification normative)

Fichier : `js/chat/holaf-chat-turn.js` · version **0.1.0** · catégorie `logic`.
Tests : `tests/holaf-chat-turn.test.js`. Doc d'usage : `js/chat/README-holaf-chat-turn.md`.

**Objectif** : machine à états d'**UN** tour. Ne fait **aucun** `fetch`, aucun
DOM, aucune liste de messages.

---

## 1. Surface publique

```js
export const VERSION = "0.1.0";

export const HolafChatTurn = {
    createTurn, computeRetryModel, estimateTokens, DEFAULT_IDLE_MS /* 45000 */,
};
// + window.HolafChatTurn (typeof window !== "undefined")
```

Exports complémentaires : `DEFAULT_LABELS`, `ACTIVE_STATES`, export `default`.

---

## 2. `createTurn(opts)` → handle

Options : `idleMs` (défaut `45000`), `autoAbortOnIdle` (défaut `true`),
`labels`, `onChange(state, prev, event)` — **erreurs avalées** (`try/catch`).

Libellés par défaut (**ANGLAIS**, injectables, aucune clé i18n) :

```js
{
    inProgress: "Working…",
    thinking:   "Thinking…",
    generating: "Generating…",
    stalled:    "No response detected — the server may be busy…",
    aborting:   "Aborting…",
    retry: (attempt, total) => `Retry ${attempt}/${total}`,
}
```

```js
TurnState = {
    state: "idle" | "streaming" | "stalled" | "retrying" | "aborted" | "error" | "settled",
    activityLabel: ?string,
    retry: ?{ attempt, maxAttempts },
    startedAt: number,
    firstTokenAt: ?number,
    abortedDuringTool: boolean,
}
```

Handle : `getState()` (copie défensive), `getSignal()` (`undefined` si
`AbortController` indisponible), `begin()`, `feed(delta)`,
`setActivity(phase)`, `retryStart({attempt,maxAttempts,delayMs})`,
`retryEnd()`, `abort({duringTool})`, `fail({code,message})`, `done()`,
`dispose()`.

---

## 3. Transitions

**Autorisées**

```
idle            → streaming    begin()
streaming       → stalled      watchdog
stalled         → streaming    feed()
streaming       ↔ retrying     retryStart / retryEnd
retrying        → stalled      watchdog
actif           → aborted      abort()
actif | aborted → error        fail()
actif | aborted → settled      done()
TOUT état       → streaming    begin()  (après pré-nettoyage)
```

**Interdites** = no-op retournant `false`, **jamais d'exception** :

- `feed` / `retryEnd` / `setActivity` en `idle` (et dans tout état non actif) ;
- `retryStart` hors état actif ;
- `abort` en `idle` / `aborted` / `error` / `settled` (double abort inoffensif) ;
- `done` / `fail` une seconde fois ;
- `done` en `idle`.

`begin()` depuis tout état : **abort du tour résiduel** + purge des timers, puis
nouveau `AbortController` et état `streaming` / libellé `thinking` /
`startedAt = Date.now()` / `firstTokenAt = null`.

---

## 4. Sémantique des méthodes

| Méthode | Effet |
| --- | --- |
| `begin()` | ouvre un tour, arme le watchdog, `activityLabel = labels.thinking` |
| `feed(delta)` | réarme le watchdog ; pose `firstTokenAt` au **premier** delta ; `thinking → generating` ; `stalled`/`retrying` → `streaming` ; `retry = null` |
| `setActivity(phase)` | `thinking`→`thinking`, `generating`→`generating`, `tool`/`routing`→`inProgress` ; phase inconnue → `false` ; réarme le watchdog |
| `retryStart(info)` | normalise `attempt ≥ 1`, `maxAttempts ≥ attempt`, `delayMs ≥ 0` ; état `retrying`, `retry = {attempt, maxAttempts}`, libellé `Retry (attempt+1)/(maxAttempts+1)` (**essais initiaux inclus**) |
| `retryEnd()` | `retrying → streaming`, `retry = null`, libellé `thinking` si aucun token reçu, sinon `generating` |
| `abort({duringTool})` | purge timers, **avorte** le controller, `aborted`, `activityLabel = labels.aborting`, mémorise `duringTool` |
| `fail({code,message})` | purge timers, avorte le controller, `error`, `activityLabel = null` |
| `done()` | purge timers, `settled`, `activityLabel = null`, **signal NON avorté** |
| `dispose()` | purge timers, avorte le controller, état interne `settled`, **sans `onChange`** |

Watchdog :

- armé par `begin()`/`feed()`/`setActivity()`/`retryStart()`/`retryEnd()` ;
- au timeout : `stalled` + `labels.stalled` ; si `autoAbortOnIdle`, le controller
  est avorté **avant** la notification ; pas de réarmement ;
- `idleMs: 0` → désactivé ;
- un tour terminé n'est jamais `stalled`.

`onChange` reçoit `(nouvel état, état précédent, événement)` avec `event` ∈
`begin | feed | activity | retryStart | retryEnd | abort | fail | done | stalled`.

---

## 5. `computeRetryModel(retryState, now)`

Portage **strict** de `Pi-Web/frontend/src/utils/retry-banner.ts` :

```js
computeRetryModel({ attempt: 1, maxAttempts: 3, delayMs: 5000, startedAt: 1000 }, 3500)
// → { phase: "scheduled", attempt: 2, total: 4, seconds: 3 }
computeRetryModel(state, 6000) // → { phase: "running", attempt: 2, total: 4, seconds: 0 }
```

`attempt`/`total` comptent l'**essai initial** (`attempt + 1` / `maxAttempts + 1`) ;
`seconds = max(1, ceil(restant / 1000))` pendant le backoff, `0` ensuite.

`estimateTokens(text)` → `Math.round(text.length / 4)`.

---

## 6. Tests exigés (couverts)

- cycle nominal + `onChange` **ordonné** (événements et états précédents) ;
- transitions interdites = `false` **sans exception** (toutes à la suite) ;
- `abort` en pleine génération : `signal.aborted`, état `aborted`, libellé
  `Aborting…`, `duringTool`, purge par `done()` ;
- `done()` **n'aborte pas** le signal (un tour réussi ne laisse pas un
  `AbortSignal` avorté) ; le `begin()` suivant avorte l'ancien et en ouvre un neuf ;
- timeout d'inactivité en **fake timers** : `stalled` + abort, `feed()` relance,
  `autoAbortOnIdle: false`, `idleMs: 0`, tour terminé jamais stalled ;
- `retryStart`/`retryEnd` + `"Retry 2/4"` et normalisation des compteurs ;
- `computeRetryModel` `scheduled` / `running` ;
- pré-nettoyage d'un `begin()` sur un tour résiduel (ancien signal avorté,
  nouveau signal, timer non déclenché prématurément) ;
- `onChange` qui lève ne casse ni `feed` ni l'état ;
- `getState()` renvoie une copie ;
- `dispose()` silencieux et définitif ;
- `AbortController` absent → `getSignal() === undefined`, rien ne lève ;
- `estimateTokens`.
