// Tests — brique HolafChatTurn (machine à états d'un tour, purement temporelle).
// Aucun réseau, aucun DOM : seuls le temps (fake timers) et l'AbortController
// sont sollicités.
import { describe, it, expect, vi, afterEach } from "vitest";
import HolafChatTurnDefault, {
    VERSION,
    HolafChatTurn,
    DEFAULT_IDLE_MS,
    DEFAULT_LABELS,
    ACTIVE_STATES,
    createTurn,
    computeRetryModel,
    estimateTokens,
} from "../js/chat/holaf-chat-turn.js";

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

/** Tour avec onChange qui enregistre les transitions. */
function tracked(opts = {}) {
    const events = [];
    const turn = createTurn({
        ...opts,
        onChange(state, prev, event) {
            events.push({ event, state: state.state, label: state.activityLabel, prev: prev.state });
        },
    });
    return { turn, events };
}

describe("HolafChatTurn — exposition", () => {
    it("expose version, défauts, API et global", () => {
        expect(VERSION).toBe("0.1.0");
        expect(HolafChatTurn.VERSION).toBe("0.1.0");
        expect(HolafChatTurnDefault).toBe(HolafChatTurn);
        expect(window.HolafChatTurn).toBe(HolafChatTurn);
        expect(DEFAULT_IDLE_MS).toBe(45000);
        expect(ACTIVE_STATES).toEqual(["streaming", "stalled", "retrying"]);
        expect(createTurn()).toEqual(expect.objectContaining({
            getState: expect.any(Function),
            getSignal: expect.any(Function),
            begin: expect.any(Function),
            feed: expect.any(Function),
            setActivity: expect.any(Function),
            retryStart: expect.any(Function),
            retryEnd: expect.any(Function),
            abort: expect.any(Function),
            fail: expect.any(Function),
            done: expect.any(Function),
            dispose: expect.any(Function),
        }));
    });

    it("démarre au repos, sans signal ni libellé", () => {
        const turn = createTurn();
        expect(turn.getState()).toEqual({
            state: "idle",
            activityLabel: null,
            retry: null,
            startedAt: 0,
            firstTokenAt: null,
            abortedDuringTool: false,
        });
        expect(turn.getSignal()).toBeUndefined();
    });

    it("libellés ANGLAIS par défaut, injectables sans clé i18n", () => {
        expect(DEFAULT_LABELS.thinking).toBe("Thinking…");
        expect(DEFAULT_LABELS.generating).toBe("Generating…");
        expect(DEFAULT_LABELS.stalled).toBe("No response detected — the server may be busy…");
        expect(DEFAULT_LABELS.retry(2, 4)).toBe("Retry 2/4");

        const turn = createTurn({ labels: { thinking: "Réflexion…", retry: (a, t) => `Essai ${a}/${t}` } });
        turn.begin();
        expect(turn.getState().activityLabel).toBe("Réflexion…");
        turn.retryStart({ attempt: 1, maxAttempts: 3 });
        expect(turn.getState().activityLabel).toBe("Essai 2/4");
        turn.dispose();
    });
});

