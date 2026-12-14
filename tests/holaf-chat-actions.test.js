// Tests — brique HolafChatActions (cœur PUR des actions par message, réactions
// et placement de menu repris de Yuki, barre DOM discrète + menu ancré,
// navigation clavier, copie du message).
import { describe, it, expect, beforeEach, vi } from "vitest";
import HolafChatActionsDefault, {
    VERSION,
    ACTION_ORDER,
    REASONS,
    DEFAULT_LABELS,
    MENU_MARGIN_PX,
    REACTIONS,
    REACTION_GROUPS,
    availableActions,
    enabledActionIds,
    hasError,
    isActionEnabled,
    mergeLabels,
    menuPlacement,
    messageId,
    messageText,
    normalizeRole,
    reactionById,
    reasonText,
    copyMessage,
    createMessageActions,
    resolveClassNames,
    getCss,
    ensureCss,
    configure,
} from "../js/chat/holaf-chat-actions.js";

beforeEach(() => { document.body.innerHTML = ""; });

describe("HolafChatActions — exposition", () => {
    it("version, global, catalogue de réactions et libellés anglais", () => {
        expect(VERSION).toBe("0.1.0");
        expect(window.HolafChatActions).toBe(HolafChatActionsDefault);
        expect(DEFAULT_LABELS.copy).toBe("Copy");
        expect(DEFAULT_LABELS.quote).toBe("Quote");
        expect(DEFAULT_LABELS.retry).toBe("Retry");
        expect(DEFAULT_LABELS.react).toBe("React");
        expect(getCss()).toContain(".holaf-chat-actions");
        expect(MENU_MARGIN_PX).toBe(8);
    });

    it("catalogue de réactions : identifiants et libellés de Yuki, sections cohérentes", () => {
        expect(REACTIONS.length).toBe(15);
        expect(REACTION_GROUPS.map((g) => g.id)).toEqual(["judgement", "emotion", "mood", "gratitude"]);
        expect(reactionById("utile")).toEqual(expect.objectContaining({ emoji: "👍", label: "Utile", group: "judgement" }));
        expect(reactionById("merci").emoji).toBe("❤️");
        expect(reactionById("inconnu")).toBeUndefined();
        expect(reactionById(42)).toBeUndefined();
        // Chaque réaction appartient à une section déclarée.
        for (const def of REACTIONS) {
            expect(REACTION_GROUPS.some((g) => g.id === def.group)).toBe(true);
        }
        // Libellés : un défaut n'est jamais écrasé par une valeur vide.
        expect(mergeLabels({ copy: "" }).copy).toBe("Copy");
        expect(mergeLabels({ copy: "Copier" }).copy).toBe("Copier");
        expect(mergeLabels({ reason: { no_id: "Message inconnu" } }).reason.no_id).toBe("Message inconnu");
        expect(mergeLabels({ reason: { no_id: "Message inconnu" } }).reason.turn_active)
            .toBe(DEFAULT_LABELS.reason.turn_active);
    });
});

describe("HolafChatActions — modèles de message", () => {
    it("normalise les rôles connus et refuse l'inconnu", () => {
        expect(normalizeRole({ role: "user" })).toBe("user");
        expect(normalizeRole({ role: "Human" })).toBe("user");
        expect(normalizeRole({ role: "ASSISTANT" })).toBe("assistant");
        expect(normalizeRole({ role: "blobby" })).toBe("assistant");
        expect(normalizeRole({ role: "system" })).toBe("system");
        expect(normalizeRole({ role: "tool" })).toBe("");
        expect(normalizeRole(null)).toBe("");
    });

    it("extrait le texte plat (texte, content, parties) et l'identifiant stable", () => {
        expect(messageText("bonjour")).toBe("bonjour");
        expect(messageText({ text: "salut" })).toBe("salut");
        expect(messageText({ content: "contenu" })).toBe("contenu");
        expect(messageText({ content: [{ type: "text", text: "a" }, { type: "image_url", image_url: { url: "data:image/png;base64,AA" } }] }))
            .toBe("a");
        expect(messageText({ parts: [{ text: "a" }, { text: "b" }] })).toBe("a\n\nb");
        expect(messageText({})).toBe("");
        expect(messageText(null)).toBe("");
        expect(messageId({ id: "m1" })).toBe("m1");
        expect(messageId({ id: 7 })).toBe("7");
        expect(messageId({ entryId: "e1" })).toBe("e1");
        expect(messageId({})).toBe("");
        expect(hasError({ error: "boom" })).toBe(true);
        expect(hasError({ status: "error" })).toBe(true);
        expect(hasError({ text: "ok" })).toBe(false);
    });
});

