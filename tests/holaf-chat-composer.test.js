// Tests — brique HolafChatComposer (cœur PUR de décision clavier + zone de
// saisie DOM : textarea auto-dimensionnée, tray de pièces jointes, bouton ➤/⏹).
import { describe, it, expect, beforeEach, vi } from "vitest";
import HolafChatComposerDefault, {
    VERSION,
    DEFAULT_LABELS,
    resolveSubmitKey,
    sendButtonState,
    categorizeFile,
    createComposer,
    getCss,
} from "../js/chat/holaf-chat-composer.js";

beforeEach(() => { document.body.innerHTML = ""; });

function mountComposer(opts) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const composer = createComposer(Object.assign({ mount: host, injectStyles: false }, opts || {}));
    return { host, composer };
}

function key(composer, init) {
    const ev = new window.KeyboardEvent("keydown", Object.assign({ bubbles: true, cancelable: true }, init));
    composer.input.dispatchEvent(ev);
    return ev;
}

describe("HolafChatComposer — exposition", () => {
    it("expose version, global et libellés anglais par défaut", () => {
        expect(VERSION).toBe("0.1.0");
        expect(window.HolafChatComposer).toBe(HolafChatComposerDefault);
        expect(DEFAULT_LABELS.sendTitle).toBe("Send message");
        expect(DEFAULT_LABELS.stopTitle).toBe("Stop");
        expect(DEFAULT_LABELS.attach).toBe("Attach file");
        expect(DEFAULT_LABELS.remove).toBe("Remove");
        expect(DEFAULT_LABELS.uploading).toBe("Uploading…");
        expect(DEFAULT_LABELS.uploadFailed).toBe("Upload failed");
        expect(DEFAULT_LABELS.tooManyFiles).toBe("Too many files");
        expect(DEFAULT_LABELS.fileTooLarge).toBe("File too large");
        expect(getCss()).toContain(".holaf-chat-composer__input");
    });
});

describe("HolafChatComposer — resolveSubmitKey (cœur pur)", () => {
    it("Entrée envoie, Maj+Entrée fait une nouvelle ligne", () => {
        expect(resolveSubmitKey({ key: "Enter" })).toBe("submit");
        expect(resolveSubmitKey({ key: "Enter", shiftKey: true })).toBe("newline");
        expect(resolveSubmitKey({ key: "NumpadEnter" })).toBe("submit");
    });

    it("Ctrl/Méta+Entrée envoie (commodité), Ctrl+Alt (AltGr) est ignoré", () => {
        expect(resolveSubmitKey({ key: "Enter", ctrlKey: true })).toBe("submit");
        expect(resolveSubmitKey({ key: "Enter", metaKey: true })).toBe("submit");
        expect(resolveSubmitKey({ key: "Enter", ctrlKey: true, altKey: true })).toBe("ignore");
        expect(resolveSubmitKey({ key: "Enter", ctrlKey: true }, { submitOnCtrlMeta: false })).toBe("ignore");
    });

    it("composition IME : JAMAIS d'envoi (isComposing, keyCode 229, fin de composition)", () => {
        expect(resolveSubmitKey({ key: "Enter", isComposing: true })).toBe("ignore");
        expect(resolveSubmitKey({ key: "Enter", keyCode: 229 })).toBe("ignore");
        expect(resolveSubmitKey({ key: "Enter" }, { composing: true })).toBe("ignore");
        expect(resolveSubmitKey({ key: "Enter" }, { justEndedComposition: true })).toBe("ignore");
    });

    it("Échap et touches ordinaires sont ignorés ; options d'hôte respectées", () => {
        expect(resolveSubmitKey({ key: "Escape" })).toBe("ignore");
        expect(resolveSubmitKey({ key: "a" })).toBe("ignore");
        expect(resolveSubmitKey(null)).toBe("ignore");
        expect(resolveSubmitKey({ key: "Enter" }, { submitOnEnter: false })).toBe("newline");
        expect(resolveSubmitKey({ key: "Enter", shiftKey: true }, { newlineOnShift: false })).toBe("submit");
    });

    it("état du bouton d'envoi identique à la sémantique HolafChatStatusLine", () => {
        expect(sendButtonState(false)).toEqual({ active: false, glyph: "➤", title: "Send message", danger: false });
        expect(sendButtonState(true)).toEqual({ active: true, glyph: "⏹ Stop", title: "Stop", danger: true });
        expect(sendButtonState(true, { stopTitle: "Arrêter" }).title).toBe("Arrêter");
    });

    it("catégorise un fichier par MIME puis par extension", () => {
        expect(categorizeFile("image/png", "a.png")).toBe("image");
        expect(categorizeFile("", "doc.pdf")).toBe("pdf");
        expect(categorizeFile("audio/mpeg", "a.mp3")).toBe("audio");
        expect(categorizeFile("video/mp4", "a.mp4")).toBe("video");
        expect(categorizeFile("", "notes.md")).toBe("text");
        expect(categorizeFile("application/zip", "a.zip")).toBe("file");
    });
});

