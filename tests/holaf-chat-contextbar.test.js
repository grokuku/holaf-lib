// Tests — brique HolafChatContextBar (fenêtre de contexte : description pure,
// libellés injectés, barre DOM optionnelle).
import { describe, it, expect } from "vitest";
import HolafChatContextBarDefault, {
    VERSION,
    HolafChatContextBar,
    CONTEXT_SOURCES,
    CONTEXT_WARN_RATIO,
    CONTEXT_DANGER_RATIO,
    CONTEXT_COLORS,
    DEFAULT_LABELS,
    normalizeContextSource,
    hasContextLength,
    formatContextCount,
    formatContextBar,
    contextBarColor,
    contextBarText,
    applyContextBar,
    contextBadgeSlot,
    contextBadgeText,
    contextBadgeTitleText,
    contextSummaryText,
    contextDetectStatusText,
    mergeLabels,
} from "../js/chat/holaf-chat-contextbar.js";

describe("HolafChatContextBar — exposition", () => {
    it("expose version, constantes, API et global", () => {
        expect(VERSION).toBe("0.1.0");
        expect(HolafChatContextBar.VERSION).toBe("0.1.0");
        expect(HolafChatContextBarDefault).toBe(HolafChatContextBar);
        expect(window.HolafChatContextBar).toBe(HolafChatContextBar);
        expect(CONTEXT_SOURCES).toEqual(["manual", "auto", "family", "unknown"]);
        expect(CONTEXT_WARN_RATIO).toBe(0.5);
        expect(CONTEXT_DANGER_RATIO).toBe(0.75);
        expect(CONTEXT_COLORS).toEqual({ neutral: "#555", warn: "#facc15", danger: "#f87171" });
        // Défauts ANGLAIS : aucune clé i18n dans la brique.
        expect(DEFAULT_LABELS.bar({ tokens: 10, max: "?" })).toBe("~10 tokens | ? max");
        expect(typeof DEFAULT_LABELS.unknownTitle).toBe("string");
        expect(DEFAULT_LABELS.summary.auto({ value: "8 000" })).toBe("8 000 tokens (detected)");
    });
});

describe("HolafChatContextBar — normalisation", () => {
    it("normalizeContextSource : reconnues seulement, le reste → unknown", () => {
        expect(normalizeContextSource("manual")).toBe("manual");
        expect(normalizeContextSource("AUTO")).toBe("auto");
        expect(normalizeContextSource(" family ")).toBe("family");
        expect(normalizeContextSource("unknown")).toBe("unknown");
        expect(normalizeContextSource(null)).toBe("unknown");
        expect(normalizeContextSource(undefined)).toBe("unknown");
        expect(normalizeContextSource("garbage")).toBe("unknown");
        expect(normalizeContextSource(42)).toBe("unknown");
    });

    it("hasContextLength : seuls les entiers > 0 sont exploitables", () => {
        expect(hasContextLength(64000)).toBe(true);
        expect(hasContextLength("64000")).toBe(true);
        expect(hasContextLength(0)).toBe(false);
        expect(hasContextLength(-1)).toBe(false);
        expect(hasContextLength("")).toBe(false);
        expect(hasContextLength(null)).toBe(false);
        expect(hasContextLength(undefined)).toBe(false);
        expect(hasContextLength("abc")).toBe(false);
        expect(hasContextLength(NaN)).toBe(false);
        expect(hasContextLength(Infinity)).toBe(false);
    });

    it("formatContextCount : séparateur d'espace, déterministe", () => {
        expect(formatContextCount(64000)).toBe("64 000");
        expect(formatContextCount(4096)).toBe("4 096");
        expect(formatContextCount(500)).toBe("500");
        expect(formatContextCount("64000")).toBe("64 000");
        expect(formatContextCount(-12345)).toBe("-12 345");
        expect(formatContextCount("abc")).toBe("");
        expect(formatContextCount(null)).toBe("0");
    });
});

