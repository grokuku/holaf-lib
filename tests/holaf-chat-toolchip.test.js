// Tests — brique HolafChatToolChip (cœur PUR : regroupement des pastilles
// d'outils, compteur ×N, règles de coupure, libellés courts, troncature ;
// PARTIE DOM 0.2.0 : structure de la pastille, pliage, câblage clavier/souris).
import { describe, it, expect } from "vitest";
import HolafChatToolChipDefault, {
    VERSION,
    HolafChatToolChip,
    ACTION_ICON,
    COUNT_MIN,
    DEFAULT_LABELS,
    DEFAULT_CLASS_NAMES,
    normalizeCount,
    hasUndo,
    rawLabel,
    chipText,
    shortToolLabel,
    argsText,
    clipText,
    clipArgs,
    clipDetail,
    normalizeCall,
    canMerge,
    mergeCalls,
    groupToolCalls,
    applyChipLabel,
    applyChipMerged,
    createToolChip,
    ensureChipParts,
    fillChipDetail,
    getToolChip,
    isChipExpanded,
    setChipExpanded,
    toggleToolChip,
    wireToolChip,
} from "../js/chat/holaf-chat-toolchip.js";

describe("HolafChatToolChip — exposition", () => {
    it("expose version, API et global ; libellés par défaut en anglais", () => {
        expect(VERSION).toBe("0.2.0");
        expect(HolafChatToolChipDefault).toBe(HolafChatToolChip);
        expect(window.HolafChatToolChip).toBe(HolafChatToolChip);
        expect(ACTION_ICON).toBe("⚡");
        expect(COUNT_MIN).toBe(2);
        expect(DEFAULT_LABELS.actionCount({ label: "⚡ read", count: 3 })).toBe("⚡ read ×3");
        expect(DEFAULT_LABELS.noArgs).toBe("no arguments");
        expect(typeof DEFAULT_LABELS.truncated).toBe("string");
    });
});

describe("HolafChatToolChip — texte et libellés", () => {
    it("texte de pastille : ⚡ libellé, ×N seulement à partir de 2", () => {
        expect(chipText("read_file", 1)).toBe("⚡ read_file");
        expect(chipText("read_file", 0)).toBe("⚡ read_file");
        expect(chipText("read_file", 2)).toBe("⚡ read_file ×2");
        expect(chipText("read_file", "7")).toBe("⚡ read_file ×7");
        // Libellé d'hôte injecté (forme "{label} ×{count}").
        expect(chipText("run", 2, { actionCount: (p) => p.label + " (x" + p.count + ")" }))
            .toBe("⚡ run (x2)");
        // Un libellé d'hôte défaillant retombe sur le défaut anglais.
        expect(chipText("run", 3, { actionCount: () => { throw new Error("boom"); } }))
            .toBe("⚡ run ×3");
    });

    it("libellé court via table injectable, repli sur le nom d'origine", () => {
        expect(shortToolLabel("read_file", { read_file: "read" })).toBe("read");
        expect(shortToolLabel("unknown_tool", { read_file: "read" })).toBe("unknown_tool");
        expect(shortToolLabel("unknown_tool", { unknown_tool: "   " })).toBe("unknown_tool");
        expect(shortToolLabel("x", (n) => (n === "x" ? "short x" : ""))).toBe("short x");
        expect(shortToolLabel("y", () => { throw new Error("boom"); })).toBe("y");
        expect(shortToolLabel("", {})).toBe("");
    });

    it("nettoie un libellé historisé (⚡ et ×N déjà rendus)", () => {
        expect(rawLabel("⚡ read_file")).toBe("read_file");
        expect(rawLabel("read_file ×4")).toBe("read_file");
        expect(rawLabel(" ⚡  read_file  × 12 ")).toBe("read_file");
        expect(rawLabel("read_file ×1")).toBe("read_file ×1"); // ×1 n'est pas un compteur rendu
        expect(rawLabel(null)).toBe("");
    });
});

