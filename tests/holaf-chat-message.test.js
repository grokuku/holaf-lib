// Tests — brique HolafChatMessage (modèle de message PUR, sans DOM).
// Runner vitest/jsdom. La brique ne touche ni au DOM, ni au réseau, ni au
// markdown : tous les tests sont des assertions de données.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";
import HolafChatMessageDefault, {
    VERSION,
    HolafChatMessage,
    TEXTUAL_KINDS,
    HOST_KINDS,
    createMessage,
    normalizeBlock,
    appendBlock,
    mergeStreamingDelta,
    sealStreaming,
    isRenderable,
    dedupeMessages,
    insertTop,
    replaceById,
    removeById,
    dayKey,
    groupByDay,
    daySeparatorIndices,
    formatDayLabel,
    reduceMessages,
} from "../js/chat/holaf-chat-message.js";

// Horodatages LOCAUX (le calcul des journées est local : on ne teste pas un TZ).
const day1 = new Date(2024, 0, 1, 10, 0, 0).getTime(); // 1er janvier 2024
const day2 = new Date(2024, 0, 2, 10, 0, 0).getTime();
const day3 = new Date(2024, 0, 3, 10, 0, 0).getTime();

function msg(overrides = {}) {
    return createMessage({ role: "assistant", ...overrides });
}

describe("HolafChatMessage — exposition", () => {
    it("expose la version et l'API sur l'export nommé, le défaut et le global", () => {
        expect(VERSION).toBe("0.1.0");
        expect(HolafChatMessage.VERSION).toBe("0.1.0");
        expect(HolafChatMessageDefault).toBe(HolafChatMessage);
        expect(window.HolafChatMessage).toBe(HolafChatMessage);
        for (const fn of [
            "createMessage", "normalizeBlock", "appendBlock", "mergeStreamingDelta",
            "sealStreaming", "isRenderable", "dedupeMessages", "insertTop",
            "replaceById", "removeById", "dayKey", "groupByDay",
            "daySeparatorIndices", "formatDayLabel", "reduceMessages",
        ]) {
            expect(typeof HolafChatMessage[fn]).toBe("function");
        }
    });

    it("ne dépend d'AUCUN DOM (source sans `document`)", () => {
        // Vitest s'exécute depuis la racine du dépôt (cf. vitest.config.js).
        const source = readFileSync(resolve("js/chat/holaf-chat-message.js"), "utf8");
        expect(source).not.toMatch(/\bdocument\s*\./);
        expect(source).not.toMatch(/createElement|innerHTML|querySelector/);
    });
});

describe("createMessage", () => {
    it("génère des identifiants uniques", () => {
        const ids = new Set();
        for (let i = 0; i < 1000; i += 1) ids.add(msg().id);
        expect(ids.size).toBe(1000);
    });

    it("lève un TypeError si `role` est absent ou n'est pas une chaîne", () => {
        expect(() => createMessage({})).toThrow(TypeError);
        expect(() => createMessage({ role: 42 })).toThrow(TypeError);
        expect(() => createMessage(null)).toThrow(TypeError);
        expect(() => createMessage({ role: null })).toThrow(TypeError);
    });

    it("accepte un ensemble OUVERT de rôles (blobby, action…) et de kinds d'hôte", () => {
        expect(msg({ role: "blobby" }).role).toBe("blobby");
        expect(msg({ role: "action" }).role).toBe("action");
        for (const kind of HOST_KINDS) {
            expect(msg({ kind }).kind).toBe(kind);
        }
        expect(msg().kind).toBeNull();
    });

    it("normalise les champs absents et l'horodatage", () => {
        const m = msg();
        expect(m.clientMsgId).toBeNull();
        expect(m.kind).toBeNull();
        expect(m.ts).toBeNull();
        expect(m.blocks).toEqual([]);
        expect(m.streaming).toBe(false);
        expect(m.stopReason).toBeNull();
        expect(m.errorMessage).toBeNull();
        expect(m.usage).toBeNull();
        expect(m.meta).toEqual({});
        for (const ts of [null, 0, NaN, -12, Infinity, "1700000000000", undefined]) {
            expect(msg({ ts }).ts).toBeNull();
        }
        expect(msg({ ts: day1 }).ts).toBe(day1);
    });

    it("normalise les blocs entrants (aucun partage avec l'entrée)", () => {
        const blocks = [{ kind: "text", text: "salut" }, null];
        const m = msg({ blocks });
        expect(m.blocks).toEqual([
            { kind: "text", text: "salut" },
            { kind: "text", text: "" },
        ]);
        expect(m.blocks[0]).not.toBe(blocks[0]);
    });

    it("ne lève jamais sur un contenu malformé", () => {
        expect(() => msg({ blocks: "nope" })).not.toThrow();
        expect(msg({ blocks: "nope" }).blocks).toEqual([]);
        expect(msg({ meta: [1, 2] }).meta).toEqual({});
    });
});