describe("HolafChatContextBar — description honnête", () => {
    it("valeur connue (auto) : ni estimée ni inconnue, ratio calculé", () => {
        const d = formatContextBar(1000, 64000, "auto");
        expect(d).toMatchObject({
            tokens: 1000, max: 64000, source: "auto",
            known: true, estimated: false, unknown: false,
        });
        expect(d.ratio).toBeCloseTo(1000 / 64000, 10);
    });

    it("source family → estimation (préfixe ≈ dans le texte)", () => {
        const f = formatContextBar(1000, 64000, "family");
        expect(f.estimated).toBe(true);
        expect(f.unknown).toBe(false);
        expect(contextBarText(f)).toBe("~1000 tokens | ≈ 64 000 max");
    });

    it("contexte inconnu / null : « ? max » et AUCUN nombre inventé", () => {
        for (const bogus of [null, undefined, "", "0", 0, "abc"]) {
            const u = formatContextBar(1000, bogus, "auto");
            expect(u.unknown).toBe(true);
            expect(u.max).toBe(null);
            expect(u.ratio).toBe(null);
            expect(u.source).toBe("unknown");
            const text = contextBarText(u);
            expect(text).toBe("~1000 tokens | ? max");
            expect(text).not.toContain("4096");
            expect(text).not.toContain("undefined");
        }
    });

    it("une vraie valeur 4096 reste affichée (seul le repli inventé est banni)", () => {
        expect(contextBarText(formatContextBar(100, 4096, "manual"))).toContain("4 096");
    });

    it("estimation famille : source inconnue → unknown, jamais assimilée", () => {
        expect(formatContextBar(10, 4096, "garbage").source).toBe("unknown");
        expect(formatContextBar(10, 4096, "garbage").unknown).toBe(false);
        expect(contextSummaryText(4096, "garbage")).toBe("4 096 tokens (? source)");
    });

    it("tokens : arrondis, jamais négatifs, jamais NaN", () => {
        expect(formatContextBar(12.6, 100, "auto").tokens).toBe(13);
        expect(formatContextBar(-5, 100, "auto").tokens).toBe(0);
        expect(formatContextBar("abc", 100, "auto").tokens).toBe(0);
        expect(formatContextBar(undefined, 100, "auto").tokens).toBe(0);
    });
});

describe("HolafChatContextBar — seuils de couleur", () => {
    it("rouge > 75 %, jaune > 50 %, neutre en dessous", () => {
        expect(contextBarColor(0.9)).toBe("#f87171");
        expect(contextBarColor(0.76)).toBe("#f87171");
        expect(contextBarColor(0.75)).toBe("#facc15");
        expect(contextBarColor(0.6)).toBe("#facc15");
        expect(contextBarColor(0.5)).toBe("#555");
        expect(contextBarColor(0.1)).toBe("#555");
        expect(contextBarColor(0)).toBe("#555");
    });

    it("ratio incalculable → neutre (jamais d'alerte inventée)", () => {
        expect(contextBarColor(null)).toBe("#555");
        expect(contextBarColor(undefined)).toBe("#555");
        expect(contextBarColor(NaN)).toBe("#555");
        // Une CHAÎNE n'est pas un ratio : on ne devine pas (strict, comme la source).
        expect(contextBarColor("0.9")).toBe("#555");
        expect(contextBarColor("abc")).toBe("#555");
    });

    it("couleurs injectables", () => {
        expect(contextBarColor(0.9, { danger: "#f00" })).toBe("#f00");
        expect(contextBarColor(0.6, { warn: "#ff0" })).toBe("#ff0");
        expect(contextBarColor(0.1, { neutral: "#000" })).toBe("#000");
    });

    it("une estimation famille reste colorée selon son ratio", () => {
        expect(contextBarColor(formatContextBar(90, 100, "family").ratio)).toBe("#f87171");
        expect(contextBarColor(formatContextBar(20, 100, "family").ratio)).toBe("#555");
    });
});