describe("HolafChatComposer — DOM", () => {
    it("monte la structure (tray, textarea, bouton) et envoie au clavier", () => {
        const onSubmit = vi.fn(() => true);
        const { composer } = mountComposer({ onSubmit, placeholder: "Écrivez…" });
        expect(composer.element.querySelector("textarea")).toBe(composer.input);
        expect(composer.input.placeholder).toBe("Écrivez…");
        expect(composer.tray.hidden).toBe(true);
        composer.setText("  bonjour  ");
        const ev = key(composer, { key: "Enter" });
        expect(ev.defaultPrevented).toBe(true);
        expect(onSubmit).toHaveBeenCalledWith("bonjour", []);
        expect(composer.getText()).toBe("");
    });

    it("Maj+Entrée insère un saut de ligne sans envoyer", () => {
        const onSubmit = vi.fn(() => true);
        const { composer } = mountComposer({ onSubmit });
        composer.setText("ligne 1");
        composer.input.setSelectionRange(7, 7);
        key(composer, { key: "Enter", shiftKey: true });
        expect(onSubmit).not.toHaveBeenCalled();
        expect(composer.getText()).toBe("ligne 1\n");
    });

    it("n'envoie JAMAIS pendant une composition IME", () => {
        const onSubmit = vi.fn(() => true);
        const { composer } = mountComposer({ onSubmit });
        composer.setText("にほん");
        key(composer, { key: "Enter", isComposing: true });
        composer.input.dispatchEvent(new window.Event("compositionstart", { bubbles: true }));
        key(composer, { key: "Enter" });
        expect(onSubmit).not.toHaveBeenCalled();
        expect(composer.getText()).toBe("にほん");
        composer.input.dispatchEvent(new window.Event("compositionend", { bubbles: true }));
        key(composer, { key: "Enter" });        // la frappe qui TERMINE la composition
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it("un refus de l'hôte (`false`) conserve la saisie ; `clear()` la vide", () => {
        const onSubmit = vi.fn(() => false);
        const { composer } = mountComposer({ onSubmit });
        composer.setText("garde-moi");
        key(composer, { key: "Enter" });
        expect(onSubmit).toHaveBeenCalled();
        expect(composer.getText()).toBe("garde-moi");
        composer.clear();
        expect(composer.getText()).toBe("");
    });

    it("setBusy bascule le bouton ➤ ⇄ ⏹ et le clic devient stop", () => {
        const onSubmit = vi.fn(() => true);
        const onStop = vi.fn();
        const { composer } = mountComposer({ onSubmit, onStop });
        expect(composer.button.textContent).toBe("➤");
        expect(composer.button.title).toBe("Send message");
        composer.setBusy(true);
        expect(composer.button.textContent).toBe("⏹ Stop");
        expect(composer.button.title).toBe("Stop");
        expect(composer.button.getAttribute("data-busy")).toBe("1");
        composer.button.onclick({ stopPropagation() {}, preventDefault() {} });
        expect(onStop).toHaveBeenCalledTimes(1);
        expect(onSubmit).not.toHaveBeenCalled();
        composer.setBusy(false);
        composer.setText("hop");
        composer.button.onclick({ stopPropagation() {}, preventDefault() {} });
        expect(onSubmit).toHaveBeenCalledWith("hop", []);
    });

    it("ajoute et retire des pièces jointes (plafond de fichiers)", () => {
        const { composer } = mountComposer({ maxFiles: 2 });
        const files = [
            { name: "a.png", type: "image/png", size: 10 },
            { name: "b.pdf", type: "application/pdf", size: 20 },
            { name: "c.txt", type: "text/plain", size: 30 },
        ];
        const accepted = composer.addFiles(files);
        expect(accepted).toHaveLength(2);
        expect(composer.getAttachments().map((a) => a.name)).toEqual(["a.png", "b.pdf"]);
        expect(composer.tray.hidden).toBe(false);
        expect(composer.element.querySelectorAll(".holaf-chat-composer__chip")).toHaveLength(2);
        expect(composer.element.querySelector(".holaf-chat-composer__notice").textContent)
            .toContain("Too many files");
        // Retrait par le bouton du chip (délégation sur le tray).
        const remove = composer.tray.querySelector("[data-remove-id]");
        remove.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
        expect(composer.getAttachments().map((a) => a.name)).toEqual(["b.pdf"]);
    });

    it("suit l'état d'upload fourni par l'hôte (uploading → done / error)", async () => {
        const uploadFile = vi.fn(async (file) => {
            if (file.name === "bad.bin") throw new Error("nope");
            return { id: "srv-1" };
        });
        const { composer } = mountComposer({ uploadFile });
        composer.addFiles([{ name: "ok.txt", type: "text/plain", size: 1 }]);
        expect(composer.getAttachments()[0].status).toBe("uploading");
        await vi.waitFor(() => expect(composer.getAttachments()[0].status).toBe("done"));
        expect(composer.getAttachments()[0].remoteId).toBe("srv-1");
        composer.addFiles([{ name: "bad.bin", type: "", size: 1 }]);
        await vi.waitFor(() => expect(composer.getAttachments()[1].status).toBe("error"));
        expect(composer.getAttachments()[1].error).toBe("nope");
    });

    it("destroy retire le nœud et détache le clavier", () => {
        const onSubmit = vi.fn(() => true);
        const { composer, host } = mountComposer({ onSubmit });
        composer.destroy();
        expect(host.querySelector(".holaf-chat-composer")).toBe(null);
        composer.setText("après");
        key(composer, { key: "Enter" });
        expect(onSubmit).not.toHaveBeenCalled();
    });
});
