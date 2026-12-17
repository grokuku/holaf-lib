/* Tests HolafImagegen — vitest + jsdom
 * ─────────────────────────────────────────────────────────────────────────────
 * Couverture : CŒUR PUR (STATES, normalizeOptions, createState, canGenerate,
 * reduce — scène/format/style soumis au verrou `running`, submit, success,
 * failure, cancel, reset, identité préservée sur action refusée —,
 * composeRequest, normalizeResult, normalizeError) puis RENDU DOM : libellés,
 * options des sélecteurs, bouton Générer désactivé sans scène, clic Générer
 * (Promise / objet immédiat / rejet / exception synchrone / sans callback),
 * états idle→running→ready|error, verrouillage du formulaire, Annuler (abort
 * du signal + résultat périmé ignoré), setResult/setError/setState/reset,
 * ouverture du résultat (onOpenImage), événements on/off, destroy (abort +
 * résultat tardif ignoré), aucun innerHTML, CSS (getCss, injection, nonce,
 * cycle de vie du <style> partagé, prefers-reduced-motion).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { HolafImagegen } from "../js/holaf-imagegen.js";

// ── Helpers ──────────────────────────────────────────────────────────────────
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

function makeContainer() {
    const el = document.createElement("div");
    el.id = "ig-" + Math.random().toString(36).slice(2);
    document.body.appendChild(el);
    return el;
}

const FORMATS = [
    { id: "square", label: "Carré", width: 1024, height: 1024 },
    { id: "wide", label: "Paysage", width: 1536, height: 1024 },
];
const WORKFLOWS = [
    { id: "aquarelle", label: "Aquarelle", description: "Douce" },
    { id: "photo", label: "Photo" },
];

function makePanel(options, container) {
    const el = container || makeContainer();
    const opts = Object.assign({ css: { injectStyles: false } }, options || {});
    const inst = HolafImagegen.create(el, opts);
    return { container: el, inst };
}

const q = (container, role) => container.querySelector(`[data-role="${role}"]`);

afterEach(() => {
    document.body.innerHTML = "";
    document.head.innerHTML = "";
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

// ═════════════════════════════════════════════════════════════════════════════
// CŒUR PUR
// ═════════════════════════════════════════════════════════════════════════════
describe("HolafImagegen — cœur pur", () => {
    it("expose une version et une liste fermée d'états", () => {
        expect(HolafImagegen.version).toBe("0.1.0");
        expect(HolafImagegen.STATES).toEqual(["idle", "running", "ready", "error"]);
        expect(Object.isFrozen(HolafImagegen.STATES)).toBe(true);
    });

    it("normalizeOptions : formats, styles, libellés, sélection initiale", () => {
        const opts = HolafImagegen.normalizeOptions({
            formats: ["carré", { id: "wide", label: "Paysage", width: "1536", height: 1024 }, "carré", { label: " Sans id " }, null, 42],
            workflows: [{ id: "w1", label: "Un", description: "desc" }, "w2"],
            labels: { generate: "Créer", inconnu: "ignoré" },
            maxSceneChars: "500",
            format: "absent",
            workflow: "w2",
        });
        expect(opts.formats).toEqual([
            { id: "carré", label: "carré" },
            { id: "wide", label: "Paysage", width: 1536, height: 1024 },
            { id: "Sans id", label: "Sans id" },
        ]);
        expect(opts.workflows).toEqual([
            { id: "w1", label: "Un", description: "desc" },
            { id: "w2", label: "w2" },
        ]);
        expect(opts.labels.generate).toBe("Créer");
        expect(opts.labels.cancel).toBe("Cancel"); // défaut conservé
        expect(opts.labels.inconnu).toBeUndefined();
        expect(opts.maxSceneChars).toBe(500);
        expect(opts.format).toBe("carré"); // id inconnu → premier format
        expect(opts.workflow).toBe("w2");
        expect(opts.compose).toBeNull();
    });

    it("normalizeOptions : listes absentes / entrées invalides → listes vides", () => {
        const opts = HolafImagegen.normalizeOptions(null);
        expect(opts.formats).toEqual([]);
        expect(opts.workflows).toEqual([]);
        expect(opts.format).toBe("");
        expect(opts.workflow).toBe("");
        expect(opts.maxSceneChars).toBe(2000);
    });

    it("createState : état neutre + sélection par défaut", () => {
        const state = HolafImagegen.createState({ formats: FORMATS, workflows: WORKFLOWS, scene: "un chat" });
        expect(state).toEqual({
            status: "idle",
            scene: "un chat",
            format: "square",
            workflow: "aquarelle",
            result: null,
            error: null,
        });
    });

    it("canGenerate : scène vide/blanche refusée, état running refusé", () => {
        const base = HolafImagegen.createState({ formats: FORMATS });
        expect(HolafImagegen.canGenerate(base)).toBe(false);
        expect(HolafImagegen.canGenerate(Object.assign({}, base, { scene: "   " }))).toBe(false);
        expect(HolafImagegen.canGenerate(Object.assign({}, base, { scene: "un chat" }))).toBe(true);
        expect(HolafImagegen.canGenerate(Object.assign({}, base, { scene: "x", status: "running" }))).toBe(false);
        expect(HolafImagegen.canGenerate(null)).toBe(false);
    });

    it("reduce : éditer la scène, le format et le style", () => {
        const s0 = HolafImagegen.createState({ formats: FORMATS, workflows: WORKFLOWS });
        const s1 = HolafImagegen.reduce(s0, { type: "scene", value: "une forêt" });
        expect(s1.scene).toBe("une forêt");
        expect(s0.scene).toBe(""); // pas de mutation
        const s2 = HolafImagegen.reduce(s1, { type: "format", value: "wide" });
        expect(s2.format).toBe("wide");
        const s3 = HolafImagegen.reduce(s2, { type: "workflow", value: "photo" });
        expect(s3.workflow).toBe("photo");
        // Même valeur → identité (aucun re-rendu inutile).
        expect(HolafImagegen.reduce(s3, { type: "scene", value: "une forêt" })).toBe(s3);
        // Action inconnue / invalide → identité, jamais d'exception.
        expect(HolafImagegen.reduce(s3, { type: "bidon" })).toBe(s3);
        expect(HolafImagegen.reduce(s3, null)).toBe(s3);
        expect(HolafImagegen.reduce(null, { type: "scene", value: "x" })).toBe(null);
    });

    it("reduce : submit refuse sans scène, puis verrouille le formulaire", () => {
        const vide = HolafImagegen.createState({ formats: FORMATS });
        expect(HolafImagegen.reduce(vide, { type: "submit" })).toBe(vide);

        const pret = HolafImagegen.reduce(vide, { type: "scene", value: "un chat" });
        const running = HolafImagegen.reduce(pret, { type: "submit" });
        expect(running.status).toBe("running");
        // Formulaire verrouillé : aucune édition n'est acceptée pendant running.
        expect(HolafImagegen.reduce(running, { type: "scene", value: "autre" })).toBe(running);
        expect(HolafImagegen.reduce(running, { type: "format", value: "wide" })).toBe(running);
        expect(HolafImagegen.reduce(running, { type: "workflow", value: "photo" })).toBe(running);
        expect(HolafImagegen.reduce(running, { type: "submit" })).toBe(running);
    });

    it("reduce : success n'accepte que depuis running, résultat inexploitable = no-op", () => {
        const running = HolafImagegen.reduce(
            HolafImagegen.reduce(HolafImagegen.createState({}), { type: "scene", value: "x" }),
            { type: "submit" },
        );
        const ready = HolafImagegen.reduce(running, { type: "success", result: { url: "/img.png", caption: "Chat", width: 1024, height: 1024 } });
        expect(ready.status).toBe("ready");
        expect(ready.result).toEqual({ url: "/img.png", caption: "Chat", width: 1024, height: 1024 });
        // Résultat périmé (plus en running) → identité.
        expect(HolafImagegen.reduce(ready, { type: "success", result: { url: "/autre.png" } })).toBe(ready);
        // Résultat sans URL → no-op.
        expect(HolafImagegen.reduce(running, { type: "success", result: { caption: "sans url" } })).toBe(running);
        // Éditer APRÈS un résultat : le résultat reste affiché, l'état reste ready.
        const edited = HolafImagegen.reduce(ready, { type: "scene", value: "un autre chat" });
        expect(edited.status).toBe("ready");
        expect(edited.result.url).toBe("/img.png");
    });

    it("reduce : failure depuis running, et édition qui remet à idle", () => {
        const running = HolafImagegen.reduce(
            HolafImagegen.reduce(HolafImagegen.createState({}), { type: "scene", value: "x" }),
            { type: "submit" },
        );
        const failed = HolafImagegen.reduce(running, { type: "failure", error: { message: "ComfyUI injoignable", code: "IMAGES_UNREACHABLE" } });
        expect(failed.status).toBe("error");
        expect(failed.error).toEqual({ message: "ComfyUI injoignable", code: "IMAGES_UNREACHABLE" });
        // Depuis idle, un échec est ignoré.
        const idle = HolafImagegen.createState({});
        expect(HolafImagegen.reduce(idle, { type: "failure", error: "boom" })).toBe(idle);
        // Éditer après une erreur → retour à idle sans erreur.
        const recovered = HolafImagegen.reduce(failed, { type: "scene", value: "un chat" });
        expect(recovered.status).toBe("idle");
        expect(recovered.error).toBe(null);
    });

    it("reduce : cancel et reset", () => {
        const running = HolafImagegen.reduce(
            HolafImagegen.reduce(HolafImagegen.createState({}), { type: "scene", value: "x" }),
            { type: "submit" },
        );
        const canceled = HolafImagegen.reduce(running, { type: "cancel" });
        expect(canceled.status).toBe("idle");
        expect(canceled.error).toBe(null);
        expect(HolafImagegen.reduce(canceled, { type: "cancel" })).toBe(canceled);
        // reset refusé pendant une génération.
        expect(HolafImagegen.reduce(running, { type: "reset" })).toBe(running);

        const ready = HolafImagegen.reduce(running, { type: "success", result: { url: "/a.png" } });
        const reset = HolafImagegen.reduce(ready, { type: "reset" });
        expect(reset.status).toBe("idle");
        expect(reset.result).toBe(null);
        expect(reset.scene).toBe("x"); // la scène est conservée
    });

    it("composeRequest : scène par défaut, ctx complet avec compose, échec de compose toléré", () => {
        const state = { status: "idle", scene: "  un chat bleu  ", format: "wide", workflow: "photo", result: null, error: null };
        const raw = { formats: FORMATS, workflows: WORKFLOWS };
        expect(HolafImagegen.composeRequest(state, raw)).toBe("un chat bleu");

        const seen = [];
        const composed = HolafImagegen.composeRequest(state, {
            formats: FORMATS,
            workflows: WORKFLOWS,
            compose: (ctx) => {
                seen.push(ctx);
                return `${ctx.scene} (${ctx.format.label}, ${ctx.format.width}×${ctx.format.height}) style ${ctx.workflow.label}`;
            },
        });
        expect(composed).toBe("un chat bleu (Paysage, 1536×1024) style Photo");
        expect(seen[0].formatId).toBe("wide");
        expect(seen[0].workflowId).toBe("photo");
        expect(seen[0].workflow).toEqual({ id: "photo", label: "Photo" });

        // compose qui lève → repli sur la scène (aucune exception ne remonte).
        vi.spyOn(console, "error").mockImplementation(() => {});
        const fallback = HolafImagegen.composeRequest(state, {
            formats: FORMATS,
            workflows: WORKFLOWS,
            compose: () => { throw new Error("boum"); },
        });
        expect(fallback).toBe("un chat bleu");
        // Choix inconnu → format/workflow = null dans le ctx.
        const unknown = HolafImagegen.composeRequest(Object.assign({}, state, { format: "zzz", workflow: "zzz" }), {
            formats: FORMATS,
            workflows: WORKFLOWS,
            compose: (ctx) => `${ctx.format}/${ctx.workflow}`,
        });
        expect(unknown).toBe("null/null");
    });

    it("normalizeResult : chaîne, objet (url/src/imageUrl), dimensions, invalide", () => {
        expect(HolafImagegen.normalizeResult(" /a.png ")).toEqual({ url: "/a.png", caption: "", width: null, height: null });
        expect(HolafImagegen.normalizeResult({ src: "/b.png", width: "640", height: 0 })).toEqual({ url: "/b.png", caption: "", width: 640, height: null });
        expect(HolafImagegen.normalizeResult({ imageUrl: "/c.png", caption: "Légende" })).toEqual({ url: "/c.png", caption: "Légende", width: null, height: null });
        expect(HolafImagegen.normalizeResult({ caption: "sans url" })).toBe(null);
        expect(HolafImagegen.normalizeResult("   ")).toBe(null);
        expect(HolafImagegen.normalizeResult(null)).toBe(null);
        expect(HolafImagegen.normalizeResult(42)).toBe(null);
    });

    it("normalizeError : chaîne, Error, objet, fallback, vide", () => {
        expect(HolafImagegen.normalizeError("  boom  ")).toEqual({ message: "boom", code: "" });
        expect(HolafImagegen.normalizeError(new Error("panne"))).toEqual({ message: "panne", code: "" });
        expect(HolafImagegen.normalizeError({ message: "refus", code: "IMAGES_DISABLED" })).toEqual({ message: "refus", code: "IMAGES_DISABLED" });
        expect(HolafImagegen.normalizeError({ code: "SEUL_CODE" })).toEqual({ message: "SEUL_CODE", code: "SEUL_CODE" });
        expect(HolafImagegen.normalizeError("", "Échec")).toEqual({ message: "Échec", code: "" });
        expect(HolafImagegen.normalizeError({}, "")).toBe(null);
        expect(HolafImagegen.normalizeError(null, "")).toBe(null);
    });
});

// ═════════════════════════════════════════════════════════════════════════════
// RENDU DOM
// ═════════════════════════════════════════════════════════════════════════════
describe("HolafImagegen — rendu DOM", () => {
    it("rend les libellés, les options et un bouton Générer désactivé sans scène", () => {
        const { container, inst } = makePanel({
            labels: { title: "Essayer", scene: "Scène", format: "Format", workflow: "Style", generate: "Générer", scenePlaceholder: "Décris…" },
            formats: FORMATS,
            workflows: WORKFLOWS,
        });
        expect(container.querySelector(".holaf-imagegen-title").textContent).toBe("Essayer");
        const scene = q(container, "scene");
        expect(scene.tagName).toBe("TEXTAREA");
        expect(scene.placeholder).toBe("Décris…");
        expect(scene.getAttribute("aria-label")).toBe(null); // label implicite par <label>
        expect(q(container, "format").querySelectorAll("option")).toHaveLength(2);
        expect(q(container, "format").value).toBe("square");
        expect(q(container, "workflow").value).toBe("aquarelle");
        const btn = q(container, "generate");
        expect(btn.textContent).toBe("Générer");
        expect(btn.disabled).toBe(true); // scène vide
        expect(q(container, "cancel").hidden).toBe(true);
        expect(container.querySelector(".holaf-imagegen-status").getAttribute("role")).toBe("status");
        expect(container.querySelector(".holaf-imagegen-error").getAttribute("role")).toBe("alert");
        expect(container.querySelector(".holaf-imagegen-error").hidden).toBe(true);
        expect(container.querySelector(".holaf-imagegen-result").hidden).toBe(true);
        expect(container.querySelector(".holaf-imagegen").getAttribute("data-state")).toBe("idle");
        inst.destroy();
    });

    it("sans formats ni styles : aucun sélecteur n'est rendu", () => {
        const { container, inst } = makePanel({});
        expect(q(container, "format")).toBe(null);
        expect(q(container, "workflow")).toBe(null);
        expect(q(container, "scene")).not.toBe(null);
        inst.destroy();
    });

    it("saisir la scène active le bouton ; modifier les sélecteurs met l'état à jour", () => {
        const { container, inst } = makePanel({ formats: FORMATS, workflows: WORKFLOWS });
        const scene = q(container, "scene");
        scene.value = "un renard";
        scene.dispatchEvent(new Event("input", { bubbles: true }));
        expect(inst.getState().scene).toBe("un renard");
        expect(q(container, "generate").disabled).toBe(false);

        const format = q(container, "format");
        format.value = "wide";
        format.dispatchEvent(new Event("change", { bubbles: true }));
        expect(inst.getState().format).toBe("wide");

        const workflow = q(container, "workflow");
        workflow.value = "photo";
        workflow.dispatchEvent(new Event("change", { bubbles: true }));
        expect(inst.getState().workflow).toBe("photo");
        expect(inst.getRequest()).toBe("un renard");
        inst.destroy();
    });

    it("Générer → running (formulaire verrouillé) → ready (image affichée)", async () => {
        let captured = null;
        const onGenerate = vi.fn((request, ctx) => {
            captured = { request, signal: ctx.signal };
            return new Promise((resolve) => {
                setTimeout(() => resolve({ url: "/api/preview/p/assets/images/a.png", caption: "Aquarelle de renard", width: 1024, height: 1024 }), 0);
            });
        });
        const onSubmit = vi.fn();
        const { container, inst } = makePanel({ formats: FORMATS, workflows: WORKFLOWS, onGenerate, onSubmit });
        inst.setScene("un renard dans la neige");
        q(container, "generate").click();

        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(onGenerate).toHaveBeenCalledTimes(1);
        expect(captured.request).toBe("un renard dans la neige");
        expect(captured.signal).toBeInstanceOf(AbortSignal);
        expect(captured.signal.aborted).toBe(false);

        // ── running : verrouillage + statut + spinner ──
        expect(inst.getState().status).toBe("running");
        expect(container.querySelector(".holaf-imagegen").getAttribute("data-state")).toBe("running");
        expect(q(container, "scene").disabled).toBe(true);
        expect(q(container, "format").disabled).toBe(true);
        expect(q(container, "workflow").disabled).toBe(true);
        expect(q(container, "generate").disabled).toBe(true);
        expect(q(container, "generate").getAttribute("aria-busy")).toBe("true");
        expect(q(container, "cancel").hidden).toBe(false);
        expect(container.querySelector(".holaf-imagegen-spinner").hidden).toBe(false);
        expect(container.querySelector(".holaf-imagegen-status-text").textContent).toBe("Generating…");
        // Édition refusée pendant la génération.
        inst.setScene("autre chose");
        expect(inst.getState().scene).toBe("un renard dans la neige");

        await new Promise((r) => setTimeout(r, 5));
        await flush();

        // ── ready ──
        expect(inst.getState().status).toBe("ready");
        expect(container.querySelector(".holaf-imagegen").getAttribute("data-state")).toBe("ready");
        const img = q(container, "image");
        expect(container.querySelector(".holaf-imagegen-result").hidden).toBe(false);
        expect(img.getAttribute("src")).toBe("/api/preview/p/assets/images/a.png");
        expect(img.alt).toBe("Aquarelle de renard");
        expect(img.getAttribute("width")).toBe("1024");
        expect(container.querySelector(".holaf-imagegen-caption").textContent).toBe("Aquarelle de renard");
        expect(container.querySelector(".holaf-imagegen-status-text").textContent).toBe("Done");
        expect(container.querySelector(".holaf-imagegen-spinner").hidden).toBe(true);
        expect(q(container, "cancel").hidden).toBe(true);
        expect(q(container, "scene").disabled).toBe(false);
        expect(q(container, "generate").disabled).toBe(false);
        expect(q(container, "generate").textContent).toBe("Generate");
        inst.destroy();
    });

    it("onGenerate peut rendre un résultat immédiat (objet) : ready sans attendre", () => {
        const { container, inst } = makePanel({
            formats: FORMATS,
            onGenerate: () => ({ url: "/x.png" }),
        });
        inst.setScene("x");
        q(container, "generate").click();
        expect(inst.getState().status).toBe("ready");
        expect(q(container, "image").getAttribute("src")).toBe("/x.png");
        inst.destroy();
    });

    it("rejet de la promesse → état error affiché (role=alert), puis édition → idle", async () => {
        const { container, inst } = makePanel({
            labels: { error: "Échec de la génération" },
            onGenerate: () => Promise.reject(new Error("ComfyUI injoignable")),
        });
        inst.setScene("x");
        q(container, "generate").click();
        await flush();

        expect(inst.getState().status).toBe("error");
        const err = container.querySelector(".holaf-imagegen-error");
        expect(err.hidden).toBe(false);
        expect(err.textContent).toBe("ComfyUI injoignable");
        expect(q(container, "scene").disabled).toBe(false);
        expect(container.querySelector(".holaf-imagegen-spinner").hidden).toBe(true);

        // Édition → retour à idle, erreur masquée.
        inst.setScene("y");
        expect(inst.getState().status).toBe("idle");
        expect(err.hidden).toBe(true);
        inst.destroy();
    });

    it("erreur objet avec code, et message vide → libellé de repli", async () => {
        const { container, inst } = makePanel({
            labels: { error: "Échec de la génération" },
            onGenerate: () => Promise.reject({ message: "Serveur occupé", code: "IMAGES_BUSY" }),
        });
        inst.setScene("x");
        q(container, "generate").click();
        await flush();
        const err = container.querySelector(".holaf-imagegen-error");
        expect(err.textContent).toBe("Serveur occupé");
        expect(err.getAttribute("data-code")).toBe("IMAGES_BUSY");

        const second = makePanel({
            labels: { error: "Échec de la génération" },
            onGenerate: () => Promise.reject({}),
        });
        second.inst.setScene("x");
        q(second.container, "generate").click();
        await flush();
        expect(second.inst.getState().error.message).toBe("Échec de la génération");
        expect(second.container.querySelector(".holaf-imagegen-error").hasAttribute("data-code")).toBe(false);
        inst.destroy();
        second.inst.destroy();
    });

    it("onGenerate qui rend `false` : refus explicite → retour à idle, aucun running fantôme", () => {
        const onGenerate = vi.fn(() => false);
        const onCancelOption = vi.fn();
        const cancelListener = vi.fn();
        const { container, inst } = makePanel({ onGenerate, onCancel: onCancelOption });
        inst.on("cancel", cancelListener);
        inst.setScene("x");
        q(container, "generate").click();
        expect(onGenerate).toHaveBeenCalledTimes(1);
        expect(inst.getState().status).toBe("idle");
        expect(q(container, "cancel").hidden).toBe(true);
        expect(q(container, "scene").disabled).toBe(false);
        expect(q(container, "generate").disabled).toBe(false);
        // Refus, pas annulation : l'évènement `cancel` part, `onCancel` non.
        expect(cancelListener).toHaveBeenCalledTimes(1);
        expect(onCancelOption).not.toHaveBeenCalled();
        inst.destroy();
    });

    it("onGenerate qui lève synchronement → état error (jamais d'exception)", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const { container, inst } = makePanel({
            onGenerate: () => { throw new Error("boom"); },
        });
        inst.setScene("x");
        expect(() => q(container, "generate").click()).not.toThrow();
        expect(inst.getState().status).toBe("error");
        expect(inst.getState().error.message).toBe("boom");
        inst.destroy();
    });

    it("sans onGenerate : le panneau reste en running, l'hôte pilote setResult / setError", () => {
        const { container, inst } = makePanel({ formats: FORMATS });
        inst.setScene("x");
        q(container, "generate").click();
        expect(inst.getState().status).toBe("running");

        inst.setResult({ url: "/ok.png", caption: "Fini" });
        expect(inst.getState().status).toBe("ready");
        expect(q(container, "image").getAttribute("src")).toBe("/ok.png");
        expect(q(container, "cancel").hidden).toBe(true);

        inst.setError("Raté");
        expect(inst.getState().status).toBe("error");
        expect(container.querySelector(".holaf-imagegen-error").textContent).toBe("Raté");
        // setResult/setError avec une valeur inexploitable : no-op.
        const before = inst.getState();
        inst.setResult(null);
        inst.setError("");
        expect(inst.getState().status).toBe(before.status);
        inst.destroy();
    });

    it("Annuler : abort du signal, onCancel, retour à idle, résultat tardif ignoré", async () => {
        let signalRef = null;
        let resolveLater = null;
        const onGenerate = (request, ctx) => {
            signalRef = ctx.signal;
            return new Promise((resolve) => { resolveLater = resolve; });
        };
        const onCancel = vi.fn();
        const { container, inst } = makePanel({ onGenerate, onCancel });
        inst.setScene("x");
        q(container, "generate").click();
        expect(signalRef.aborted).toBe(false);

        q(container, "cancel").click();
        expect(signalRef.aborted).toBe(true);
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(inst.getState().status).toBe("idle");
        expect(q(container, "cancel").hidden).toBe(true);

        // Résultat qui arrive APRÈS l'annulation → ignoré.
        resolveLater({ url: "/tardif.png" });
        await flush();
        expect(inst.getState().status).toBe("idle");
        expect(inst.getState().result).toBe(null);
        expect(container.querySelector(".holaf-imagegen-result").hidden).toBe(true);
        inst.destroy();
    });

    it("destroy : abort la génération en cours et ignore un résultat tardif", async () => {
        let signalRef = null;
        let resolveLater = null;
        const { inst } = makePanel({
            onGenerate: (request, ctx) => {
                signalRef = ctx.signal;
                return new Promise((resolve) => { resolveLater = resolve; });
            },
        });
        inst.setScene("x");
        inst.destroy();
        expect(signalRef === null || signalRef.aborted).toBe(true);

        const second = makePanel({
            onGenerate: (request, ctx) => {
                signalRef = ctx.signal;
                return new Promise((resolve) => { resolveLater = resolve; });
            },
        });
        second.inst.setScene("x");
        q(second.container, "generate").click();
        const before = signalRef.aborted;
        second.inst.destroy();
        expect(before).toBe(false);
        expect(signalRef.aborted).toBe(true);
        resolveLater({ url: "/tardif.png" });
        await flush();
        expect(second.inst.getState().status).toBe("running"); // état gelé, aucun rendu
    });

    it("reset revient à idle et masque le résultat (scène conservée)", () => {
        const { container, inst } = makePanel({ formats: FORMATS });
        inst.setScene("un chat");
        inst.setResult({ url: "/a.png", caption: "chat" });
        expect(container.querySelector(".holaf-imagegen-result").hidden).toBe(false);

        inst.reset();
        expect(inst.getState().status).toBe("idle");
        expect(inst.getState().result).toBe(null);
        expect(inst.getState().scene).toBe("un chat");
        expect(container.querySelector(".holaf-imagegen-result").hidden).toBe(true);
        expect(q(container, "image").hasAttribute("src")).toBe(false);
        inst.destroy();
    });

    it("setState : fusion partielle normalisée (échappatoire documentée)", () => {
        const { container, inst } = makePanel({ formats: FORMATS, workflows: WORKFLOWS });
        inst.setState({ scene: "abc", format: "wide", status: "ready" });
        expect(inst.getState().scene).toBe("abc");
        expect(inst.getState().format).toBe("wide");
        expect(inst.getState().status).toBe("ready");
        expect(q(container, "scene").value).toBe("abc");
        // Statut inconnu → statut courant conservé.
        inst.setState({ status: "n'importe quoi" });
        expect(inst.getState().status).toBe("ready");
        inst.destroy();
    });

    it("onOpenImage : clic sur l'image et bouton Ouvrir déclenchent le callback", () => {
        const onOpenImage = vi.fn();
        const { container, inst } = makePanel({ onOpenImage });
        inst.setResult({ url: "/a.png" });
        const openBtn = q(container, "open");
        expect(openBtn.hidden).toBe(false);
        openBtn.click();
        q(container, "image").dispatchEvent(new Event("click"));
        expect(onOpenImage).toHaveBeenCalledTimes(2);
        expect(onOpenImage.mock.calls[0][0].url).toBe("/a.png");

        // Sans onOpenImage : pas de bouton Ouvrir, le clic ne lève rien.
        const plain = makePanel({});
        plain.inst.setResult({ url: "/b.png" });
        expect(q(plain.container, "open")).toBe(null);
        expect(() => q(plain.container, "image").dispatchEvent(new Event("click"))).not.toThrow();
        inst.destroy();
        plain.inst.destroy();
    });

    it("événements on/off : submit, ready, error, cancel, reset", async () => {
        let mode = "ok";
        const { container, inst } = makePanel({
            onGenerate: () => (mode === "ok" ? { url: "/a.png" } : Promise.reject(new Error("non"))),
        });
        const events = [];
        const onSubmit = () => events.push("submit");
        const onReady = (p) => events.push("ready:" + p.result.url);
        const onError = (p) => events.push("error:" + p.error.message);
        inst.on("submit", onSubmit).on("ready", onReady).on("error", onError).on("reset", () => events.push("reset"));

        inst.setScene("x");
        q(container, "generate").click();
        expect(events).toEqual(["submit", "ready:/a.png"]);

        mode = "ko";
        q(container, "generate").click();
        await flush();
        expect(events).toEqual(["submit", "ready:/a.png", "submit", "error:non"]);

        inst.off("ready", onReady);
        inst.reset();
        inst.setScene("y");
        q(container, "generate").click();
        expect(events).toContain("reset");
        expect(events.filter((e) => e.startsWith("ready:"))).toHaveLength(1); // off respecté
        inst.destroy();
    });

    it("aucun innerHTML : un texte piégé reste du texte", () => {
        const { container, inst } = makePanel({ labels: { title: "<b>Titre</b>" } });
        expect(container.querySelector(".holaf-imagegen-title").textContent).toBe("<b>Titre</b>");
        expect(container.querySelector(".holaf-imagegen-title b")).toBe(null);

        inst.setError("<img src=x onerror=alert(1)>");
        const err = container.querySelector(".holaf-imagegen-error");
        expect(err.textContent).toBe("<img src=x onerror=alert(1)>");
        expect(err.querySelector("img")).toBe(null);
        inst.destroy();
    });

    it("destroy retire le panneau du DOM et neutralise l'instance", () => {
        const { container, inst } = makePanel({});
        expect(inst.el.className).toBe("holaf-imagegen");
        expect(inst.el).toBe(container.querySelector(".holaf-imagegen"));
        expect(container.querySelector(".holaf-imagegen")).not.toBe(null);
        inst.destroy();
        expect(container.querySelector(".holaf-imagegen")).toBe(null);
        // Après destruction : aucune écriture ne lève.
        expect(() => { inst.setScene("x"); inst.setResult({ url: "/a.png" }); inst.cancel(); inst.reset(); }).not.toThrow();
        inst.destroy(); // idempotent
    });
});

// ═════════════════════════════════════════════════════════════════════════════
// CSS / INJECTION
// ═════════════════════════════════════════════════════════════════════════════
describe("HolafImagegen — CSS et injection", () => {
    it("getCss expose le CSS scopé, les variables avec repli hex et reduced-motion", () => {
        const css = HolafImagegen.getCss();
        expect(css).toContain(".holaf-imagegen {");
        expect(css).toContain("--hg-accent: var(--holaf-accent, #f29a2d)");
        expect(css).toContain("prefers-reduced-motion: reduce");
        expect(css).not.toContain(":root");
        // `hidden` doit gagner contre les `display` explicites (sinon résultat,
        // spinner et erreur restent visibles à vide — bug vu au rendu réel).
        expect(css).toContain(".holaf-imagegen [hidden] { display: none !important; }");
    });

    it("injectStyles:true pose un <style> unique, retiré à la destruction de la dernière instance", () => {
        const a = HolafImagegen.create(makeContainer(), { css: { injectStyles: true } });
        expect(document.getElementById("holaf-imagegen-style")).not.toBe(null);
        const b = HolafImagegen.create(makeContainer(), { css: { injectStyles: true } });
        a.destroy();
        expect(document.getElementById("holaf-imagegen-style")).not.toBe(null); // encore une instance vivante
        b.destroy();
        expect(document.getElementById("holaf-imagegen-style")).toBe(null);
    });

    it("nonce par appel et nonce global sont posés sur le <style>", () => {
        const a = HolafImagegen.create(makeContainer(), { css: { injectStyles: true, nonce: "n1" } });
        expect(document.getElementById("holaf-imagegen-style").getAttribute("nonce")).toBe("n1");
        a.destroy();

        HolafImagegen.configure({ nonce: "n2" });
        const b = HolafImagegen.create(makeContainer(), { css: { injectStyles: true } });
        expect(document.getElementById("holaf-imagegen-style").getAttribute("nonce")).toBe("n2");
        b.destroy();
        HolafImagegen.configure({ nonce: null });
    });

    it("css.injectStyles:false n'injecte rien, et configure({injectStyles:false}) sert de défaut", () => {
        const a = HolafImagegen.create(makeContainer(), { css: { injectStyles: false } });
        expect(document.getElementById("holaf-imagegen-style")).toBe(null);
        a.destroy();

        HolafImagegen.configure({ injectStyles: false });
        const b = HolafImagegen.create(makeContainer(), {});
        expect(document.getElementById("holaf-imagegen-style")).toBe(null);
        b.destroy();
        HolafImagegen.configure({ injectStyles: true });
    });
});
