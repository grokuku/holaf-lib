// Tests — brique HolafChatScroll (suivi du bas d'un fil + bouton « aller en bas »).
// Partie pure sans DOM ; partie DOM en jsdom (géométrie simulée à la main :
// jsdom ne calcule aucune mise en page).
import { describe, it, expect, vi } from "vitest";
import HolafChatScrollDefault, {
    VERSION,
    HolafChatScroll,
    SCROLL_BUTTON_SHOW_PX,
    BOTTOM_PROXIMITY_PX,
    USER_SCROLL_UP_PX,
    SCROLL_EVENT_KINDS,
    DEFAULT_LABELS,
    distanceFromMetrics,
    isNearBottom,
    shouldShowScrollButton,
    rectsIntersect,
    resolveScrollAction,
    measure,
    createScrollController,
    getCss,
    setStyleNonce,
    configure,
} from "../js/chat/holaf-chat-scroll.js";

/* ── Banc : conteneur défilant dont la géométrie est simulée ────────────── */

/**
 * Crée un conteneur défilant mesurable : `scrollHeight` = contenu,
 * `clientHeight` = viewport, `scrollTop` borné comme un vrai navigateur.
 * `geo` est MUTABLE : un test peut faire « grandir » le contenu (streaming).
 */
function makeScroller({ content = 1000, viewport = 300, width = 400 } = {}) {
    const el = document.createElement("div");
    const geo = { content, viewport, width };
    let top = 0;
    Object.defineProperty(el, "scrollHeight", { configurable: true, get: () => geo.content });
    Object.defineProperty(el, "clientHeight", { configurable: true, get: () => geo.viewport });
    Object.defineProperty(el, "clientWidth", { configurable: true, get: () => geo.width });
    Object.defineProperty(el, "scrollTop", {
        configurable: true,
        get: () => top,
        set: (v) => { top = Math.max(0, Math.min(Number(v) || 0, Math.max(0, geo.content - geo.viewport))); },
    });
    el.geo = geo;
    return el;
}

/**
 * Monte un contrôleur sur un scroller ancré dans un hôte positionné.
 * Par défaut le fil est DÉJÀ en bas (cas d'un chat qui vient d'afficher son
 * historique) : `atBottom: false` laisse le scroll à 0.
 */
function mount(opts = {}) {
    const host = document.createElement("div");
    const scroller = makeScroller(opts.geometry || {});
    if (opts.atBottom !== false) scr0(scroller);
    host.appendChild(scroller);
    document.body.appendChild(host);
    const visibleEvents = [];
    const controller = createScrollController({
        container: scroller,
        mount: host,
        onVisibilityChange: (v) => visibleEvents.push(v),
        smooth: false,
        ...opts.controller,
    });
    return { host, scroller, controller, visibleEvents };
}

/** Colle le scroller simulé en bas (état de départ réaliste). */
function scr0(el) {
    el.scrollTop = el.geo.content - el.geo.viewport;
    return el;
}

const scrollEvent = (el) => el.dispatchEvent(new Event("scroll", { bubbles: false }));