describe("HolafChatToolChip — regroupement", () => {
    it("fusionne les appels identiques CONSÉCUTIFS et additionne le compteur", () => {
        const groups = groupToolCalls([
            { label: "read_file" },
            { label: "read_file" },
            { label: "read_file", count: 2 },
        ]);
        expect(groups).toEqual([{ label: "read_file", count: 4, undo: false, from: 0, to: 2 }]);
        expect(chipText(groups[0].label, groups[0].count)).toBe("⚡ read_file ×4");
    });

    it("ne fusionne PAS sur changement d'action ni après une interruption", () => {
        expect(groupToolCalls([{ label: "a" }, { label: "b" }, { label: "a" }])).toEqual([
            { label: "a", count: 1, undo: false, from: 0, to: 0 },
            { label: "b", count: 1, undo: false, from: 1, to: 1 },
            { label: "a", count: 1, undo: false, from: 2, to: 2 },
        ]);
        // Un message NON-ACTION s'intercale : la même action repart sur une nouvelle pastille.
        expect(groupToolCalls([{ label: "a" }, null, { label: "a" }])).toEqual([
            { label: "a", count: 1, undo: false, from: 0, to: 0 },
            { label: "a", count: 1, undo: false, from: 2, to: 2 },
        ]);
        // Une entrée à libellé vide est aussi une non-action.
        expect(groupToolCalls([{ label: "a" }, { label: "  " }, { label: "a" }])).toHaveLength(2);
    });

    it("une pastille à undo ne fusionne jamais (chaque mutation reste annulable)", () => {
        const groups = groupToolCalls([
            { label: "write_file", undoId: "u1" },
            { label: "write_file", undoId: "u2" },
            { label: "write_file" },
        ]);
        expect(groups).toEqual([
            { label: "write_file", count: 1, undo: true, from: 0, to: 0 },
            { label: "write_file", count: 1, undo: true, from: 1, to: 1 },
            { label: "write_file", count: 1, undo: false, from: 2, to: 2 },
        ]);
        expect(canMerge({ label: "a", undo: true }, { label: "a" })).toBe(false);
        expect(canMerge({ label: "a" }, { label: "a" })).toBe(true);
        expect(mergeCalls({ label: "a", count: 2 }, { label: "a", count: 3 }))
            .toEqual({ label: "a", count: 5, undo: false });
    });
});