describe("normalizeBlock", () => {
    it("ramène null/undefined/chaîne à un bloc texte", () => {
        expect(normalizeBlock()).toEqual({ kind: "text", text: "" });
        expect(normalizeBlock(null)).toEqual({ kind: "text", text: "" });
        expect(normalizeBlock("bonjour")).toEqual({ kind: "text", text: "bonjour" });
        expect(normalizeBlock(12)).toEqual({ kind: "text", text: "" });
    });

    it("considère text/thinking comme textuels et le reste selon `data`", () => {
        expect(TEXTUAL_KINDS).toContain("text");
        expect(TEXTUAL_KINDS).toContain("thinking");
        expect(normalizeBlock({ kind: "thinking", text: "hmm" }))
            .toEqual({ kind: "thinking", text: "hmm" });
        expect(normalizeBlock({ kind: "toolCall", data: { name: "ls" } }))
            .toEqual({ kind: "toolCall", data: { name: "ls" } });
        // kind inconnu SANS data : on ne perd pas le texte de l'hôte.
        expect(normalizeBlock({ kind: "note", text: "x" })).toEqual({ kind: "note", text: "x" });
        // data non-objet : objet vide, mais kind conservé (passe-plat).
        expect(normalizeBlock({ kind: "image", data: "x" })).toEqual({ kind: "image", data: {} });
    });

    it("retombe sur `text` pour un kind absent ou blanc", () => {
        expect(normalizeBlock({ kind: "   ", text: "a" })).toEqual({ kind: "text", text: "a" });
        expect(normalizeBlock({ text: "a" })).toEqual({ kind: "text", text: "a" });
    });
});

describe("appendBlock / mergeStreamingDelta / sealStreaming", () => {
    it("appendBlock ajoute en FIN et retourne le message", () => {
        const m = msg();
        expect(appendBlock(m, "premier")).toBe(m);
        appendBlock(m, { kind: "thinking", text: "second" });
        expect(m.blocks.map((b) => b.text)).toEqual(["premier", "second"]);
    });

    it("mergeStreamingDelta crée puis concatène sur le DERNIER bloc du kind", () => {
        const m = msg();
        expect(mergeStreamingDelta(m, "Bon")).toBe(m);
        mergeStreamingDelta(m, "jour");
        expect(m.blocks).toEqual([{ kind: "text", text: "Bonjour" }]);

        appendBlock(m, { kind: "thinking", text: "…" });
        mergeStreamingDelta(m, " encore", { blockKind: "text" });
        expect(m.blocks).toEqual([
            { kind: "text", text: "Bonjour encore" },
            { kind: "thinking", text: "…" },
        ]);
    });

    it("mergeStreamingDelta est un no-op (MÊME référence) sans texte", () => {
        const m = msg();
        appendBlock(m, "a");
        const before = m.blocks;
        for (const delta of ["", null, undefined, false, 0]) {
            expect(mergeStreamingDelta(m, delta)).toBe(m);
        }
        expect(m.blocks).toBe(before);
        expect(m.blocks).toEqual([{ kind: "text", text: "a" }]);
    });

    it("mergeStreamingDelta n'écrit pas de texte dans un bloc `data`", () => {
        const m = msg({ blocks: [{ kind: "toolCall", data: { name: "ls" } }] });
        mergeStreamingDelta(m, "x", { blockKind: "toolCall" });
        expect(m.blocks).toEqual([
            { kind: "toolCall", data: { name: "ls" } },
            { kind: "toolCall", text: "x" },
        ]);
    });

    it("sealStreaming ferme le tour et retourne le message", () => {
        const m = msg({ streaming: true });
        expect(sealStreaming(m)).toBe(m);
        expect(m.streaming).toBe(false);
    });
});