describe("cycle nominal", () => {
    it("begin → feed → done, onChange ordonné", () => {
        const { turn, events } = tracked();
        expect(turn.begin()).toBe(true);
        expect(turn.getState().state).toBe("streaming");
        expect(turn.getState().activityLabel).toBe("Thinking…");
        expect(turn.getState().startedAt).toBeGreaterThan(0);
        expect(turn.getSignal()).toBeInstanceOf(AbortSignal);

        expect(turn.feed("Bon")).toBe(true);
        expect(turn.getState().activityLabel).toBe("Generating…");
        expect(turn.getState().firstTokenAt).toBeGreaterThan(0);
        const firstTokenAt = turn.getState().firstTokenAt;
        turn.feed("jour");
        expect(turn.getState().firstTokenAt).toBe(firstTokenAt); // posé UNE fois

        expect(turn.done()).toBe(true);
        expect(turn.getState().state).toBe("settled");
        expect(turn.getState().activityLabel).toBeNull();

        expect(events.map((e) => e.event)).toEqual(["begin", "feed", "feed", "done"]);
        expect(events.map((e) => e.prev)).toEqual(["idle", "streaming", "streaming", "streaming"]);
    });

    it("done() n'aborte PAS le signal (contrairement à abort/fail/dispose)", () => {
        // Comportement VOLONTAIRE : un tour réussi ne doit pas laisser un
        // AbortSignal avorté derrière lui (une requête annexe de l'hôte qui
        // garde le signal du tour ne doit pas être annulée par la fin normale).
        const turn = createTurn();
        turn.begin();
        const signal = turn.getSignal();
        expect(turn.done()).toBe(true);
        expect(turn.getState().state).toBe("settled");
        expect(signal.aborted).toBe(false);
        // Le tour suivant ouvre un controller NEUF et avorte le précédent.
        turn.begin();
        expect(signal.aborted).toBe(true);
        expect(turn.getSignal().aborted).toBe(false);
        turn.dispose();
    });

    it("feed depuis stalled/retrying RAMÈNE en streaming et réarme le watchdog", () => {
        const { turn } = tracked({ idleMs: 1000 });
        turn.begin();
        turn.retryStart({ attempt: 1, maxAttempts: 2 });
        expect(turn.getState().state).toBe("retrying");
        turn.feed("x");
        expect(turn.getState().state).toBe("streaming");
        expect(turn.getState().retry).toBeNull();
        turn.dispose();
    });

    it("setActivity change la phase fine (tool/routing → Working…)", () => {
        const turn = createTurn();
        turn.begin();
        expect(turn.setActivity("tool")).toBe(true);
        expect(turn.getState().activityLabel).toBe("Working…");
        expect(turn.setActivity("routing")).toBe(true);
        expect(turn.setActivity("inconnue")).toBe(false);
        expect(turn.setActivity("generating")).toBe(true);
        expect(turn.getState().activityLabel).toBe("Generating…");
        turn.dispose();
    });

    it("fail termine le tour une seule fois", () => {
        const turn = createTurn();
        turn.begin();
        expect(turn.fail({ code: "http_error", message: "boom" })).toBe(true);
        expect(turn.getState().state).toBe("error");
        expect(turn.getState().activityLabel).toBeNull();
        expect(turn.fail({})).toBe(false);
        expect(turn.done()).toBe(false);
    });
});

describe("transitions interdites", () => {
    it("sont des no-op qui retournent false, JAMAIS des exceptions", () => {
        const turn = createTurn();
        expect(() => {
            expect(turn.feed("x")).toBe(false);
            expect(turn.setActivity("thinking")).toBe(false);
            expect(turn.retryStart({ attempt: 1, maxAttempts: 1 })).toBe(false);
            expect(turn.retryEnd()).toBe(false);
            expect(turn.abort()).toBe(false);
            expect(turn.fail({})).toBe(false);
            expect(turn.done()).toBe(false);
        }).not.toThrow();
        expect(turn.getState().state).toBe("idle");
    });

    it("double abort, abort après la fin, done deux fois : inoffensifs", () => {
        const turn = createTurn();
        turn.begin();
        expect(turn.abort()).toBe(true);
        expect(turn.abort()).toBe(false);
        expect(turn.done()).toBe(true);
        expect(turn.done()).toBe(false);
        expect(turn.abort()).toBe(false);
        expect(turn.feed("x")).toBe(false);
    });
});

describe("abandon", () => {
    it("abort en pleine génération : signal avorté, état, libellé, duringTool", () => {
        const { turn, events } = tracked();
        turn.begin();
        turn.feed("a");
        const signal = turn.getSignal();
        expect(turn.abort({ duringTool: true })).toBe(true);
        expect(signal.aborted).toBe(true);
        expect(turn.getState().state).toBe("aborted");
        expect(turn.getState().activityLabel).toBe("Aborting…");
        expect(turn.getState().abortedDuringTool).toBe(true);
        expect(events[events.length - 1]).toEqual({
            event: "abort", state: "aborted", label: "Aborting…", prev: "streaming",
        });
        // Le libellé transitoire est nettoyé par done().
        expect(turn.done()).toBe(true);
        expect(turn.getState().activityLabel).toBeNull();
    });

    it("duringTool absent → false ; un abort manuel n'est PAS un stall", () => {
        const turn = createTurn();
        turn.begin();
        turn.abort();
        expect(turn.getState().abortedDuringTool).toBe(false);
        expect(turn.getState().state).toBe("aborted");
    });
});