describe("HolafChatToolChip — arguments et troncature", () => {
    it("sérialise les arguments lisiblement et applique max", () => {
        expect(argsText({ path: "a.txt" })).toBe('{\n  "path": "a.txt"\n}');
        expect(argsText('{"a":1}')).toBe('{\n  "a": 1\n}');
        expect(argsText("  ")).toBe("no arguments");
        expect(argsText(null, { noArgs: "(rien)" })).toBe("(rien)");
        expect(normalizeCount("x")).toBe(1);
        expect(hasUndo({ undoRestored: true })).toBe(true);
        expect(hasUndo({ label: "a" })).toBe(false);
        expect(normalizeCall({ text: "⚡ go ×3" })).toEqual({ label: "go", count: 1, undo: false });
        expect(normalizeCall(null)).toBe(null);
    });

    it("tronque arguments et détail avec un max injectable", () => {
        const long = "x".repeat(20);
        expect(clipText(long, 10)).toBe("x".repeat(10) + "\n" + DEFAULT_LABELS.truncated);
        expect(clipText("court", 10)).toBe("court");
        expect(clipDetail("y".repeat(30), 4, { truncated: "…" })).toBe("yyyy\n…");
        expect(clipArgs({ a: long }, 5, { truncated: "…" })).toHaveLength(5 + 2);
        // max invalide → défaut (aucune troncature sur un texte court).
        expect(clipDetail("ok", -3)).toBe("ok");
    });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * PARTIE DOM (0.2.0) — structure de la pastille, pliage, câblage
 * ═════════════════════════════════════════════════════════════════════════ */

const CLASSES = Object.freeze({ icon: "blobby-action-icon", label: "blobby-action-label", detail: "blobby-action-detail" });

function makeChip(extra = {}) {
    return createToolChip(Object.assign({
        className: "blobby-msg",
        dataset: { role: "action" },
        style: { fontSize: "11px", whiteSpace: "pre-wrap" },
        call: { label: "read_file", count: 1, shortSource: "read_file" },
        classNames: CLASSES,
        labels: { shortLabel: { read_file: "read file" } },
        title: "read_file\nClick to expand",
        onDetail: () => "Arguments\n{}\n\nResult\nok",
    }, extra));
}

describe("HolafChatToolChip — DOM : structure de la pastille", () => {
    it("crée l'arbre attendu : icône vide, libellé, aucun détail, replié", () => {
        const chip = makeChip();
        const el = chip.getElement();
        expect(el.className).toBe("blobby-msg");
        expect(el.dataset.role).toBe("action");
        // Enfants : span d'icône VIDE puis span de libellé (le glyphe vient du CSS).
        expect(el.children.length).toBe(2);
        const icon = el.children[0];
        expect(icon.className).toBe("blobby-action-icon");
        expect(icon.textContent).toBe("");
        expect(icon.getAttribute("aria-hidden")).toBe("true");
        const label = el.children[1];
        expect(label.className).toBe("blobby-action-label");
        expect(label.textContent).toBe("⚡ read_file");
        // État + accessibilité.
        expect(el.hasAttribute("data-expanded")).toBe(false);
        expect(el.getAttribute("aria-expanded")).toBe("false");
        expect(el.getAttribute("role")).toBe("button");
        expect(el.getAttribute("tabindex")).toBe("0");
        expect(el.getAttribute("aria-label")).toBe("⚡ read_file");
        expect(el.title).toBe("read_file\nClick to expand");
        // Dataset de contrat + styles de repli.
        expect(el.dataset.actionLabel).toBe("read_file");
        expect(el.dataset.short).toBe("read file");
        expect(el.dataset.actionCount).toBeUndefined();
        expect(el.querySelector(".blobby-action-detail")).toBeNull();
        expect(el.style.padding).toBe("3px 6px");
        expect(el.style.lineHeight).toBe("1");
        // Contrat figé : le textContent de la pastille reste `chipText(...)`.
        expect(el.textContent).toBe("⚡ read_file");
    });

    it("applique libellé + compteur ×N sans recréer de nœud", () => {
        const el = makeChip().getElement();
        const icon = el.children[0];
        expect(applyChipLabel(el, "read_file", 3, { classNames: CLASSES })).toBe("⚡ read_file ×3");
        expect(el.dataset.actionCount).toBe("3");
        expect(el.children[1].textContent).toBe("⚡ read_file ×3");
        expect(el.textContent).toBe("⚡ read_file ×3");
        expect(el.children[0]).toBe(icon);           // aucun nœud recréé
        expect(el.querySelectorAll(".blobby-action-label").length).toBe(1);
        // Retour à 1 : le compteur DISPARAÎT (jamais de ×1).
        applyChipLabel(el, "read_file", 1, { classNames: CLASSES });
        expect(el.dataset.actionCount).toBeUndefined();
        expect(el.textContent).toBe("⚡ read_file");
    });

    it("applyChipMerged conserve le résumé court et met à jour sur place", () => {
        const chip = makeChip({ call: { label: "list_nodes", shortSource: "list_nodes" } });
        const el = chip.getElement();
        const short = el.dataset.short;
        expect(applyChipMerged(el, "list_nodes", 2)).toBe("⚡ list_nodes ×2");
        expect(el.dataset.actionCount).toBe("2");
        expect(el.dataset.short).toBe(short);        // résumé non re-dérivé
        expect(el.children.length).toBe(2);          // ni icône ni libellé dupliqués
    });
});

describe("HolafChatToolChip — DOM : pliage et détail", () => {
    it("déplie en construisant le détail UNE fois, replie sans le détruire", () => {
        const chip = makeChip();
        const el = chip.getElement();
        expect(chip.toggle()).toBe(true);
        expect(el.getAttribute("data-expanded")).toBe("1");
        expect(el.getAttribute("aria-expanded")).toBe("true");
        expect(el.style.padding).toBe("6px 10px");
        expect(el.style.lineHeight).toBe("1.4");
        const detail = el.querySelector(".blobby-action-detail");
        expect(detail).not.toBeNull();
        expect(detail.textContent).toBe("Arguments\n{}\n\nResult\nok");
        // Le détail est ajouté APRÈS le libellé et ne change pas le textContent
        //… sauf par son propre texte (contrat du DOM d'hôte).
        expect(el.children.length).toBe(3);
        expect(chip.toggle()).toBe(false);
        expect(el.hasAttribute("data-expanded")).toBe(false);
        expect(el.getAttribute("aria-expanded")).toBe("false");
        expect(el.style.padding).toBe("3px 6px");
        expect(el.querySelectorAll(".blobby-action-detail").length).toBe(1);
        expect(fillChipDetail(el, "autre", { classNames: CLASSES })).toBe(detail);
        expect(detail.textContent).toBe("Arguments\n{}\n\nResult\nok"); // pas de réécriture
    });

    it("setDetail écrit (et remplace) un détail existant", () => {
        const chip = makeChip();
        const el = chip.getElement();
        chip.setDetail("aucun détail");
        expect(el.querySelector(".blobby-action-detail").textContent).toBe("aucun détail");
        chip.setDetail("mis à jour");
        expect(el.querySelectorAll(".blobby-action-detail").length).toBe(1);
        expect(el.querySelector(".blobby-action-detail").textContent).toBe("mis à jour");
    });

    it("un texte hostile reste du TEXTE (jamais de HTML)", () => {
        const hostile = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
        const chip = makeChip({ onDetail: () => hostile });
        const el = chip.getElement();
        chip.setExpanded(true);
        const detail = el.querySelector(".blobby-action-detail");
        expect(detail.textContent).toBe(hostile);
        expect(detail.querySelectorAll("img, script").length).toBe(0);
    });

    it("classes neutres par défaut (aucune classe d'hôte imposée)", () => {
        const chip = createToolChip({ call: { label: "go" } });
        const el = chip.getElement();
        expect(el.children[0].className).toBe(DEFAULT_CLASS_NAMES.icon);
        expect(el.children[1].className).toBe(DEFAULT_CLASS_NAMES.label);
        chip.setDetail("x");
        expect(el.querySelector("." + DEFAULT_CLASS_NAMES.detail)).not.toBeNull();
    });
});

describe("HolafChatToolChip — DOM : câblage souris / clavier", () => {
    const click = (node) => node.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
    const dbl = (node) => node.dispatchEvent(new window.MouseEvent("dblclick", { bubbles: true, cancelable: true }));
    const key = (node, k) => node.dispatchEvent(new window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));

    it("clic sur un ENFANT (cible réelle) bascule, bouton imbriqué non", () => {
        const el = makeChip({ extraButton: () => {
            const b = document.createElement("button");
            b.setAttribute("data-undo-btn", "1");
            b.textContent = "Undo";
            return b;
        } }).getElement();
        click(el.children[0]);                       // span d'icône
        expect(isChipExpanded(el)).toBe(true);
        click(el.children[1]);                       // span de libellé
        expect(isChipExpanded(el)).toBe(false);
        const undo = el.querySelector("button[data-undo-btn]");
        expect(undo).not.toBeNull();
        click(undo);                                 // le bouton garde SON clic
        expect(isChipExpanded(el)).toBe(false);
        key(undo, "Enter");
        expect(isChipExpanded(el)).toBe(false);
    });

    it("double-clic réel (2 clics + dblclick) revient à l'état initial", () => {
        const el = makeChip().getElement();
        click(el); click(el); dbl(el);
        expect(isChipExpanded(el)).toBe(false);
        // `dblclick` SYNTHÉTIQUE seul (dispatch programmatique) reste traité.
        dbl(el);
        expect(isChipExpanded(el)).toBe(true);
    });

    it("Entrée et Espace basculent ; câblage idempotent", () => {
        const el = makeChip().getElement();
        key(el, "Enter");
        expect(isChipExpanded(el)).toBe(true);
        key(el, " ");
        expect(isChipExpanded(el)).toBe(false);
        key(el, "a");
        expect(isChipExpanded(el)).toBe(false);
        const ctrl = wireToolChip(el, { classNames: CLASSES });   // 2ᵉ appel : aucun doublon
        expect(ctrl).toBe(getToolChip(el));
        key(el, "Spacebar");
        expect(isChipExpanded(el)).toBe(true);                    // 1 seul jeu d'écouteurs
        key(el, "Spacebar");
        expect(isChipExpanded(el)).toBe(false);
    });

    it("ensureChipParts / setChipExpanded opèrent aussi sur un nœud d'hôte", () => {
        const el = document.createElement("div");
        el.dataset.role = "action";
        const parts = ensureChipParts(el, { classNames: CLASSES });
        expect(el.children.length).toBe(2);
        expect(parts.icon).toBe(el.children[0]);
        expect(parts.label).toBe(el.children[1]);
        expect(ensureChipParts(el, { classNames: CLASSES }).label).toBe(parts.label);
        setChipExpanded(el, true);
        expect(isChipExpanded(el)).toBe(true);
        expect(setChipExpanded(el, false)).toBe(false);
        expect(el.getAttribute("aria-expanded")).toBe("false");
        // toggleToolChip sans `onDetail` : déplie sans planter.
        expect(toggleToolChip(el)).toBe(true);
    });
});