describe("HolafChatActions — availableActions (rôles, tour actif, erreur, id)", () => {
    it("rôle system ou inconnu : AUCUNE action", () => {
        expect(availableActions({ role: "system", text: "ligne d'état", id: "s1" })).toEqual([]);
        expect(availableActions({ role: "tool", text: "x", id: "t1" })).toEqual([]);
        expect(availableActions({ text: "sans rôle", id: "x" })).toEqual([]);
    });

    it("message utilisateur : copier, citer, réessayer (pas de réaction)", () => {
        const list = availableActions({ role: "user", text: "ma question", id: "u1" });
        expect(list.map((a) => a.id)).toEqual(["copy", "quote", "retry"]);
        expect(enabledActionIds(list)).toEqual(["copy", "quote", "retry"]);
    });

    it("message assistant : copier, citer, réessayer, réagir — dans cet ordre", () => {
        const list = availableActions({ role: "assistant", text: "ma réponse", id: "a1" });
        expect(list.map((a) => a.id)).toEqual(["copy", "quote", "retry", "react"]);
        expect(list.every((a) => a.enabled && a.reason === null)).toBe(true);
    });

    it("sans texte : copier et citer disparaissent, le reste reste", () => {
        const list = availableActions({ role: "assistant", text: "   ", id: "a1" });
        expect(list.map((a) => a.id)).toEqual(["retry", "react"]);
        expect(availableActions({ role: "assistant", id: "a1", error: "boom" }).map((a) => a.id))
            .toEqual(["retry", "react"]);
    });

    it("tour ACTIF : réessayer et réagir désactivés, avec leur raison", () => {
        const list = availableActions({ role: "assistant", text: "en cours", id: "a1" }, { turnActive: true });
        expect(isActionEnabled(list, "copy")).toBe(true);
        expect(isActionEnabled(list, "quote")).toBe(true);
        expect(isActionEnabled(list, "retry")).toBe(false);
        expect(isActionEnabled(list, "react")).toBe(false);
        expect(list.find((a) => a.id === "retry").reason).toBe(REASONS.TURN_ACTIVE);
        expect(reasonText(REASONS.TURN_ACTIVE)).toBe("A turn is running");
        expect(reasonText(REASONS.TURN_ACTIVE, { reason: { turn_active: "Tour en cours" } })).toBe("Tour en cours");
        // Une raison inconnue n'est jamais avalée en silence.
        expect(reasonText("autre", { reason: {} })).toBe("autre");
    });

    it("sans identifiant stable : réessayer et réagir désactivés (no_id)", () => {
        const list = availableActions({ role: "assistant", text: "réponse" });
        expect(list.map((a) => a.id)).toEqual(["copy", "quote", "retry", "react"]);
        expect(isActionEnabled(list, "retry")).toBe(false);
        expect(list.find((a) => a.id === "react").reason).toBe(REASONS.NO_ID);
        // L'utilisateur non identifié garde copier/citer : ils ne dépendent que du texte.
        expect(isActionEnabled(availableActions({ role: "user", text: "q" }), "copy")).toBe(true);
    });

    it("message en ERREUR : réessayer passe en TÊTE et reste possible", () => {
        const list = availableActions({ role: "assistant", text: "oups", id: "a1", error: "500" });
        expect(list.map((a) => a.id)).toEqual(["retry", "copy", "quote", "react"]);
        expect(isActionEnabled(list, "retry")).toBe(true);
        // Erreur sur un rôle sans retry habituel : retry est tout de même proposé.
        const errUser = availableActions({ role: "user", text: "q", id: "u1", error: "x" }, { retryRoles: ["assistant"] });
        expect(isActionEnabled(errUser, "retry")).toBe(true);
    });

    it("options de l'hôte : retrait des actions non voulues", () => {
        const base = { role: "assistant", text: "r", id: "a1" };
        expect(availableActions(base, { allowRetry: false }).map((a) => a.id)).toEqual(["copy", "quote", "react"]);
        expect(availableActions(base, { allowQuote: false }).map((a) => a.id)).toEqual(["copy", "retry", "react"]);
        expect(availableActions(base, { reactions: false }).map((a) => a.id)).toEqual(["copy", "quote", "retry"]);
        expect(availableActions(base, { retryRoles: ["user"] }).map((a) => a.id)).toEqual(["copy", "quote", "react"]);
        // Aucune action demandée : liste vide, jamais une exception.
        expect(availableActions(null)).toEqual([]);
        expect(availableActions(undefined, { turnActive: true })).toEqual([]);
        expect(ACTION_ORDER).toEqual(["copy", "quote", "retry", "react"]);
    });
});