describe("isRenderable", () => {
    it("exige du texte non blanc ou un `data` non vide", () => {
        expect(isRenderable(msg())).toBe(false);
        expect(isRenderable(null)).toBe(false);
        expect(isRenderable(msg({ blocks: [{ kind: "text", text: "   " }] }))).toBe(false);
        expect(isRenderable(msg({ blocks: [{ kind: "text", text: "a" }] }))).toBe(true);
        expect(isRenderable(msg({ blocks: [{ kind: "image", data: {} }] }))).toBe(false);
        expect(isRenderable(msg({ blocks: [{ kind: "image", data: { src: "a.png" } }] }))).toBe(true);
        // Un message d'erreur sans bloc n'a pas de bulle : ce n'est pas du rendu.
        expect(isRenderable(msg({ errorMessage: "boom" }))).toBe(false);
    });
});

describe("dedupeMessages", () => {
    it("garde la première occurrence de chaque clientMsgId, dans l'ordre", () => {
        const a = msg({ clientMsgId: "u1", blocks: [{ kind: "text", text: "a" }] });
        const a2 = msg({ clientMsgId: "u1", blocks: [{ kind: "text", text: "a2" }] });
        const b = msg({ clientMsgId: "u2" });
        const noKey = msg();
        const out = dedupeMessages([a, noKey, a2, b]);
        expect(out).toEqual([a, noKey, b]);
        expect(out[0]).toBe(a);
    });

    it("est idempotente et ne mute jamais la liste d'entrée", () => {
        const list = [msg({ clientMsgId: "x" }), msg({ clientMsgId: "x" }), msg()];
        const once = dedupeMessages(list);
        expect(dedupeMessages(once)).toEqual(once);
        expect(list).toHaveLength(3);
        expect(once).not.toBe(list);
    });

    it("conserve TOUS les messages sans clientMsgId (null compris)", () => {
        const list = [msg(), msg(), msg({ clientMsgId: null })];
        expect(dedupeMessages(list)).toHaveLength(3);
        expect(dedupeMessages([null, msg(), null])).toHaveLength(3);
    });
});

describe("insertTop / replaceById / removeById", () => {
    it("insertTop préfixe en index 0 sans muter la liste", () => {
        const list = [msg({ id: "a" })];
        const added = msg({ id: "b" });
        const out = insertTop(list, added);
        expect(out.map((m) => m.id)).toEqual(["b", "a"]);
        expect(out).not.toBe(list);
        expect(list.map((m) => m.id)).toEqual(["a"]);
    });

    it("replaceById conserve la position et l'identité", () => {
        const list = [msg({ id: "a" }), msg({ id: "b" }), msg({ id: "c" })];
        const out = replaceById(list, "b", { streaming: false, id: "zzz" });
        expect(out.map((m) => m.id)).toEqual(["a", "b", "c"]);
        expect(out[1].streaming).toBe(false);
        expect(list[1].id).toBe("b");
    });

    it("replaceById avec un id inconnu renvoie la MÊME référence", () => {
        const list = [msg({ id: "a" })];
        expect(replaceById(list, "nope", { streaming: true })).toBe(list);
        expect(replaceById(list, undefined, {})).toBe(list);
    });

    it("removeById retire l'élément ; inconnu → MÊME référence", () => {
        const list = [msg({ id: "a" }), msg({ id: "b" })];
        expect(removeById(list, "a").map((m) => m.id)).toEqual(["b"]);
        expect(removeById(list, "zzz")).toBe(list);
        expect(list).toHaveLength(2);
    });
});

