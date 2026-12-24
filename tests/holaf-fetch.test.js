/* Tests HolafFetch — vitest, environnement NODE (pas de DOM requis).
 * ─────────────────────────────────────────────────────────────────────────────
 * fetch est STUBBÉ via vi.stubGlobal — jamais d'appel réseau réel.
 * Couverture : sérialisation get/post, auth enfichable (bearer / csrf /
 * custom), JSON blindé (HTML login → « session expirée »), !res.ok avec
 * body.error, body.detail (FastAPI) et priorité error > detail, err.data.code
 * préservé, timeout (fake timers + AbortController), retry backoff (2
 * tentatives sur 500, PAS de retry sur 404), raw mode (dont timer nettoyé
 * au succès : un flux long n'est pas aborté après les headers), get sans
 * body, body objet → JSON.stringify.
 */
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HolafFetch, HolafFetchError } from "../js/holaf-fetch.js";

// Fabrique une fausse Response JSON (ou texte) avec le statut voulu.
function jsonResponse(data, status = 200, headers = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: Object.assign({ "Content-Type": "application/json" }, headers),
    });
}
function textResponse(text, status = 200, headers = {}) {
    return new Response(text, { status, headers });
}

let fetchMock;

beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers();
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe("HolafFetch — sérialisation", () => {
    it("get : méthode GET, sans body, opts passés", async () => {
        fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
        const data = await HolafFetch.get("/api/x", { headers: { "X-Test": "1" } });
        expect(data).toEqual({ ok: true });
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("/api/x");
        expect(init.method).toBe("GET");
        expect(init.body).toBeUndefined();
        expect(init.headers["X-Test"]).toBe("1");
    });

    it("post : body objet → JSON.stringify + Content-Type application/json", async () => {
        fetchMock.mockResolvedValue(jsonResponse({ id: 1 }));
        await HolafFetch.post("/api/x", { body: { name: "Holaf" } });
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("/api/x");
        expect(init.method).toBe("POST");
        expect(init.body).toBe(JSON.stringify({ name: "Holaf" }));
        expect(init.headers["Content-Type"]).toBe("application/json");
    });

    it("get sans body : un body passé est ignoré", async () => {
        fetchMock.mockResolvedValue(jsonResponse({}));
        await HolafFetch.get("/api/x", { body: { should: "not" } });
        expect(fetchMock.mock.calls[0][1].body).toBeUndefined();
    });
});

describe("HolafFetch — auth enfichable", () => {
    it("bearer : token() appelé à chaque requête, en-tête Authorization", async () => {
        const token = vi.fn().mockReturnValue("tok-123");
        fetchMock.mockResolvedValue(jsonResponse({}));
        await HolafFetch.get("/api/x", { auth: { type: "bearer", token } });
        expect(token).toHaveBeenCalledTimes(1);
        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer tok-123");
    });

    it("csrf : lit le cookie et pose X-CSRF-Token", async () => {
        vi.stubGlobal("document", { cookie: "csrftoken=abc123" });
        fetchMock.mockResolvedValue(jsonResponse({}));
        await HolafFetch.get("/api/x", { auth: { type: "csrf" } });
        expect(fetchMock.mock.calls[0][1].headers["X-CSRF-Token"]).toBe("abc123");
    });

    it("csrf : cookieName personnalisé", async () => {
        vi.stubGlobal("document", { cookie: "mycsrf=xyz" });
        fetchMock.mockResolvedValue(jsonResponse({}));
        await HolafFetch.get("/api/x", { auth: { type: "csrf", cookieName: "mycsrf" } });
        expect(fetchMock.mock.calls[0][1].headers["X-CSRF-Token"]).toBe("xyz");
    });

    it("custom : headers() fusionnés avec ceux de l'hôte", async () => {
        fetchMock.mockResolvedValue(jsonResponse({}));
        await HolafFetch.get("/api/x", {
            headers: { "X-Host": "1" },
            auth: { type: "custom", headers: () => ({ "X-Custom": "2" }) },
        });
        const h = fetchMock.mock.calls[0][1].headers;
        expect(h["X-Host"]).toBe("1");
        expect(h["X-Custom"]).toBe("2");
    });
});