describe("HolafChatScroll — exposition", () => {
    it("expose version, seuils, API et global", () => {
        expect(VERSION).toBe("0.1.0");
        expect(HolafChatScroll.VERSION).toBe("0.1.0");
        expect(HolafChatScrollDefault).toBe(HolafChatScroll);
        expect(window.HolafChatScroll).toBe(HolafChatScroll);
        expect(SCROLL_BUTTON_SHOW_PX).toBe(80);
        expect(BOTTOM_PROXIMITY_PX).toBe(48);
        expect(USER_SCROLL_UP_PX).toBe(12);
        expect(SCROLL_EVENT_KINDS).toEqual(["scroll", "growth", "intent"]);
        expect(DEFAULT_LABELS.scrollToBottom).toBe("Scroll to bottom");
        for (const fn of [createScrollController, resolveScrollAction, measure, getCss]) {
            expect(typeof fn).toBe("function");
        }
    });

    it("getCss() est scopé et ne touche jamais :root", () => {
        const css = getCss();
        expect(css).toContain(".holaf-chat-scroll-btn");
        expect(css).toContain(".holaf-chat-scroll-anchor");
        expect(css).not.toContain(":root");
        expect(css).not.toMatch(/(^|\n)\s*button\s*\{/);
    });
});

describe("HolafChatScroll — décisions pures", () => {
    it("distanceFromMetrics borne à ≥ 0 et tolère les valeurs absentes", () => {
        expect(distanceFromMetrics({ scrollHeight: 1000, scrollTop: 600, clientHeight: 300 })).toBe(100);
        expect(distanceFromMetrics({ scrollHeight: 1000, scrollTop: 900, clientHeight: 300 })).toBe(0);
        expect(distanceFromMetrics({ scrollHeight: 200, scrollTop: 0, clientHeight: 400 })).toBe(0);
        expect(distanceFromMetrics({})).toBe(0);
        expect(distanceFromMetrics(null)).toBe(0);
        expect(distanceFromMetrics({ scrollHeight: "1000", scrollTop: "600", clientHeight: "300" })).toBe(100);
    });

    it("isNearBottom : seuil de proximité strict", () => {
        expect(isNearBottom(0)).toBe(true);
        expect(isNearBottom(47)).toBe(true);
        expect(isNearBottom(48)).toBe(false);
        expect(isNearBottom(120, 200)).toBe(true);
        expect(isNearBottom(-5)).toBe(true);
        expect(isNearBottom(undefined)).toBe(true);
    });

    it("shouldShowScrollButton : hystérésis entre apparition et ré-épinglage", () => {
        // Masqué : il faut dépasser le seuil d'apparition (80 px).
        expect(shouldShowScrollButton(false, 0, true)).toBe(false);
        expect(shouldShowScrollButton(false, 80, true)).toBe(false);
        expect(shouldShowScrollButton(false, 81, true)).toBe(true);
        // Visible : il ne disparaît que si le fil est ré-épinglé.
        expect(shouldShowScrollButton(true, 81, false)).toBe(true);
        expect(shouldShowScrollButton(true, 60, false)).toBe(true);
        expect(shouldShowScrollButton(true, 60, true)).toBe(false);
        // Seuil injectable (l'hôte peut régler sa sensibilité).
        expect(shouldShowScrollButton(false, 30, false, 20)).toBe(true);
    });

    it("rectsIntersect : chevauchement strict, rectangles nuls ignorés", () => {
        const a = { left: 0, right: 10, top: 0, bottom: 10 };
        expect(rectsIntersect(a, { left: 5, right: 15, top: 5, bottom: 15 })).toBe(true);
        expect(rectsIntersect(a, { left: 10, right: 20, top: 0, bottom: 10 })).toBe(false);
        expect(rectsIntersect(a, { left: 11, right: 20, top: 0, bottom: 10 })).toBe(false);
        expect(rectsIntersect(a, null)).toBe(false);
    });

    it("resolveScrollAction : growth ne décroche jamais", () => {
        const unpinned = resolveScrollAction(
            { distanceFromBottom: 500, scrollDelta: 0, wasPinned: false }, "growth");
        expect(unpinned.pinned).toBe(false);
        expect(unpinned.follow).toBe(false);
        expect(unpinned.showButton).toBe(true);
        expect(unpinned.clearUnread).toBe(false);

        const pinnedState = resolveScrollAction(
            { distanceFromBottom: 500, scrollDelta: 0, wasPinned: true }, "growth");
        expect(pinnedState.pinned).toBe(true);
        expect(pinnedState.follow).toBe(true); // la croissance suit, si épinglé
    });

    it("resolveScrollAction : le bas ré-épingle toujours", () => {
        const d = resolveScrollAction(
            { distanceFromBottom: 10, scrollDelta: -40, wasPinned: false }, "scroll");
        expect(d.pinned).toBe(true);
        expect(d.follow).toBe(false); // pas de croissance ⇒ on ne repositionne pas
        expect(d.showButton).toBe(false);
        expect(d.clearUnread).toBe(true);
    });

    it("resolveScrollAction : scroll ambigu conserve le pin, geste franc décroche", () => {
        // Delta vers le haut INFÉRIEUR au seuil : non imputable à un geste (ancrage
        // de scroll du navigateur, écriture programmatique) ⇒ on garde le pin.
        const ambiguous = resolveScrollAction(
            { distanceFromBottom: 400, scrollDelta: USER_SCROLL_UP_PX, wasPinned: true }, "scroll");
        expect(ambiguous.pinned).toBe(true);
        // Même delta mais geste EXPLICITE prouvé ⇒ décrochage.
        const explicit = resolveScrollAction(
            { distanceFromBottom: 400, scrollDelta: 4, wasPinned: true }, "intent");
        expect(explicit.pinned).toBe(false);
        // Geste franc vers le haut sur un scroll ordinaire ⇒ décrochage.
        const strong = resolveScrollAction(
            { distanceFromBottom: 400, scrollDelta: USER_SCROLL_UP_PX + 1, wasPinned: true }, "scroll");
        expect(strong.pinned).toBe(false);
        // Mouvement vers le BAS (delta négatif) sur un fil décroché ⇒ reste décroché.
        const down = resolveScrollAction(
            { distanceFromBottom: 400, scrollDelta: -30, wasPinned: false }, "scroll");
        expect(down.pinned).toBe(false);
        expect(down.showButton).toBe(true);
    });

    it("resolveScrollAction : seuils injectables", () => {
        const d = resolveScrollAction(
            { distanceFromBottom: 100, scrollDelta: 0, wasPinned: false },
            "scroll",
            { proximityPx: 200 },
        );
        expect(d.pinned).toBe(true); // 100 < 200 ⇒ considéré comme « en bas »
        const up = resolveScrollAction(
            { distanceFromBottom: 400, scrollDelta: 5, wasPinned: true },
            "scroll",
            { userScrollUpPx: 4 },
        );
        expect(up.pinned).toBe(false);
    });

    it("measure() lit un conteneur absent sans lever", () => {
        expect(measure(null)).toMatchObject({ usable: false, distanceFromBottom: 0 });
        const el = makeScroller({ content: 900, viewport: 300 });
        el.scrollTop = 500;
        expect(measure(el)).toMatchObject({
            scrollHeight: 900, scrollTop: 500, clientHeight: 300,
            distanceFromBottom: 100, usable: true,
        });
    });
});

describe("HolafChatScroll — contrôleur DOM", () => {
    it("démarre épinglé en bas, bouton masqué, feuille injectée une fois", () => {
        const { host, controller } = mount({ controller: { smooth: false } });
        const btn = controller.getButton();
        expect(btn).toBeTruthy();
        expect(btn.className).toBe("holaf-chat-scroll-btn");
        expect(btn.hidden).toBe(true);
        expect(btn.getAttribute("aria-label")).toBe("Scroll to bottom");
        expect(btn.title).toBe("Scroll to bottom");
        expect(host.contains(btn)).toBe(true);
        expect(controller.isPinned()).toBe(true);
        expect(controller.isVisible()).toBe(false);
        const sheets = [...document.querySelectorAll("#holaf-chat-scroll-style")];
        expect(sheets.length).toBe(1);
        expect(sheets[0].textContent).toBe(getCss());
        controller.destroy();
    });

    it("update() suit le bas tant que le fil est épinglé (croissance du contenu)", () => {
        const { scroller, controller } = mount({ controller: { smooth: false } });
        expect(controller.isPinned()).toBe(true);
        scroller.geo.content += 400; // le flux ajoute un bloc
        expect(controller.update()).toBe(true);
        expect(scroller.scrollTop).toBe(1100); // nouveau scrollHeight - clientHeight
        expect(controller.isVisible()).toBe(false);
        controller.destroy();
    });

    it("un mouvement ambigu du navigateur ne décroche pas le fil", () => {
        const { scroller, controller } = mount({ controller: { smooth: false } });
        // L'ancrage de scroll du navigateur décale de 8 px vers le haut : sous le
        // seuil de geste (12 px), sans intention explicite ⇒ le pin est conservé.
        scroller.scrollTop = scroller.geo.content - scroller.geo.viewport - 8;
        scroller.dispatchEvent(new Event("scroll"));
        expect(controller.isPinned()).toBe(true);
        expect(controller.isVisible()).toBe(false);
        controller.destroy();
    });

    it("un geste explicite décroche : update() ne ramène plus le fil, le bouton apparaît", () => {
        const { scroller, controller, visibleEvents } = mount({ controller: { smooth: false } });
        scroller.dispatchEvent(new Event("wheel"));
        scroller.scrollTop = 500; // geste vers le haut : distance = 200
        scroller.dispatchEvent(new Event("scroll"));
        expect(controller.isPinned()).toBe(false);
        expect(controller.isVisible()).toBe(true);
        expect(controller.getButton().hidden).toBe(false);
        expect(visibleEvents).toEqual([true]);
        // Croissance du contenu : l'utilisateur n'est PAS ramené de force.
        expect(controller.update()).toBe(false);
        expect(scroller.scrollTop).toBe(500);
        expect(controller.isVisible()).toBe(true);
        controller.destroy();
    });

    it("le clic sur le bouton ramène en bas, ré-épingle et masque le bouton", () => {
        const { scroller, controller, visibleEvents } = mount({ controller: { smooth: false } });
        scroller.dispatchEvent(new Event("wheel"));
        scroller.scrollTop = 300; // distance = 400
        scroller.dispatchEvent(new Event("scroll"));
        expect(controller.isVisible()).toBe(true);
        controller.getButton().click();
        expect(scroller.scrollTop).toBe(700);
        expect(controller.isPinned()).toBe(true);
        expect(controller.isVisible()).toBe(false);
        expect(visibleEvents).toEqual([true, false]);
        // Et le suivi reprend la main : déjà au fond, `update()` ne réécrit pas
        // le scroll (aucune boucle croissance → pin → croissance), mais la
        // croissance SUIVANTE est bien suivie.
        expect(controller.update()).toBe(false);
        expect(controller.isPinned()).toBe(true);
        scroller.geo.content += 200;
        expect(controller.update()).toBe(true);
        expect(scroller.scrollTop).toBe(900);
        controller.destroy();
    });

    it("scrollToBottom({ smooth: false }) est immédiat et ré-épingle", () => {
        const { scroller, controller } = mount();
        scroller.scrollTop = 120;
        expect(controller.scrollToBottom({ smooth: false })).toBe(true);
        expect(scroller.scrollTop).toBe(700);
        expect(controller.isPinned()).toBe(true);
        controller.destroy();
    });

    it("un conteneur non mesuré (panneau masqué) n'affiche jamais le bouton", () => {
        const { controller } = mount({ geometry: { viewport: 0, width: 0 } });
        expect(controller.refresh()).toBe(false);
        expect(controller.isVisible()).toBe(false);
        expect(controller.update()).toBe(false);
        controller.destroy();
    });

    it("destroy() retire le bouton, les écouteurs et rend le contrôleur inerte", () => {
        const { host, scroller, controller } = mount({ controller: { smooth: false } });
        const btn = controller.getButton();
        expect(controller.destroy()).toBe(true);
        expect(host.contains(btn)).toBe(false);
        expect(controller.isPinned()).toBe(true); // état figé, aucune exception
        expect(controller.update()).toBe(false);
        scroller.dispatchEvent(new Event("scroll"));
        expect(controller.getButton()).toBe(null);
    });

    it("accepte un bouton fourni par l'hôte (jamais retiré à la destruction)", () => {
        const host = document.createElement("div");
        const scroller = makeScroller();
        const own = document.createElement("button");
        host.appendChild(scroller);
        host.appendChild(own);
        document.body.appendChild(host);
        const controller = createScrollController({
            container: scroller, button: own, smooth: false,
            labels: { scrollToBottom: "Descendre" },
        });
        expect(controller.getButton()).toBe(own);
        expect(own.title).toBe("Descendre");
        controller.destroy();
        expect(host.contains(own)).toBe(true);
    });

    it("injectStyles: false n'injecte aucune feuille (hôte servant son propre CSS)", () => {
        const previous = document.getElementById("holaf-chat-scroll-style");
        if (previous) previous.remove();
        const host = document.createElement("div");
        const scroller = makeScroller();
        host.appendChild(scroller);
        document.body.appendChild(host);
        const controller = createScrollController({
            container: scroller, mount: host, injectStyles: false, smooth: false,
        });
        expect(document.getElementById("holaf-chat-scroll-style")).toBe(null);
        controller.destroy();
    });

    it("pose le nonce CSP sur la balise <style>", () => {
        const previous = document.getElementById("holaf-chat-scroll-style");
        if (previous) previous.remove();
        configure({ nonce: "abc123" });
        const host = document.createElement("div");
        const scroller = makeScroller();
        host.appendChild(scroller);
        document.body.appendChild(host);
        const controller = createScrollController({ container: scroller, mount: host, smooth: false });
        const style = document.getElementById("holaf-chat-scroll-style");
        expect(style.getAttribute("nonce")).toBe("abc123");
        controller.destroy();
        setStyleNonce(null);
        if (style.parentNode) style.parentNode.removeChild(style);
    });

    it("onVisibilityChange qui lève ne casse pas le suivi", () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        const host = document.createElement("div");
        const scroller = makeScroller();
        host.appendChild(scroller);
        document.body.appendChild(host);
        const controller = createScrollController({
            container: scroller, mount: host, smooth: false,
            onVisibilityChange: () => { throw new Error("hôte cassé"); },
        });
        scroller.dispatchEvent(new Event("wheel"));
        scroller.scrollTop = 200;
        expect(() => scroller.dispatchEvent(new Event("scroll"))).not.toThrow();
        expect(controller.isVisible()).toBe(true);
        expect(spy).toHaveBeenCalled();
        controller.destroy();
        spy.mockRestore();
    });

    it("createScrollController sans container lève un TypeError explicite", () => {
        expect(() => createScrollController({})).toThrow(TypeError);
        expect(() => createScrollController()).toThrow(/container/);
    });
});