describe("journées", () => {
    it("dayKey : LOCAL, null pour les horodatages non exploitables", () => {
        expect(dayKey(day1)).toBe("2024-01-01");
        expect(dayKey(day2)).toBe("2024-01-02");
        for (const ts of [null, undefined, 0, -1, NaN, Infinity, "x"]) {
            expect(dayKey(ts)).toBeNull();
        }
    });

    it("daySeparatorIndices : première entrée datée puis CHANGEMENT de jour", () => {
        // Cas de day-separator.test.ts de Pi-Web (mêmes règles).
        expect(daySeparatorIndices([0, NaN, -5, 0])).toEqual([]);
        expect(daySeparatorIndices([day1, null, day1, day2, NaN, day3, 0])).toEqual([0, 3, 5]);
        expect(daySeparatorIndices([day1])).toEqual([0]);
        expect(daySeparatorIndices([])).toEqual([]);
        // Accepte aussi des messages (extracteur par défaut `m.ts`).
        const list = [msg({ ts: day1 }), msg({ ts: null }), msg({ ts: day2 })];
        expect(daySeparatorIndices(list)).toEqual([0, 2]);
    });

    it("groupByDay : 3 jours entrelacés, non datés sans déplacer le repère", () => {
        const entries = [
            msg({ id: "1", ts: day1 }),
            msg({ id: "2", ts: null }),
            msg({ id: "3", ts: day1 }),
            msg({ id: "4", ts: day2 }),
            msg({ id: "5", ts: NaN }),
            msg({ id: "6", ts: day3 }),
            msg({ id: "7", ts: 0 }),
        ];
        const groups = groupByDay(entries);
        expect(groups.map((g) => g.key)).toEqual([dayKey(day1), dayKey(day2), dayKey(day3)]);
        expect(groups.map((g) => g.entries.length)).toEqual([3, 2, 2]);
        expect(groups[0].entries.map((m) => m.id)).toEqual(["1", "2", "3"]);
    });

    it("groupByDay : les non datés d'ouverture forment un groupe key:null", () => {
        const entries = [msg({ id: "u", ts: null }), msg({ id: "d", ts: day1 })];
        const groups = groupByDay(entries);
        expect(groups.map((g) => g.key)).toEqual([null, dayKey(day1)]);
        expect(groups[0].entries.map((m) => m.id)).toEqual(["u"]);
    });

    it("groupByDay : getTs injectable, aucune mutation", () => {
        const entries = [{ at: day1 }, { at: day2 }];
        const groups = groupByDay(entries, { getTs: (e) => e.at });
        expect(groups).toHaveLength(2);
        expect(entries).toHaveLength(2);
    });

    it("formatDayLabel : date complète capitalisée, en-US par défaut", () => {
        expect(formatDayLabel(new Date(2024, 1, 4).getTime())).toBe("Sunday 4 February 2024");
        expect(formatDayLabel(new Date(2024, 1, 4).getTime(), { locale: "fr-FR" }))
            .toBe("Dimanche 4 Février 2024");
        expect(formatDayLabel(0)).toBe("");
        expect(formatDayLabel(NaN)).toBe("");
        expect(formatDayLabel(null)).toBe("");
    });
});