describe("watchdog d'inactivité", () => {
    it("timeout → stalled + abort du controller ; feed relance", () => {
        vi.useFakeTimers();
        const { turn, events } = tracked({ idleMs: 1000 });
        turn.begin();
        const signal = turn.getSignal();
        expect(signal.aborted).toBe(false);

        vi.advanceTimersByTime(999);
        expect(turn.getState().state).toBe("streaming");
        expect(turn.getState().activityLabel).toBe("Thinking…");

        vi.advanceTimersByTime(1);
        expect(turn.getState().state).toBe("stalled");
        expect(turn.getState().activityLabel).toBe("No response detected — the server may be busy…");
        expect(signal.aborted).toBe(true);

        // feed relance l'affichage et réarme le watchdog.
        expect(turn.feed("reprise")).toBe(true);
        expect(turn.getState().state).toBe("streaming");
        vi.advanceTimersByTime(1000);
        expect(turn.getState().state).toBe("stalled");

        expect(events.filter((e) => e.event === "stalled")).toHaveLength(2);
        turn.dispose();
    });

    it("autoAbortOnIdle:false laisse le controller vivant", () => {
        vi.useFakeTimers();
        const turn = createTurn({ idleMs: 500, autoAbortOnIdle: false });
        turn.begin();
        const signal = turn.getSignal();
        vi.advanceTimersByTime(500);
        expect(turn.getState().state).toBe("stalled");
        expect(signal.aborted).toBe(false);
        turn.dispose();
    });

    it("idleMs:0 désactive le watchdog", () => {
        vi.useFakeTimers();
        const turn = createTurn({ idleMs: 0 });
        turn.begin();
        vi.advanceTimersByTime(10 * 60 * 1000);
        expect(turn.getState().state).toBe("streaming");
        turn.dispose();
    });

    it("un tour terminé ne passe jamais en stalled", () => {
        vi.useFakeTimers();
        const turn = createTurn({ idleMs: 100 });
        turn.begin();
        turn.done();
        vi.advanceTimersByTime(1000);
        expect(turn.getState().state).toBe("settled");
        turn.dispose();
    });
});

describe("reprises", () => {
    it("retryStart/retryEnd + libellé « Retry 2/4 » (essai initial inclus)", () => {
        const { turn, events } = tracked();
        turn.begin();
        expect(turn.retryStart({ attempt: 1, maxAttempts: 3, delayMs: 2000 })).toBe(true);
        expect(turn.getState().state).toBe("retrying");
        expect(turn.getState().retry).toEqual({ attempt: 1, maxAttempts: 3 });
        expect(turn.getState().activityLabel).toBe("Retry 2/4");
        expect(turn.retryEnd()).toBe(true);
        expect(turn.getState().state).toBe("streaming");
        expect(turn.getState().retry).toBeNull();
        expect(turn.getState().activityLabel).toBe("Thinking…");
        expect(events.map((e) => e.event)).toEqual(["begin", "retryStart", "retryEnd"]);
        turn.dispose();
    });

    it("normalise les compteurs (attempt ≥ 1, maxAttempts ≥ attempt, delayMs ≥ 0)", () => {
        const turn = createTurn();
        turn.begin();
        turn.retryStart({ attempt: 0, maxAttempts: 0, delayMs: -5 });
        expect(turn.getState().retry).toEqual({ attempt: 1, maxAttempts: 1 });
        expect(turn.getState().activityLabel).toBe("Retry 2/2");
        turn.retryEnd();
        turn.retryStart({ attempt: 3, maxAttempts: 1 });
        expect(turn.getState().retry).toEqual({ attempt: 3, maxAttempts: 3 });
        expect(turn.getState().activityLabel).toBe("Retry 4/4");
        turn.dispose();
    });

    it("computeRetryModel : scheduled puis running (portage retry-banner)", () => {
        const state = { attempt: 1, maxAttempts: 3, delayMs: 5000, startedAt: 1000 };
        expect(computeRetryModel(state, 1000)).toEqual({ phase: "scheduled", attempt: 2, total: 4, seconds: 5 });
        expect(computeRetryModel(state, 3500)).toEqual({ phase: "scheduled", attempt: 2, total: 4, seconds: 3 });
        expect(computeRetryModel(state, 5999)).toEqual({ phase: "scheduled", attempt: 2, total: 4, seconds: 1 });
        expect(computeRetryModel(state, 6000)).toEqual({ phase: "running", attempt: 2, total: 4, seconds: 0 });
        // État normalisé par défaut (attempt 1 / maxAttempts 1, délai nul).
        expect(computeRetryModel(null, 0)).toEqual({ phase: "running", attempt: 2, total: 2, seconds: 0 });
    });
});

