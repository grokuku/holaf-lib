// Tests — brique HolafChatBlock (blocs non textuels d'un fil de chat :
// catégorie de pièce jointe, taille lisible, image, fichier, capture, accusé).
import { describe, it, expect, beforeEach } from "vitest";
import HolafChatBlockDefault, {
    VERSION,
    CATEGORIES,
    DEFAULT_LABELS,
    categorizeAttachment,
    formatBytes,
    createImageBlock,
    createFileBlock,
    createAckBlock,
    createScreenshotBlock,
    getCss,
    ensureCss,
    resolveClassNames,
    HolafChatBlock,
} from "../js/chat/holaf-chat-block.js";

beforeEach(() => {
    document.body.innerHTML = "";
});

describe("HolafChatBlock — exposition", () => {
    it("expose version, API et global", () => {
        expect(VERSION).toBe("0.1.0");
        expect(HolafChatBlockDefault).toBe(HolafChatBlock);
        expect(window.HolafChatBlock).toBe(HolafChatBlock);
        expect(CATEGORIES).toEqual(["image", "pdf", "audio", "video", "text", "other"]);
        // Aucune clé i18n connue : les défauts sont anglais.
        expect(DEFAULT_LABELS.download).toBe("Download");
        expect(DEFAULT_LABELS.imageFailed).toBe("Image unavailable");
    });
});

describe("HolafChatBlock — formatBytes", () => {
    it("formate en anglais (décimale point) et en français (décimale virgule)", () => {
        expect(formatBytes(0)).toBe("0 B");
        expect(formatBytes(1500, "en")).toBe("1.5 KB");
        expect(formatBytes(1234567, "en")).toBe("1.2 MB");
        expect(formatBytes(1234567, "fr")).toBe("1,2 Mo");
    });

    it("supprime la décimale nulle et borne les valeurs invalides", () => {
        expect(formatBytes(1024)).toBe("1 KB");
        expect(formatBytes(2 * 1024 * 1024, "en-US")).toBe("2 MB");
        expect(formatBytes(-5)).toBe("0 B");
        expect(formatBytes("abc")).toBe("0 B");
        expect(formatBytes(null)).toBe("0 B");
        expect(formatBytes(1.6)).toBe("2 B");
    });
});

describe("HolafChatBlock — categorizeAttachment", () => {
    it("classe par MIME (File, Blob ou objet nu)", () => {
        expect(categorizeAttachment({ type: "image/png", name: "a.png" })).toBe("image");
        expect(categorizeAttachment({ mime: "audio/mpeg", name: "a.mp3" })).toBe("audio");
        expect(categorizeAttachment({ type: "video/mp4", name: "a.mp4" })).toBe("video");
        expect(categorizeAttachment({ type: "application/pdf", name: "doc" })).toBe("pdf");
        expect(categorizeAttachment({ type: "text/plain", name: "notes" })).toBe("text");
        expect(categorizeAttachment({ type: "application/ld+json", name: "x" })).toBe("text");
    });

    it("dépanne par l'extension puis retombe sur 'other'", () => {
        expect(categorizeAttachment({ name: "rapport.PDF" })).toBe("pdf");
        expect(categorizeAttachment({ name: "notes.md" })).toBe("text");
        expect(categorizeAttachment({ name: "archive.zip" })).toBe("other");
        expect(categorizeAttachment({ type: "application/octet-stream" })).toBe("other");
        expect(categorizeAttachment(null)).toBe("other");
    });
});