describe("HolafChatContextBar — libellés injectés", () => {
    const labels = {
        bar: (p) => `~{tokens} tokens | {max} max`.replace("{tokens}", p.tokens).replace("{max}", p.max),
        unknownTitle: () => "contexte inconnu",
        estimatedTitle: () => "estimation",
        badge: { manual: "manuel", auto: "détecté", family: "estimé", unknown: "?" },
        badgeTitle: { manual: "t-manuel", auto: "t-détecté", family: "t-estimé", unknown: "t-inconnu" },
        summary: {
            manual: (p) => `${p.value} tokens (manuel)`,
            auto: (p) => `${p.value} tokens (détecté)`,
            family: (p) => `≈ ${p.value} tokens (estimation)`,
            unknown: () => "? contexte inconnu",
            unknownSource: (p) => `${p.value} tokens (? source)`,
        },
        detectStatus: {
            unauthorized: "401", unreachable: "injoignable",
            not_found: "absent", blocked: "bloqué", failed: "échec",
        },
    };

    it("barre : texte et infobulle traduits", () => {
        expect(contextBarText(formatContextBar(1000, 64000, "auto"), labels))
            .toBe("~1000 tokens | 64 000 max");
        expect(contextBarText(formatContextBar(1000, 64000, "family"), labels))
            .toBe("~1000 tokens | ≈ 64 000 max");
        expect(contextBarText(formatContextBar(1000, null, null), labels))
            .toBe("~1000 tokens | ? max");
    });

    it("badges et résumés traduits par slot de source", () => {
        expect(contextBadgeSlot("AUTO")).toBe("auto");
        expect(contextBadgeText("manual", labels)).toBe("manuel");
        expect(contextBadgeText("nope", labels)).toBe("?");
        expect(contextBadgeTitleText("family", labels)).toBe("t-estimé");
        expect(contextBadgeTitleText(undefined, labels)).toBe("t-inconnu");
        expect(contextSummaryText(64000, "manual", labels)).toBe("64 000 tokens (manuel)");
        expect(contextSummaryText(64000, "auto", labels)).toBe("64 000 tokens (détecté)");
        expect(contextSummaryText(64000, "family", labels)).toBe("≈ 64 000 tokens (estimation)");
        expect(contextSummaryText(null, null, labels)).toBe("? contexte inconnu");
        expect(contextSummaryText(64000, "", labels)).toBe("64 000 tokens (? source)");
    });

    it("messages d'échec de détection par status, null pour un succès", () => {
        expect(contextDetectStatusText("unauthorized", labels)).toBe("401");
        expect(contextDetectStatusText("UNREACHABLE", labels)).toBe("injoignable");
        expect(contextDetectStatusText("not_found", labels)).toBe("absent");
        expect(contextDetectStatusText("blocked", labels)).toBe("bloqué");
        expect(contextDetectStatusText("weird", labels)).toBe("échec");
        expect(contextDetectStatusText("", labels)).toBe("échec");
        expect(contextDetectStatusText("ok", labels)).toBe(null);
        // Défauts anglais quand l'hôte ne fournit rien.
        expect(contextDetectStatusText("unauthorized")).toMatch(/credentials/);
    });

    it("un libellé absent ou cassé retombe sur le défaut anglais", () => {
        expect(contextBarText(formatContextBar(5, 100, "auto"), {})).toBe("~5 tokens | 100 max");
        expect(contextBadgeText("auto", { badge: {} })).toBe("detected");
        const L = mergeLabels({ summary: { unknown: () => { throw new Error("boom"); } } });
        expect(typeof L.summary.unknown).toBe("function");
        expect(contextSummaryText(null, null, { summary: { unknown: () => { throw new Error("boom"); } } }))
            .toBe("? context unknown");
    });
});

describe("HolafChatContextBar — barre DOM", () => {
    it("applyContextBar écrit texte, couleur, infobulle et curseur", () => {
        const el = document.createElement("div");
        const info = formatContextBar(900, 1000, "auto");
        expect(applyContextBar(el, info)).toBe(true);
        expect(el.textContent).toBe("~900 tokens | 1 000 max");
        expect(el.style.color).toBe("rgb(248, 113, 113)"); // #f87171 à 90 %
        expect(el.title).toBe(""); // contexte détecté : aucune infobulle
        expect(el.style.cursor).toBe("default");
    });

    it("contexte inconnu : texte « ? max », infobulle explicite, curseur actif", () => {
        const el = document.createElement("div");
        applyContextBar(el, formatContextBar(10, null, null));
        expect(el.textContent).toBe("~10 tokens | ? max");
        expect(el.style.color).toBe("rgb(85, 85, 85)"); // #555
        expect(el.title).toMatch(/unknown/i);
        expect(el.style.cursor).toBe("pointer");
    });

    it("estimation : infobulle d'estimation et curseur actif", () => {
        const el = document.createElement("div");
        applyContextBar(el, formatContextBar(10, 4096, "family"), {
            estimatedTitle: () => "estimé !",
        });
        expect(el.textContent).toBe("~10 tokens | ≈ 4 096 max");
        expect(el.title).toBe("estimé !");
        expect(el.style.cursor).toBe("pointer");
    });

    it("élément absent : aucun rendu, aucune exception", () => {
        expect(applyContextBar(null, formatContextBar(1, 2, "auto"))).toBe(false);
        expect(applyContextBar(undefined, {})).toBe(false);
        expect(applyContextBar({}, {})).toBe(false); // pas de `.style`
    });
});