describe("HolafFetch — JSON blindé", () => {
    it("page HTML de login → erreur « session expirée »", async () => {
        fetchMock.mockResolvedValue(
            textResponse("<html><body>authentik sign-in outpost</body></html>", 200, { "Content-Type": "text/html" })
        );
        await expect(HolafFetch.get("/api/x")).rejects.toThrow("session expirée");
    });

    it("réponse non-JSON non-login → erreur avec statut", async () => {
        fetchMock.mockResolvedValue(textResponse("502 Bad Gateway", 502, { "Content-Type": "text/html" }));
        await expect(HolafFetch.get("/api/x")).rejects.toMatchObject({ status: 502 });
    });

    it("!res.ok avec body.error → err.message = body.error ({error} inchangé)", async () => {
        fetchMock.mockResolvedValue(jsonResponse({ error: "Accès refusé" }, 403));
        await expect(HolafFetch.get("/api/x")).rejects.toThrow("Accès refusé");
    });

    it("!res.ok avec body.detail (FastAPI) → err.message = body.detail, corps complet dans err.data", async () => {
        fetchMock.mockResolvedValue(jsonResponse({ detail: "Non authentifié" }, 401));
        try {
            await HolafFetch.get("/api/x");
            expect.unreachable();
        } catch (err) {
            expect(err).toBeInstanceOf(HolafFetchError);
            expect(err.message).toBe("Non authentifié");
            expect(err.status).toBe(401);
            expect(err.data).toEqual({ detail: "Non authentifié" });
        }
    });

    it("priorité : error ET detail présents → error gagne, detail reste dans err.data", async () => {
        fetchMock.mockResolvedValue(
            jsonResponse({ error: "erreur maison", detail: "erreur FastAPI" }, 400)
        );
        try {
            await HolafFetch.get("/api/x");
            expect.unreachable();
        } catch (err) {
            expect(err.message).toBe("erreur maison");
            expect(err.data.detail).toBe("erreur FastAPI");
        }
    });

    it("detail non-string (tableau de validation FastAPI) → message par défaut, corps dans err.data", async () => {
        const validation = { detail: [{ loc: ["body", "name"], msg: "field required" }] };
        fetchMock.mockResolvedValue(jsonResponse(validation, 422));
        try {
            await HolafFetch.get("/api/x");
            expect.unreachable();
        } catch (err) {
            expect(err.message).toBe("erreur serveur (statut 422)");
            expect(err.data).toEqual(validation);
        }
    });

    // ─── Réponses sans corps : null, PAS une erreur ─────────────────────────
    // Un statut « sans contenu » n'est pas une « réponse non-JSON » : avant ce
    // correctif, un DELETE répondant 204 levait « réponse non-JSON (statut 204) »
    // alors que res.ok était true.
    it("DELETE 204 No Content → null, aucune exception", async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
        await expect(HolafFetch.request("/api/x", { method: "DELETE" })).resolves.toBeNull();
    });

    it("204 avec Content-Type JSON et aucun corps → null", async () => {
        fetchMock.mockResolvedValue(
            new Response(null, { status: 204, headers: { "Content-Type": "application/json" } })
        );
        await expect(HolafFetch.request("/api/x", { method: "DELETE" })).resolves.toBeNull();
    });

    it("205 Reset Content → null", async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 205 }));
        await expect(HolafFetch.request("/api/x", { method: "POST" })).resolves.toBeNull();
    });

    it("304 Not Modified → null", async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 304 }));
        await expect(HolafFetch.request("/api/x", { method: "GET" })).resolves.toBeNull();
    });

    it("200 + Content-Type JSON + corps vide → null", async () => {
        fetchMock.mockResolvedValue(
            new Response("", { status: 200, headers: { "Content-Type": "application/json" } })
        );
        await expect(HolafFetch.get("/api/x")).resolves.toBeNull();
    });

    it("200 + corps JSON réduit à des espaces → null", async () => {
        fetchMock.mockResolvedValue(
            new Response("   \n\t ", { status: 200, headers: { "Content-Type": "application/json" } })
        );
        await expect(HolafFetch.get("/api/x")).resolves.toBeNull();
    });

    it("200 + JSON malformé (corps NON vide) → lève toujours", async () => {
        fetchMock.mockResolvedValue(
            new Response('{"a": 1', { status: 200, headers: { "Content-Type": "application/json" } })
        );
        await expect(HolafFetch.get("/api/x")).rejects.toThrow("réponse JSON illisible");
    });

    it("200 + JSON valide → objet parsé (comportement inchangé)", async () => {
        fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
        await expect(HolafFetch.get("/api/x")).resolves.toEqual({ ok: true });
    });

    it("non-JSON 5xx avec corps vide → erreur « non-JSON » (pas de null silencieux)", async () => {
        fetchMock.mockResolvedValue(new Response("", { status: 502, headers: { "Content-Type": "text/html" } }));
        await expect(HolafFetch.get("/api/x")).rejects.toMatchObject({ status: 502 });
    });

    it("err.data.code préservé (ex. GIT_AUTH_REQUIRED)", async () => {
        fetchMock.mockResolvedValue(jsonResponse({ error: "auth", code: "GIT_AUTH_REQUIRED" }, 401));
        try {
            await HolafFetch.get("/api/x");
            expect.unreachable();
        } catch (err) {
            expect(err).toBeInstanceOf(HolafFetchError);
            expect(err.status).toBe(401);
            expect(err.data.code).toBe("GIT_AUTH_REQUIRED");
        }
    });
});