describe("HolafChatActions — menuPlacement (cas bords)", () => {
    const viewport = { width: 1000, height: 800 };
    const size = { width: 200, height: 300 };

    it("place le menu SOUS le bouton quand il y a la place", () => {
        const placed = menuPlacement({ left: 700, top: 100, bottom: 120, right: 900 }, size, viewport);
        expect(placed).toEqual({ left: 700, top: 124, flippedUp: false });
    });

    it("bascule AU-DESSUS quand le bas de la fenêtre est trop proche", () => {
        const placed = menuPlacement({ left: 700, top: 700, bottom: 720, right: 900 }, size, viewport);
        expect(placed.flippedUp).toBe(true);
        expect(placed.top).toBe(700 - 300 - 4);
    });

    it("ramène dans la fenêtre en horizontal (bord droit et bord gauche)", () => {
        const right = menuPlacement({ left: 950, top: 10, bottom: 30, right: 990 }, size, viewport);
        expect(right.left).toBe(990 - 200); // bord droit du menu aligné sur le bouton
        const tooFar = menuPlacement({ left: 950, top: 10, bottom: 30, right: 1200 }, size, viewport);
        expect(tooFar.left).toBe(viewport.width - size.width - MENU_MARGIN_PX); // ramené dans la fenêtre
        const leftEdge = menuPlacement({ left: 0, top: 10, bottom: 30, right: 50 }, size, viewport);
        expect(leftEdge.left).toBe(MENU_MARGIN_PX);
        // Fenêtre plus étroite que le menu : on ne sort pas par la gauche.
        expect(menuPlacement({ left: 0, top: 0, bottom: 20, right: 10 }, { width: 900, height: 10 }, { width: 300, height: 300 }).left)
            .toBe(MENU_MARGIN_PX);
    });

    it("ni dessous ni dessus : choisit le côté qui a le plus de place", () => {
        // Menu plus haut que la place disponible de chaque côté.
        const placed = menuPlacement({ left: 100, top: 350, bottom: 370, right: 300 }, { width: 200, height: 500 }, viewport);
        // 418 px sous le bouton contre 342 au-dessus ⇒ on colle au bas de la fenêtre.
        expect(placed.top).toBe(viewport.height - 500 - MENU_MARGIN_PX);
        expect(placed.flippedUp).toBe(false);
        // Beaucoup plus de place au-dessus qu'en dessous ⇒ on colle en haut.
        const upper = menuPlacement({ left: 100, top: 500, bottom: 520, right: 300 }, { width: 200, height: 500 }, viewport);
        expect(upper.top).toBe(MENU_MARGIN_PX);
        expect(upper.flippedUp).toBe(false);
    });

    it("tolère des entrées absentes ou invalides", () => {
        expect(menuPlacement(null, null, null, 8)).toEqual({ left: 8, top: 8, flippedUp: false });
        expect(menuPlacement({ left: "x", top: "y" }, { width: "a" }, {}, 8)).toEqual({ left: 8, top: 8, flippedUp: false });
        expect(menuPlacement({}, {}, {}, 0)).toEqual({ left: 0, top: 0, flippedUp: false });
    });
});

describe("HolafChatActions — copie d'un message", () => {
    it("copie le texte plat via le presse-papiers fourni", async () => {
        const written = [];
        const clipboard = { writeText: (text) => { written.push(text); return Promise.resolve(); } };
        await expect(copyMessage({ text: "à copier" }, { clipboard })).resolves.toBe(true);
        await expect(copyMessage("chaîne brute", { clipboard })).resolves.toBe(true);
        await expect(copyMessage({ parts: [{ text: "a" }, { text: "b" }] }, { clipboard })).resolves.toBe(true);
        expect(written).toEqual(["à copier", "chaîne brute", "a\n\nb"]);
    });

    it("ne lève jamais : texte vide, presse-papiers absent ou en échec", async () => {
        await expect(copyMessage({ text: "" }, { clipboard: { writeText: () => Promise.resolve() } })).resolves.toBe(false);
        const failing = { writeText: () => Promise.reject(new Error("refusé")) };
        await expect(copyMessage({ text: "x" }, { clipboard: failing })).resolves.toBe(false);
        await expect(copyMessage({ text: "x" }, { clipboard: {} })).resolves.toBe(false);
    });
});