describe("robustesse du tour", () => {
    it("begin sur un tour résiduel : abort de l'ancien controller, timers purgés", () => {
        vi.useFakeTimers();
        const turn = createTurn({ idleMs: 1000 });
        turn.begin();
        const first = turn.getSignal();
        turn.feed("a");
        vi.advanceTimersByTime(500);

        expect(turn.begin()).toBe(true);
        expect(first.aborted).toBe(true);
        expect(turn.getSignal()).not.toBe(first);
        expect(turn.getSignal().aborted).toBe(false);
        expect(turn.getState().activityLabel).toBe("Thinking…");
        expect(turn.getState().firstTokenAt).toBeNull();

        // Le timer de l'ancien tour ne déclenche pas un stall prématuré.
        vi.advanceTimersByTime(500);
        expect(turn.getState().state).toBe("streaming");
        vi.advanceTimersByTime(500);
        expect(turn.getState().state).toBe("stalled");
        turn.dispose();
    });

    it("un onChange qui lève ne casse ni feed ni l'état", () => {
        const turn = createTurn({
            onChange() {
                throw new Error("rendu cassé");
            },
        });
        expect(() => {
            turn.begin();
            turn.feed("a");
        }).not.toThrow();
        expect(turn.getState().state).toBe("streaming");
        expect(turn.done()).toBe(true);
    });

    it("getState renvoie une copie (l'état interne n'est pas mutable de l'extérieur)", () => {
        const turn = createTurn();
        turn.begin();
        const snapshot = turn.getState();
        snapshot.state = "settled";
        expect(turn.getState().state).toBe("streaming");
        turn.dispose();
    });

    it("dispose avorte le controller, purge les timers et n'appelle plus onChange", () => {
        vi.useFakeTimers();
        const events = [];
        const turn = createTurn({ idleMs: 100, onChange: (s, p, e) => events.push(e) });
        turn.begin();
        const signal = turn.getSignal();
        expect(turn.dispose()).toBe(true);
        expect(signal.aborted).toBe(true);
        expect(turn.getState().state).toBe("settled");
        expect(turn.dispose()).toBe(false);
        expect(turn.feed("x")).toBe(false);
        vi.advanceTimersByTime(1000);
        expect(events).toEqual(["begin"]); // dispose ne notifie pas
    });

    it("sans AbortController, getSignal() est undefined et rien ne lève", () => {
        vi.stubGlobal("AbortController", undefined);
        const turn = createTurn();
        expect(turn.getSignal()).toBeUndefined();
        expect(() => {
            turn.begin();
            turn.feed("a");
            turn.abort();
        }).not.toThrow();
        expect(turn.getState().state).toBe("aborted");
    });

    it("estimateTokens : ~4 caractères par token", () => {
        expect(estimateTokens("")).toBe(0);
        expect(estimateTokens("abcd")).toBe(1);
        expect(estimateTokens("abcde")).toBe(1);
        expect(estimateTokens("abcdefgh")).toBe(2);
        expect(estimateTokens(null)).toBe(0);
        expect(estimateTokens(undefined)).toBe(0);
    });
});