describe("HolafChatBlock — création de blocs", () => {
    it("createImageBlock : vignette lazy/async + téléchargement, et placeholder sur erreur", () => {
        const opened = [];
        const block = createImageBlock({
            src: "data:image/png;base64,AAA",
            name: "shot.png",
            labels: { download: "Télécharger", open: "Ouvrir" },
            onOpen: (payload) => opened.push(payload),
        });
        document.body.appendChild(block);
        const img = block.querySelector("img");
        expect(img.getAttribute("src")).toBe("data:image/png;base64,AAA");
        expect(img.getAttribute("loading")).toBe("lazy");
        expect(img.getAttribute("decoding")).toBe("async");
        expect(img.getAttribute("alt")).toBe("shot.png");
        const link = block.querySelector("a");
        expect(link.textContent).toBe("Télécharger");
        expect(link.getAttribute("href")).toBe("data:image/png;base64,AAA");
        expect(link.getAttribute("download")).toBe("shot.png");
        // Ouverture déléguée à l'hôte (aucune visionneuse dans la brique).
        block.querySelector("button").click();
        expect(opened.length).toBe(1);
        expect(opened[0].src).toBe("data:image/png;base64,AAA");
        // Erreur de chargement : placeholder explicite, image retirée.
        img.dispatchEvent(new window.Event("error"));
        expect(block.querySelector("img")).toBeNull();
        expect(block.querySelector(".holaf-chat-block__placeholder").textContent).toBe("Image unavailable");
        expect(block.classList.contains("holaf-chat-block--failed")).toBe(true);
    });

    it("createFileBlock : nom, taille formatée et icône de catégorie", () => {
        const block = createFileBlock({ name: "facture.pdf", size: 1234567, mime: "application/pdf", href: "/f/1", locale: "fr" });
        document.body.appendChild(block);
        expect(block.dataset.category).toBe("pdf");
        expect(block.querySelector(".holaf-chat-block__icon").textContent).toBe("PDF");
        expect(block.querySelector(".holaf-chat-block__name").textContent).toBe("facture.pdf");
        expect(block.querySelector(".holaf-chat-block__size").textContent).toBe("1,2 Mo");
        expect(block.querySelector("a").getAttribute("href")).toBe("/f/1");
        // Taille absente : la carte le DIT au lieu d'afficher 0 o.
        const noSize = createFileBlock({ name: "x.bin", mime: "application/octet-stream" });
        expect(noSize.querySelector(".holaf-chat-block__size").textContent).toBe("Unknown size");
        expect(noSize.querySelector(".holaf-chat-block__icon").textContent).toBe("FILE");
    });

    it("createAckBlock : bulle discrète, texte par défaut ou injecté", () => {
        const block = createAckBlock({});
        expect(block.getAttribute("role")).toBe("note");
        expect(block.textContent).toBe("Done");
        expect(block.classList.contains("holaf-chat-block--ack")).toBe(true);
        const custom = createAckBlock({ text: "Fichier envoyé", labels: { ack: "Done" } });
        expect(custom.textContent).toBe("Fichier envoyé");
    });

    it("createScreenshotBlock : image + hôte de l'URL", () => {
        const block = createScreenshotBlock({ src: "blob:x", url: "https://example.com/page", labels: { screenshot: "Capture" } });
        document.body.appendChild(block);
        expect(block.querySelector(".holaf-chat-block__name").textContent).toBe("Capture");
        expect(block.querySelector(".holaf-chat-block__url").textContent).toBe("https://example.com/page");
        expect(block.getAttribute("data-url")).toBe("https://example.com/page");
        expect(block.dataset.block).toBe("screenshot");
        expect(block.classList.contains("holaf-chat-block--screenshot")).toBe(true);
    });

    it("aucun libellé ni nom d'hôte n'est interprété comme du HTML", () => {
        const block = createFileBlock({ name: '<img src=x onerror="alert(1)">', size: 12 });
        document.body.appendChild(block);
        expect(block.querySelectorAll("img").length).toBe(0);
        expect(block.querySelector(".holaf-chat-block__name").textContent).toBe('<img src=x onerror="alert(1)">');
    });

    it("classes injectées et feuille optionnelle", () => {
        const names = resolveClassNames({ root: "my-block", icon: "my-icon" });
        expect(names.root).toBe("my-block");
        expect(names.file).toBe("holaf-chat-block--file");
        const block = createFileBlock({ name: "a.pdf", size: 1, classNames: { root: "my-block", icon: "my-icon" } });
        expect(block.className).toContain("my-block");
        expect(block.querySelector(".my-icon")).not.toBeNull();
        // ensureCss est idempotent et la feuille est scopée.
        const first = ensureCss(document);
        expect(ensureCss(document)).toBe(first);
        expect(getCss()).toContain(".holaf-chat-block");
        expect(getCss()).not.toContain(":root");
    });
});