describe("HolafChatActions — barre DOM + menu", () => {
    const actions = () => availableActions({ role: "assistant", text: "ma réponse", id: "a1" });

    it("construit un bouton par action, libellés injectés, actions désactivées marquées", () => {
        const ctrl = createMessageActions({
            actions: availableActions({ role: "assistant", text: "r", id: "a1" }, { turnActive: true }),
            labels: { copy: "Copier", retry: "Réessayer" },
        });
        document.body.appendChild(ctrl.element);
        const buttons = [...ctrl.element.querySelectorAll("button[data-action]")];
        expect(buttons.map((b) => b.getAttribute("data-action"))).toEqual(["copy", "quote", "retry", "react"]);
        expect(buttons[0].textContent).toBe("Copier");
        expect(buttons[2].textContent).toBe("Réessayer");
        expect(buttons[2].disabled).toBe(true);
        expect(buttons[2].getAttribute("aria-disabled")).toBe("true");
        expect(buttons[2].title).toBe(DEFAULT_LABELS.reason.turn_active);
        expect(ctrl.element.getAttribute("role")).toBe("group");
        expect(ctrl.element.getAttribute("aria-label")).toBe(DEFAULT_LABELS.group);
        ctrl.destroy();
    });

    it("délègue citer / réessayer / réagir, et copie lui-même", async () => {
        const calls = [];
        const written = [];
        const ctrl = createMessageActions({
            actions: actions(),
            message: { role: "assistant", text: "ma réponse", id: "a1" },
            clipboard: { writeText: (t) => { written.push(t); return Promise.resolve(); } },
            onAction: (id, detail) => calls.push({ id, detail }),
        });
        document.body.appendChild(ctrl.element);
        const click = (id) => ctrl.element.querySelector(`button[data-action="${id}"]`).click();
        click("copy");
        await Promise.resolve();
        await Promise.resolve();
        expect(written).toEqual(["ma réponse"]);
        expect(calls[0]).toEqual({ id: "copy", detail: { copied: true } });
        click("quote");
        click("retry");
        expect(calls.filter((c) => c.id === "quote")).toEqual([{ id: "quote", detail: { text: "ma réponse" } }]);
        expect(calls.filter((c) => c.id === "retry")).toEqual([{ id: "retry", detail: { text: "ma réponse" } }]);
        ctrl.destroy();
    });

    it("un bouton désactivé n'émet rien", () => {
        const calls = [];
        const ctrl = createMessageActions({
            actions: availableActions({ role: "assistant", text: "r", id: "a1" }, { turnActive: true }),
            onAction: (id) => calls.push(id),
        });
        document.body.appendChild(ctrl.element);
        ctrl.element.querySelector('button[data-action="retry"]').click();
        expect(calls).toEqual([]);
        ctrl.destroy();
    });

    it("menu des réactions : ouvert à la demande, sections, choix et retrait délégués", () => {
        const calls = [];
        const ctrl = createMessageActions({ actions: actions(), onAction: (id, detail) => calls.push({ id, detail }) });
        document.body.appendChild(ctrl.element);
        expect(ctrl.getMenu()).toBe(null); // aucun nœud créé au chargement
        ctrl.element.querySelector('button[data-action="react"]').click();
        const menu = ctrl.getMenu();
        expect(menu).toBeTruthy();
        expect(menu.hidden).toBe(false);
        expect(ctrl.isOpen()).toBe(true);
        expect(menu.querySelectorAll('[role="menuitem"]').length).toBe(REACTIONS.length + 1);
        expect(menu.textContent).toContain("Jugement technique");
        expect(menu.textContent).toContain(DEFAULT_LABELS.removeReaction);
        expect(menu.querySelector('[data-reaction=""]').textContent).toBe(DEFAULT_LABELS.removeReaction);
        const anchor = ctrl.element.querySelector('button[data-action="react"]');
        expect(anchor.getAttribute("aria-expanded")).toBe("true");
        expect(anchor.getAttribute("aria-haspopup")).toBe("menu");
        // Position écrite (seule mutation CSSOM autorisée).
        expect(menu.style.left).toMatch(/px$/);
        expect(menu.getAttribute("data-flipped")).toMatch(/up|down/);

        menu.querySelector('[data-reaction="utile"]').click();
        expect(calls).toEqual([{ id: "react", detail: { reactionId: "utile", reaction: expect.objectContaining({ id: "utile" }) } }]);
        expect(ctrl.isOpen()).toBe(false);
        expect(anchor.getAttribute("aria-expanded")).toBe("false");

        ctrl.openMenu();
        menu.querySelector('[data-reaction=""]').click();
        expect(calls[1].detail).toEqual({ reactionId: null, reaction: null });
        ctrl.destroy();
        expect(document.body.querySelector(".holaf-chat-actions__menu")).toBe(null);
    });

    it("navigation clavier : flèches, Home/End, Échap qui rend le focus au bouton", () => {
        const ctrl = createMessageActions({ actions: actions() });
        document.body.appendChild(ctrl.element);
        const anchor = ctrl.element.querySelector('button[data-action="react"]');
        ctrl.openMenu();
        const menu = ctrl.getMenu();
        const items = [...menu.querySelectorAll('[role="menuitem"]')];
        expect(document.activeElement).toBe(items[0]);
        const key = (k) => menu.dispatchEvent(new window.KeyboardEvent("keydown", { key: k, bubbles: true }));
        key("ArrowDown");
        expect(document.activeElement).toBe(items[1]);
        key("End");
        expect(document.activeElement).toBe(items[items.length - 1]);
        key("ArrowDown");
        expect(document.activeElement).toBe(items[0]); // cyclique
        key("ArrowUp");
        expect(document.activeElement).toBe(items[items.length - 1]);
        key("Home");
        expect(document.activeElement).toBe(items[0]);
        key("Escape");
        expect(ctrl.isOpen()).toBe(false);
        expect(document.activeElement).toBe(anchor);
        ctrl.destroy();
    });

    it("catalogue injecté et réaction posée sont respectés", () => {
        const custom = [{ id: "ok", group: "g", emoji: "🆗", label: "OK", hint: "vu" }];
        const ctrl = createMessageActions({ actions: actions(), reactions: custom, reaction: "ok" });
        document.body.appendChild(ctrl.element);
        ctrl.openMenu();
        const menu = ctrl.getMenu();
        const items = [...menu.querySelectorAll('[data-reaction]')].filter((n) => n.getAttribute("data-reaction") !== "");
        expect(items.length).toBe(1);
        expect(items[0].textContent).toBe("🆗 OK");
        expect(items[0].getAttribute("aria-current")).toBe("true");
        ctrl.destroy();
    });

    it("setActions / setLabels / setMessage mettent la barre à jour sans changer de nœud", () => {
        const written = [];
        const ctrl = createMessageActions({
            actions: actions(),
            message: { text: "vieux" },
            clipboard: { writeText: (t) => { written.push(t); return Promise.resolve(); } },
        });
        document.body.appendChild(ctrl.element);
        const bar = ctrl.getElement();
        ctrl.setLabels({ copy: "Copier", group: "Actions du message" });
        expect(ctrl.getElement()).toBe(bar);
        expect(bar.getAttribute("aria-label")).toBe("Actions du message");
        expect(bar.querySelector('button[data-action="copy"]').textContent).toBe("Copier");
        ctrl.setActions([{ id: "copy", enabled: true }]);
        expect([...bar.querySelectorAll("button[data-action]")].length).toBe(1);
        ctrl.setMessage({ text: "nouveau" });
        bar.querySelector('button[data-action="copy"]').click();
        return Promise.resolve().then(() => Promise.resolve()).then(() => {
            expect(written).toEqual(["nouveau"]);
            ctrl.destroy();
            expect(bar.parentNode).toBe(null);
        });
    });

    it("CSS : scopé, injecté une seule fois, désactivable (`configure({injectStyles:false})`)", () => {
        const first = ensureCss(document);
        const second = ensureCss(document);
        expect(first).toBe(second);
        expect(document.querySelectorAll("#holaf-chat-actions-css").length).toBe(1);
        expect(resolveClassNames({ classNames: { bar: "x" } }).bar).toBe("x");
        expect(resolveClassNames({}).button).toBe("holaf-chat-actions__btn");
        expect(resolveClassNames({ classNames: { bar: "  " } }).bar).toBe("holaf-chat-actions");
        configure({ injectStyles: false });
        document.body.innerHTML = "";
        document.getElementById("holaf-chat-actions-css").remove();
        const ctrl = createMessageActions({ actions: actions() });
        expect(document.getElementById("holaf-chat-actions-css")).toBe(null);
        configure({ injectStyles: true });
        ctrl.destroy();
    });

    it("refuse un document inutilisable (jamais de plantage silencieux plus tard)", () => {
        expect(() => createMessageActions({ actions: [], document: {} })).toThrow(/document/);
    });
});