describe("HolafFetch — timeout & retry", () => {
    it("timeout : AbortController aborté → erreur « timeout »", async () => {
        // fetch rejette quand le signal est aborté (simule le comportement natif).
        fetchMock.mockImplementation((_url, init) =>
            new Promise((_resolve, reject) => {
                init.signal.addEventListener("abort", () => reject(new Error("Aborted")));
            })
        );
        const p = HolafFetch.get("/api/x", { timeout: 1000 });
        const assertion = expect(p).rejects.toThrow("timeout");
        vi.advanceTimersByTime(1000);
        await assertion;
    });

    it("raw : timer nettoyé au succès — un flux long n'est pas aborté après les headers", async () => {
        // Simule un VRAI fetch : le corps de la réponse est lié au signal —
        // un abort après réception des headers erreur le flux (stream).
        fetchMock.mockImplementation((_url, init) => {
            const stream = new ReadableStream({
                start(controller) {
                    controller.enqueue(new TextEncoder().encode("chunk-1"));
                    init.signal.addEventListener("abort", () =>
                        controller.error(new Error("SignalAbort"))
                    );
                },
            });
            return Promise.resolve(
                new Response(stream, { status: 200, headers: { "Content-Type": "application/octet-stream" } })
            );
        });

        const out = await HolafFetch.get("/api/stream", { raw: true, timeout: 1000 });
        expect(out.status).toBe(200);

        // Bien APRÈS le timeout (1 s) : si le timer n'était pas nettoyé au
        // succès, le controller aurait aborté → le flux ci-dessous serait
        // erreur au lieu de livrer ses données.
        vi.advanceTimersByTime(60_000);

        const reader = out.body.getReader();
        const { value } = await reader.read();
        expect(new TextDecoder().decode(value)).toBe("chunk-1");
        // Le signal combiné (timeout + signal externe) n'a pas été aborté.
        expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
    });

    it("raw : le timeout couvre toujours la réponse initiale (headers lents)", async () => {
        // La combinaison signal+timeout doit rester opérante en raw.
        fetchMock.mockImplementation((_url, init) =>
            new Promise((_resolve, reject) => {
                init.signal.addEventListener("abort", () => reject(new Error("Aborted")));
            })
        );
        const p = HolafFetch.get("/api/x", { raw: true, timeout: 1000 });
        const assertion = expect(p).rejects.toThrow("timeout");
        vi.advanceTimersByTime(1000);
        await assertion;
    });

    it("retry : 2 tentatives sur 500 (backoff), puis succès", async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse({ error: "boom" }, 500))
            .mockResolvedValueOnce(jsonResponse({ ok: true }));
        const p = HolafFetch.get("/api/x", { retry: { attempts: 2, backoffMs: 300 } });
        // 1re tentative → 500 → backoff (300 + jitter ≤ 360 ms) → 2e tentative
        await vi.advanceTimersByTimeAsync(2000);
        const data = await p;
        expect(data).toEqual({ ok: true });
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("PAS de retry sur 404 (4xx)", async () => {
        fetchMock.mockResolvedValue(jsonResponse({ error: "introuvable" }, 404));
        await expect(HolafFetch.get("/api/x", { retry: { attempts: 3, backoffMs: 100 } }))
            .rejects.toMatchObject({ status: 404 });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("retry sur erreur réseau", async () => {
        fetchMock
            .mockRejectedValueOnce(new TypeError("fetch failed"))
            .mockResolvedValueOnce(jsonResponse({ ok: true }));
        const p = HolafFetch.get("/api/x", { retry: { attempts: 2, backoffMs: 100 } });
        await vi.advanceTimersByTimeAsync(2000);
        await expect(p).resolves.toEqual({ ok: true });
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});

describe("HolafFetch — divers", () => {
    it("raw: true → renvoie la Response brute", async () => {
        const res = jsonResponse({ ok: true });
        fetchMock.mockResolvedValue(res);
        const out = await HolafFetch.get("/api/x", { raw: true });
        expect(out).toBe(res);
    });

    it("on.status : handler appelé avec le statut", async () => {
        const onStatus = vi.fn();
        fetchMock.mockResolvedValue(jsonResponse({}, 201));
        await HolafFetch.post("/api/x", { on: { status: onStatus } });
        expect(onStatus).toHaveBeenCalledWith(201);
    });

    it("version exposée (0.2.2)", () => {
        expect(HolafFetch.version).toBe("0.2.2");
    });

    it("HolafFetchError est une instance de Error avec name", async () => {
        fetchMock.mockResolvedValue(jsonResponse({ error: "x" }, 500));
        try {
            await HolafFetch.get("/api/x");
            expect.unreachable();
        } catch (err) {
            expect(err).toBeInstanceOf(Error);
            expect(err.name).toBe("HolafFetchError");
        }
    });
});

describe("HolafFetch — forward des options natives (v0.2.0)", () => {
    it("forwarde cache:'no-store' au fetch natif", async () => {
        fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
        await HolafFetch.get("/api/x", { cache: "no-store" });
        expect(fetchMock.mock.calls[0][1].cache).toBe("no-store");
    });

    it("forwarde toutes les options natives fournies", async () => {
        fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
        await HolafFetch.get("/api/x", {
            cache: "no-cache",
            priority: "high",
            mode: "cors",
            redirect: "follow",
            credentials: "include",
            integrity: "sha256-abc",
            referrer: "https://example.com",
            referrerPolicy: "no-referrer",
            keepalive: true,
            duplex: "half",
        });
        const init = fetchMock.mock.calls[0][1];
        expect(init.cache).toBe("no-cache");
        expect(init.priority).toBe("high");
        expect(init.mode).toBe("cors");
        expect(init.redirect).toBe("follow");
        expect(init.credentials).toBe("include");
        expect(init.integrity).toBe("sha256-abc");
        expect(init.referrer).toBe("https://example.com");
        expect(init.referrerPolicy).toBe("no-referrer");
        expect(init.keepalive).toBe(true);
        expect(init.duplex).toBe("half");
    });

    it("les options réservées ne sont pas forwardées (method/headers/body/signal)", async () => {
        fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
        await HolafFetch.post("/api/x", { body: { a: 1 }, headers: { "X-H": "1" } });
        const init = fetchMock.mock.calls[0][1];
        // method/headers/body sont gérés par le wrapper (présents mais pas en
        // tant qu'options natives brutes) ; signal est le controller interne.
        expect(init.method).toBe("POST");
        expect(init.headers["X-H"]).toBe("1");
        expect(init.body).toBe(JSON.stringify({ a: 1 }));
        expect(init.signal).toBeTruthy();
        // Aucune option native non fournie ne doit apparaître.
        expect(init.cache).toBeUndefined();
        expect(init.mode).toBeUndefined();
        expect(init.credentials).toBeUndefined();
    });
});

describe("HolafFetch — configure() (v0.2.0)", () => {
    it("configure({timeout}) → request utilise le défaut global", async () => {
        HolafFetch.configure({ timeout: 5000 });
        fetchMock.mockImplementation((_url, init) =>
            new Promise((_resolve, reject) => {
                init.signal.addEventListener("abort", () => reject(new Error("Aborted")));
            })
        );
        const p = HolafFetch.get("/api/x");
        const assertion = expect(p).rejects.toThrow("timeout");
        vi.advanceTimersByTime(5000);
        await assertion;
        HolafFetch.configure({ timeout: undefined }); // reset
    });

    it("override per-request prioritaire sur configure()", async () => {
        HolafFetch.configure({ timeout: 5000 });
        fetchMock.mockImplementation((_url, init) =>
            new Promise((_resolve, reject) => {
                init.signal.addEventListener("abort", () => reject(new Error("Aborted")));
            })
        );
        // timeout explicite 1000 < 5000 : la requête timeout à 1000.
        const p = HolafFetch.get("/api/x", { timeout: 1000 });
        const assertion = expect(p).rejects.toThrow("timeout");
        vi.advanceTimersByTime(1000);
        await assertion;
        HolafFetch.configure({ timeout: undefined }); // reset
    });

    it("configure({retry}) → défaut global de retry, override per-request", async () => {
        HolafFetch.configure({ retry: { attempts: 2, backoffMs: 100 } });
        fetchMock
            .mockResolvedValueOnce(jsonResponse({ error: "boom" }, 500))
            .mockResolvedValueOnce(jsonResponse({ ok: true }));
        const p = HolafFetch.get("/api/x");
        await vi.advanceTimersByTimeAsync(2000);
        await expect(p).resolves.toEqual({ ok: true });
        expect(fetchMock).toHaveBeenCalledTimes(2);

        // override per-request : retry:{attempts:1} désactive le retry global.
        fetchMock.mockReset();
        fetchMock.mockResolvedValue(jsonResponse({ error: "boom" }, 500));
        await expect(HolafFetch.get("/api/x", { retry: { attempts: 1 } })).rejects.toMatchObject({ status: 500 });
        expect(fetchMock).toHaveBeenCalledTimes(1);
        HolafFetch.configure({ retry: null }); // reset
    });

    it("configure() retourne la config courante", () => {
        const before = HolafFetch.configure({ timeout: 1234, retry: { attempts: 3, backoffMs: 50 } });
        expect(before.timeout).toBe(1234);
        expect(before.retry).toEqual({ attempts: 3, backoffMs: 50 });
        // le retour est une copie : le muter ne corrompt pas la config interne
        before.retry.attempts = 99;
        const after = HolafFetch.configure({});
        expect(after.retry.attempts).toBe(3);
        HolafFetch.configure({ timeout: undefined, retry: null }); // reset
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// 0.2.2 — correctifs d'audit : fuite d'écouteur AbortSignal (BUG 2),
// annulation externe jamais réessayée (bug secondaire 8), jitter ±10 % réel
// (bug secondaire 9).
describe("HolafFetch 0.2.2 — AbortSignal, annulation externe, jitter", () => {
    it("N requêtes réussies sur le MÊME AbortSignal ne laissent AUCUN écouteur", async () => {
        const controller = new AbortController();
        const add = vi.spyOn(controller.signal, "addEventListener");
        const remove = vi.spyOn(controller.signal, "removeEventListener");

        const N = 5;
        for (let i = 0; i < N; i++) {
            fetchMock.mockResolvedValueOnce(jsonResponse({ i }));
            await HolafFetch.get("/api/x", { signal: controller.signal });
        }

        expect(add).toHaveBeenCalledTimes(N);
        expect(remove).toHaveBeenCalledTimes(N);
        // aucun écouté restant (le signal n'a pas été déclenché)
        expect(controller.signal.aborted).toBe(false);
    });

    it("en raw:true l'écouteur externe SURVIT au retour (flux coupable)", async () => {
        const controller = new AbortController();
        const remove = vi.spyOn(controller.signal, "removeEventListener");
        fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

        const res = await HolafFetch.get("/api/stream", { raw: true, signal: controller.signal });
        expect(res.status).toBe(200);
        expect(remove).not.toHaveBeenCalled();
    });

    it("un abort externe n'est PAS réessayé et lève aborted:true", async () => {
        const controller = new AbortController();
        fetchMock.mockImplementation((_url, init) => new Promise((_res, rej) => {
            init.signal.addEventListener("abort", () => {
                const e = new Error("aborted");
                e.name = "AbortError";
                rej(e);
            });
            // l'appelant annule pendant la requête
            setTimeout(() => controller.abort(), 5);
        }));

        const p = HolafFetch.get("/api/x", {
            signal: controller.signal,
            retry: { attempts: 3, backoffMs: 10 },
        });
        const assertion = expect(p).rejects.toMatchObject({ name: "HolafFetchError", aborted: true });
        await vi.advanceTimersByTimeAsync(50);
        await assertion;
        expect(fetchMock).toHaveBeenCalledTimes(1); // AUCUN retry
    });

    it("un signal déjà annulé échoue immédiatement (aborted:true)", async () => {
        const controller = new AbortController();
        controller.abort();
        fetchMock.mockImplementation((_url, init) => {
            if (init.signal.aborted) {
                const e = new Error("aborted");
                e.name = "AbortError";
                return Promise.reject(e);
            }
            return Promise.resolve(jsonResponse({ ok: true }));
        });
        await expect(
            HolafFetch.get("/api/x", { signal: controller.signal, retry: { attempts: 3, backoffMs: 10 } })
        ).rejects.toMatchObject({ aborted: true });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("le backoff est centré sur exp (±10 % réel, pas +0..+20 %)", async () => {
        // On force le jitter aux bornes par mock de Math.random.
        HolafFetch.configure({ timeout: 0 });
        const randomSpy = vi.spyOn(Math, "random");
        const delays = [];
        const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");

        for (const r of [0, 0.5, 1]) {
            randomSpy.mockReturnValue(r);
            fetchMock.mockReset();
            fetchMock.mockResolvedValueOnce(jsonResponse({ error: "boom" }, 500))
                     .mockResolvedValueOnce(jsonResponse({ ok: true }));
            setTimeoutSpy.mockClear();
            const p = HolafFetch.get("/api/x", { retry: { attempts: 2, backoffMs: 1000 } });
            await vi.advanceTimersByTimeAsync(3000);
            await p;
            const ms = setTimeoutSpy.mock.calls.map((c) => c[1]).filter((d) => d >= 500);
            delays.push(ms[0]);
        }
        randomSpy.mockRestore();
        setTimeoutSpy.mockRestore();
        HolafFetch.configure({ timeout: undefined, retry: null });
        // exp = 1000 (attempt 0) → 900, 1000, 1100
        expect(delays[0]).toBe(900);
        expect(delays[1]).toBe(1000);
        expect(delays[2]).toBe(1100);
    });
});
