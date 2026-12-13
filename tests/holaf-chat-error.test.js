// Tests — brique HolafChatError (normalisation de codes, description typée,
// carte d'erreur en HTML string sûr, action désactivée par défaut).
import { describe, it, expect } from "vitest";
import HolafChatErrorDefault, {
    VERSION,
    ERROR_CODES,
    CODE_KINDS,
    DEFAULT_LABELS,
    escapeHtml,
    normalizeCode,
    errorMessage,
    describeError,
    renderErrorCard,
    getCss,
} from "../js/chat/holaf-chat-error.js";

describe("HolafChatError — exposition et normalisation", () => {
    it("expose version, codes, API, global et défauts anglais", () => {
        expect(VERSION).toBe("0.1.0");
        expect(HolafChatErrorDefault).toBe(window.HolafChatError);
        expect(ERROR_CODES).toHaveLength(6);
        expect(CODE_KINDS.turn_aborted.retryable).toBe(false);
        expect(DEFAULT_LABELS.retry).toBe("Retry");
        expect(getCss()).toContain(".holaf-chat-error");
        // Codes canoniques et alias ; tout le reste → unknown.
        expect(normalizeCode("stream_idle")).toBe("stream_idle");
        expect(normalizeCode("llm_idle_timeout")).toBe("stream_idle");
        expect(normalizeCode(" Turn_Aborted ")).toBe("turn_aborted");
        expect(normalizeCode("boom")).toBe("unknown");
        expect(normalizeCode(null)).toBe("unknown");
    });

    it("extrait le message affichable (corps serveur puis message local)", () => {
        expect(errorMessage({ data: { error: "srv" }, message: "loc" })).toBe("srv");
        expect(errorMessage({ message: "loc" })).toBe("loc");
        expect(errorMessage("brut")).toBe("brut");
        expect(errorMessage(null)).toBe("");
    });
});

describe("HolafChatError — description typée", () => {
    it("décrit un code connu, retryable ou non, avec titre/message injectables", () => {
        const idle = describeError({ code: "stream_idle", message: "no data for 45 s" });
        expect(idle).toMatchObject({ code: "stream_idle", kind: "idle", retryable: true });
        expect(idle.title).toBe("No response from the model");
        expect(idle.message).toBe("no data for 45 s"); // message réel prioritaire
        expect(describeError({ code: "turn_aborted" })).toMatchObject({ kind: "aborted", retryable: false });
        expect(describeError({ code: "turn_aborted" }).message).toBe("The turn was aborted.");
        // Libellés injectés + statut HTTP dans les params.
        const http = describeError({ code: "http_error", status: 503 }, {
            title: { http_error: "Serveur" },
            message: { http_error: (p) => "HTTP " + p.status },
        });
        expect(http.title).toBe("Serveur");
        expect(http.message).toBe("HTTP 503");
    });

    it("un code INCONNU n'est ni retryable ni perdu", () => {
        const info = describeError({ code: "weird_code", message: "kaput" });
        expect(info).toMatchObject({ code: "unknown", rawCode: "weird_code", kind: "unknown", retryable: false });
        expect(info.message).toBe("kaput");
        expect(info.title).toBe("Unexpected error");
    });
});

describe("HolafChatError — carte HTML", () => {
    it("échappe tout et rend le bouton d'action DÉSACTIVÉ par défaut", () => {
        const html = renderErrorCard({ code: "http_error", message: '<img src=x onerror="alert(1)">' });
        expect(html).toContain('role="alert"');
        expect(html).toContain('data-error-code="http_error"');
        expect(html).not.toContain("<img");
        expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
        expect(html).toContain('data-holaf-chat-error-action="retry"');
        expect(html).toContain("disabled");
        // Action explicitement activée, libellé injecté.
        const on = renderErrorCard({ code: "stream_idle" }, { action: { enabled: true }, labels: { retry: "Réessayer" } });
        expect(on).not.toContain("disabled");
        expect(on).toContain(">Réessayer<");
        // Action désactivée = aucun bouton ; classes/attributs échappés.
        expect(renderErrorCard({ code: "llm_error" }, { action: false })).not.toContain("<button");
        expect(renderErrorCard({ code: "llm_error" }, { className: 'x" y' })).toContain("holaf-chat-error x&quot; y");
        expect(escapeHtml("a&b")).toBe("a&amp;b");
    });
});
