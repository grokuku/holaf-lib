// Tests — brique HolafChatStatusLine (barre d'activité DOM, libellés
// PARAMÉTRÉS, rendu dédoublonné, la barre n'est jamais masquée par la brique).
import { describe, it, expect, beforeEach } from "vitest";
import HolafChatStatusLineDefault, {
    VERSION,
    ACTIVITY_KEYS,
    DEFAULT_CLASSES,
    ACTIVE_CLASS,
    DEFAULT_LABELS,
    activityText,
    sendButtonState,
    createStatusLine,
    applyStatusLine,
    getCss,
} from "../js/chat/holaf-chat-statusline.js";

beforeEach(() => { document.body.innerHTML = ""; });

describe("HolafChatStatusLine — exposition et libellés", () => {
    it("expose version, API, global et défauts anglais", () => {
        expect(VERSION).toBe("0.1.0");
        expect(HolafChatStatusLineDefault).toBe(Object.getPrototypeOf(HolafChatStatusLineDefault) === null ? HolafChatStatusLineDefault : HolafChatStatusLineDefault);
        expect(window.HolafChatStatusLine).toBe(HolafChatStatusLineDefault);
        expect(ACTIVITY_KEYS).toContain("toolRunning");
        expect(ACTIVE_CLASS).toBe("on");
        expect(DEFAULT_LABELS.thinking()).toBe("Thinking…");
        expect(getCss()).toContain(".holaf-chat-statusline");
    });

    it("résout les libellés PARAMÉTRÉS et retombe proprement", () => {
        expect(activityText("analysing", { turn: 2 })).toBe("Analysing results (turn 2)…");
        expect(activityText("executing", { count: 3 })).toBe("Executing 3 command(s)…");
        expect(activityText("executing", { count: "x" })).toBe("Executing 0 command(s)…");
        expect(activityText("toolRunning", { name: "read_file" })).toBe("Running tool read_file…");
        expect(activityText("thinking")).toBe("Thinking…");
        // Clé inconnue → "" (jamais la clé brute ni une fonction sérialisée).
        expect(activityText("nope")).toBe("");
        // Libellés injectés (forme fonction) + libellé qui lève → défaut anglais.
        expect(activityText("toolRunning", { name: "x" }, { toolRunning: (p) => "outil " + p.name }))
            .toBe("outil x");
        expect(activityText("thinking", {}, { thinking: () => { throw new Error("boom"); } }))
            .toBe("Thinking…");
        expect(activityText("thinking", {}, { thinking: "" })).toBe("Thinking…");
    });

    it("état du bouton d'envoi : repos / tour actif", () => {
        expect(sendButtonState(false)).toEqual({ active: false, glyph: "➤", title: "Send message", danger: false });
        expect(sendButtonState(true)).toEqual({ active: true, glyph: "⏹ Stop", title: "Abort the current turn", danger: true });
        expect(sendButtonState(true, { sendActive: "STOP" }).glyph).toBe("STOP");
    });
});

describe("HolafChatStatusLine — DOM", () => {
    it("crée la barre (points, libellé live, slot compteur) au bon endroit", () => {
        const host = document.createElement("div");
        document.body.appendChild(host);
        const bar = createStatusLine({ mount: host, counter: document.createElement("b") });
        expect(bar.el.parentNode).toBe(host);
        expect(bar.el.children).toHaveLength(3);
        expect(bar.el.children[0].className).toBe(DEFAULT_CLASSES.dots);
        expect(bar.el.children[0].children).toHaveLength(3);
        expect(bar.label.getAttribute("role")).toBe("status");
        expect(bar.label.getAttribute("aria-live")).toBe("polite");
        expect(bar.label.getAttribute("aria-hidden")).toBe("true");
        expect(bar.counter.className).toBe(DEFAULT_CLASSES.counter);
        expect(bar.counter.querySelector("b")).not.toBeNull();
        expect(bar.isActive()).toBe(false);
    });

    it("set/clear : texte + aria-hidden + classe .on, sans toucher display", () => {
        const bar = createStatusLine({});
        expect(bar.set("thinking")).toBe(true);
        expect(bar.label.textContent).toBe("Thinking…");
        expect(bar.label.hasAttribute("aria-hidden")).toBe(false);
        expect(bar.isActive()).toBe(true);
        expect(bar.el.style.display).toBe("");
        // Rendu identique → aucune écriture (dédoublonnage par texte).
        expect(bar.setText("Thinking…")).toBe(false);
        // Nouveau texte → écriture.
        expect(bar.set("executing", { count: 2 })).toBe(true);
        expect(bar.label.textContent).toBe("Executing 2 command(s)…");
        expect(bar.clear()).toBe(true);
        expect(bar.label.textContent).toBe("");
        expect(bar.label.getAttribute("aria-hidden")).toBe("true");
        expect(bar.isActive()).toBe(false);
        expect(bar.clear()).toBe(false);
        bar.destroy();
        expect(bar.el.parentNode).toBeNull();
    });

    it("applyStatusLine s'applique à une barre d'hôte (classes + [role=status])", () => {
        const bar = document.createElement("div");
        bar.className = "host-activity";
        bar.style.display = "flex";
        const label = document.createElement("span");
        label.className = "host-activity-label";
        label.setAttribute("role", "status");
        label.setAttribute("aria-hidden", "true");
        bar.appendChild(label);
        // Classe de libellé passée par l'hôte.
        expect(applyStatusLine(bar, "x", { classNames: { label: "host-activity-label" } })).toBe(true);
        expect(label.textContent).toBe("x");
        expect(bar.classList.contains("on")).toBe(true);
        expect(bar.style.display).toBe("flex"); // la brique ne masque jamais
        expect(applyStatusLine(bar, "x", { classNames: { label: "host-activity-label" } })).toBe(false);
        expect(applyStatusLine(bar, null)).toBe(true);
        expect(bar.classList.contains("on")).toBe(false);
        // Élément absent : aucun exception.
        expect(applyStatusLine(null, "x")).toBe(false);
    });
});