describe("reduceMessages", () => {
    const events = [
        { type: "append", message: { id: "m1", clientMsgId: "c1", role: "user", blocks: [{ kind: "text", text: "salut" }] } },
        { type: "append", message: { id: "m2", role: "assistant", blocks: [{ kind: "text", text: "" }], streaming: true } },
        { type: "delta", id: "m2", text: "Bon" },
        { type: "delta", id: "m2", text: "jour" },
        { type: "seal", id: "m2" },
    ];

    it("append → delta → seal produit le message attendu", () => {
        const list = reduceMessages(events);
        expect(list).toHaveLength(2);
        expect(list[1].blocks).toEqual([{ kind: "text", text: "Bonjour" }]);
        expect(list[1].streaming).toBe(false);
        expect(list[0].blocks[0].text).toBe("salut");
    });

    it("rejoue la même suite depuis le même état initial = même état", () => {
        const a = reduceMessages(events);
        const b = reduceMessages(events);
        expect(JSON.parse(JSON.stringify(b))).toEqual(JSON.parse(JSON.stringify(a)));
        expect(a).toHaveLength(2);
        expect(a[0].id).toBe("m1"); // identifiants stables : aucun id régénéré
    });

    it("ignore un delta orphelin (aucune bulle sans message)", () => {
        const list = reduceMessages([
            { type: "delta", id: "absent", text: "orphelin" },
            { type: "delta", text: "sans cible" },
        ]);
        expect(list).toEqual([]);
    });

    it("delta par clientMsgId, remove, event inconnu ignoré", () => {
        const list = reduceMessages([
            { type: "append", message: { id: "m1", clientMsgId: "c1", role: "assistant", blocks: [{ kind: "text", text: "a" }], streaming: true } },
            { type: "delta", clientMsgId: "c1", text: "b" },
            { type: "event-inconnu", id: "m1" },
            null,
            "pas un événement",
            { type: "remove", id: "m-inconnu" },
        ]);
        expect(list).toHaveLength(1);
        expect(list[0].blocks[0].text).toBe("ab");
        expect(reduceMessages([{ type: "remove", id: "m1" }], { initial: list })).toEqual([]);
    });

    it("respecte le kind visé par les deltas", () => {
        const list = reduceMessages([
            { type: "append", message: { id: "m1", role: "assistant", blocks: [{ kind: "thinking", text: "hmm" }], streaming: true } },
            { type: "delta", id: "m1", text: "…" },
        ], { blockKind: "thinking" });
        expect(list[0].blocks).toEqual([{ kind: "thinking", text: "hmm…" }]);
    });

    it("ne produit AUCUN message non rendable (sauf streaming en cours)", () => {
        const list = reduceMessages([
            { type: "append", message: { id: "vide", role: "assistant", blocks: [] } },
            { type: "append", message: { id: "blanc", role: "assistant", blocks: [{ kind: "text", text: "  " }] } },
            { type: "append", message: { role: "assistant", blocks: [] } }, // sans id + vide
            { type: "append", message: { id: "stream", role: "assistant", blocks: [], streaming: true } },
            { type: "append", message: { role: 42 } }, // sans locuteur : ignoré
        ]);
        expect(list.map((m) => m.id)).toEqual(["stream"]);
    });

    it("ne mute ni l'état initial ni les messages fournis", () => {
        const initial = [msg({ id: "m1", blocks: [{ kind: "text", text: "a" }], streaming: true })];
        const snapshot = JSON.parse(JSON.stringify(initial));
        const out = reduceMessages([{ type: "delta", id: "m1", text: "b" }], { initial });
        expect(JSON.parse(JSON.stringify(initial))).toEqual(snapshot);
        expect(out[0]).not.toBe(initial[0]);
        expect(out[0].blocks[0].text).toBe("ab");
    });

    it("seal sans id ferme le DERNIER message en streaming", () => {
        const list = reduceMessages([
            { type: "append", message: { id: "a", role: "assistant", blocks: [{ kind: "text", text: "1" }], streaming: true } },
            { type: "append", message: { id: "b", role: "assistant", blocks: [{ kind: "text", text: "2" }], streaming: true } },
            { type: "seal" },
        ]);
        expect(list.map((m) => m.streaming)).toEqual([true, false]);
    });
});
