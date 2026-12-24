/* Tests HolafTokens 0.7.0 — opt-out de l'application automatique sur :root.
 * ─────────────────────────────────────────────────────────────────────────────
 * La brique pose un preset initial (issu de prefers-color-scheme) dès son
 * évaluation. 0.7.0 ajoute un opt-out SANS changer le défaut :
 *   • attribut `data-holaf-auto="false"` sur <html> (ou sur le <script>) ;
 *   • `HolafTokens.configure({ autoRoot: false })`.
 * On recharge le module dans un module frais (vi.resetModules + import
 * dynamique) pour observer l'effet AU CHARGEMENT.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SRC = "../js/holaf-tokens.js";

/** Charge la brique dans un contexte de module NEUF (état interne neuf). */
async function loadFresh() {
    vi.resetModules();
    window.HolafTokens = undefined;
    await import(SRC);
    return window.HolafTokens;
}

/** Les variables --holaf-* posées inline sur <html>. */
function rootVars() {
    const el = document.documentElement;
    const out = [];
    for (let i = 0; i < el.style.length; i++) {
        const k = el.style[i];
        if (k.indexOf("--holaf-") === 0) out.push(k);
    }
    return out.sort();
}

function clearRoot() {
    const el = document.documentElement;
    const keys = [];
    for (let i = 0; i < el.style.length; i++) {
        if (el.style[i].indexOf("--holaf-") === 0) keys.push(el.style[i]);
    }
    keys.forEach((k) => el.style.removeProperty(k));
    el.removeAttribute("data-holaf-auto");
}

beforeEach(() => {
    clearRoot();
});

afterEach(() => {
    clearRoot();
    vi.restoreAllMocks();
});

describe("HolafTokens 0.7.0 — autoRoot (défaut inchangé)", () => {
    it("DÉFAUT : charger la brique pose le preset initial sur :root", async () => {
        const H = await loadFresh();
        expect(rootVars().length).toBeGreaterThan(0);
        expect(H.getTheme()).not.toBeNull();
    });

    it("data-holaf-auto=\"false\" sur <html> → AUCUNE variable posée", async () => {
        document.documentElement.setAttribute("data-holaf-auto", "false");
        const H = await loadFresh();
        expect(rootVars()).toEqual([]);
        expect(H.getTheme()).toBeNull();
        // La brique reste FONCTIONNELLE : un setTheme explicite pose bien.
        H.setTheme("corail-dark");
        expect(rootVars().length).toBeGreaterThan(0);
    });

    it("configure({autoRoot:false}) APRÈS chargement retire l'auto-application", async () => {
        const H = await loadFresh();
        const before = rootVars().length;
        expect(before).toBeGreaterThan(0);
        H.reset();
        const state = H.configure({ autoRoot: false });
        expect(state).toEqual({ autoRoot: false });
        expect(rootVars()).toEqual([]);
        // Un appel explicite fonctionne toujours.
        H.setTheme("turquoise-light");
        expect(H.getTheme().name).toBe("turquoise-light");
    });

    it("configure({autoRoot:true}) est le défaut", async () => {
        const H = await loadFresh();
        expect(H.configure({})).toEqual({ autoRoot: true });
    });

    it("aucun <style> vide n'est injecté dans <head> (bug secondaire 13)", async () => {
        document.head.querySelectorAll("style#holaf-tokens-style").forEach((n) => n.remove());
        await loadFresh();
        expect(document.getElementById("holaf-tokens-style")).toBeNull();
    });
});
