// Tests — brique HolafImageEditor (noyau de calcul + schéma .edt, sans DOM).
// Runner vitest/jsdom. La brique ne touche ni au DOM ni au réseau : tests purs,
// sauf le test « surface fermée » qui lit la SOURCE du fichier pour vérifier
// qu'aucune API d'hôte n'y a été introduite.
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import HolafImageEditor, {
    VERSION,
    version,
    EDIT_SCHEMA_VERSION,
    ZONE_KEYS,
    TONAL_TYPES,
    SPATIAL_TYPES,
    MASK_TYPE,
    NEUTRAL_VALUES,
    CONTROL_TYPES,
    CONTROL_LIMITS,
    VALIDATION_CODES,
    CONTROLS_EXPORT,
    ZONE_WEIGHTS,
    HUE_SHIFT_TABLE,
    normalizeEdits,
    migrateControl,
    validateEdits,
    buildPipeline,
    resolveCrop,
    zoneWeight,
    applyTonalPasses,
    applySpatial,
    compositeMask,
    render,
    PARITY_SPEC,
    PARITY_CASES,
    renderParityCase,
} from "../js/holaf-image-editor.js";

// ─────────────────────────────────────────────────────────────────────────────
// Aides de test (aucune dépendance à la brique au-delà de son contrat public)
// ─────────────────────────────────────────────────────────────────────────────

/** Image unie RGBA. */
function flat(value, w, h, alpha = 255) {
    const buf = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < buf.length; i += 4) {
        buf[i] = value; buf[i + 1] = value; buf[i + 2] = value; buf[i + 3] = alpha;
    }
    return buf;
}

/** Image dont le canal R (et G, B) vaut x : pratique pour le pixelate. */
function rampX(w, h) {
    const buf = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
            const i = (y * w + x) * 4;
            buf[i] = x * 16; buf[i + 1] = x * 16; buf[i + 2] = x * 16; buf[i + 3] = 255;
        }
    }
    return buf;
}

/** Canal R de chaque pixel, ligne par ligne (tableau de nombres). */
function redChannel(rgba) {
    const out = [];
    for (let i = 0; i < rgba.length; i += 4) out.push(rgba[i]);
    return out;
}

/** Canal alpha de chaque pixel. */
function alphaChannel(rgba) {
    const out = [];
    for (let i = 3; i < rgba.length; i += 4) out.push(rgba[i]);
    return out;
}

const sha256 = (bytes) => createHash("sha256").update(Buffer.from(bytes)).digest("hex");

/** Contrôle zonal minimal. */
function zonal(id, type, zones) {
    return { id, type, zones };
}

// ─────────────────────────────────────────────────────────────────────────────

describe("HolafImageEditor — schéma & métadonnées", () => {
    it("expose la version de brique et l'alias `version`", () => {
        expect(VERSION).toBe("0.1.0");
        expect(version).toBe(VERSION);
    });

    it("expose le schéma .edt v2 (clé `v`) et les quatre bandes dans l'ordre normatif", () => {
        expect(EDIT_SCHEMA_VERSION).toBe(2);
        expect(ZONE_KEYS).toEqual(["all", "shadows", "midtones", "highlights"]);
        expect(TONAL_TYPES).toEqual(["brightness", "contrast", "saturation", "hue"]);
        expect(SPATIAL_TYPES).toEqual(["blur", "pixelate", "vignette", "sharpen"]);
        expect(MASK_TYPE).toBe("mask");
        expect(NEUTRAL_VALUES).toEqual({ brightness: 1, contrast: 1, saturation: 1, hue: 0 });
    });

    it("expose les limites de charge exactes", () => {
        expect(CONTROL_LIMITS).toEqual({
            maxControls: 32,
            maxMasks: 8,
            maxMaskBytes: 2097152,
            maxMaskSide: 4096,
            maxEditPixels: 24000000,
        });
    });

    it("expose les six codes de validation stables", () => {
        expect([...VALIDATION_CODES].sort()).toEqual([
            "bad_crop",
            "duplicate_id",
            "mask_ref_unknown",
            "out_of_bounds",
            "too_many_controls",
            "unknown_type",
        ]);
    });

    it("CONTROLS_EXPORT est sérialisable tel quel et porte les huit types et les bornes", () => {
        const roundTrip = JSON.parse(JSON.stringify(CONTROLS_EXPORT));
        expect(roundTrip.schemaVersion).toBe(2);
        expect(roundTrip.zoneKeys).toEqual([...ZONE_KEYS]);
        expect(roundTrip.limits).toEqual({ ...CONTROL_LIMITS });
        expect(roundTrip.controls).toHaveLength(8);
        expect(roundTrip.controls.map((c) => c.id)).toEqual([
            "brightness", "contrast", "saturation", "hue", "blur", "pixelate", "vignette", "sharpen",
        ]);
        for (const ctrl of roundTrip.controls) {
            expect(typeof ctrl.min).toBe("number");
            expect(typeof ctrl.max).toBe("number");
            expect(ctrl.neutral).toBeGreaterThanOrEqual(ctrl.min);
            expect(ctrl.neutral).toBeLessThanOrEqual(ctrl.max);
            expect(["zones", "value"]).toContain(ctrl.model);
        }
    });

    it("CONTROL_TYPES est gelé (métadonnées immuables)", () => {
        expect(Object.isFrozen(CONTROL_TYPES)).toBe(true);
        expect(Object.isFrozen(CONTROL_TYPES[0])).toBe(true);
        expect(Object.isFrozen(CONTROL_LIMITS)).toBe(true);
    });

    it("l'export par défaut porte la surface complète", () => {
        expect(HolafImageEditor.VERSION).toBe(VERSION);
        for (const key of [
            "normalizeEdits", "migrateControl", "validateEdits", "buildPipeline", "resolveCrop",
            "zoneWeight", "applyTonalPasses", "applySpatial", "compositeMask", "render",
            "PARITY_SPEC", "PARITY_CASES", "renderParityCase", "CONTROLS_EXPORT",
        ]) {
            expect(HolafImageEditor[key]).toBeDefined();
        }
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("HolafImageEditor — migration v1 → v2 (reprise des cas du pack)", () => {
    it("v1 {'value':1.2,'range':'all'} → zones.all (les autres bandes restent neutres)", () => {
        const migrated = migrateControl({ id: "c_1", type: "brightness", value: 1.2, range: "all" });
        expect(migrated).toEqual({
            id: "c_1",
            type: "brightness",
            zones: { all: 1.2, shadows: 1, midtones: 1, highlights: 1 },
        });
        expect("value" in migrated).toBe(false);
        expect("range" in migrated).toBe(false);
    });

    it("v1 'shadows' → zones.shadows, value/range retirés", () => {
        const migrated = migrateControl({ id: "c_2", type: "contrast", value: 1.5, range: "shadows" });
        expect(migrated.zones).toEqual({ all: 1, shadows: 1.5, midtones: 1, highlights: 1 });
    });

    it("v1 'highlights' sur hue → neutre 0 pour les trois autres bandes", () => {
        const migrated = migrateControl({ id: "c_4", type: "hue", value: 30, range: "highlights" });
        expect(migrated.zones).toEqual({ all: 0, shadows: 0, midtones: 0, highlights: 30 });
    });

    it("un type spatial garde `value` et perd `range`", () => {
        expect(migrateControl({ id: "c_3", type: "blur", value: 8, range: "shadows" }))
            .toEqual({ id: "c_3", type: "blur", value: 8 });
    });

    it("un contrôle mask garde `value` (feather) et `file`, perd `range`", () => {
        expect(migrateControl({ id: "m_1", type: "mask", value: 12, range: "all", file: "edit/x.png" }))
            .toEqual({ id: "m_1", type: "mask", value: 12, file: "edit/x.png" });
    });

    it("un `range` inconnu, vide ou non-chaîne retombe sur 'all' : la valeur n'est JAMAIS perdue", () => {
        expect(migrateControl({ id: "c_7", type: "brightness", value: 1.7, range: "SHADOWS" }).zones.all).toBe(1.7);
        expect(migrateControl({ id: "c_8", type: "contrast", value: 1.4, range: "" }).zones.all).toBe(1.4);
        expect(migrateControl({ id: "c_9", type: "brightness", value: 0.6, range: 42 }).zones.all).toBe(0.6);
        const mids = migrateControl({ id: "c_10", type: "hue", value: 45, range: "mids" });
        expect(mids.zones).toEqual({ all: 45, shadows: 0, midtones: 0, highlights: 0 });
    });

    it("la migration est IDEMPOTENTE et conserve les champs inconnus", () => {
        const once = migrateControl({ id: "c_5", type: "saturation", value: 0.8, range: "midtones", foo: "bar", enabled: true });
        const twice = migrateControl(once);
        expect(twice).toEqual(once);
        expect(once.foo).toBe("bar");
        expect(once.enabled).toBe(true);
        const alreadyV2 = { id: "c_6", type: "brightness", zones: { all: 1.2, shadows: 1.5, midtones: 1.1, highlights: 1.3 } };
        expect(migrateControl(alreadyV2)).toEqual(alreadyV2);
    });

    it("normalizeEdits pose v:2, conserve les autres champs et ne mute pas l'entrée", () => {
        const state = {
            controls: [
                { id: "c_1", type: "brightness", value: 1.2, range: "all" },
                { id: "c_2", type: "blur", value: 8, range: "shadows" },
                { id: "m_1", type: "mask", value: 12, file: "edit/x_mask_m_1.png" },
            ],
            targetFps: 30,
            playbackRate: 1.0,
            interpolate: false,
            crop: { x: 0, y: 0, w: 1, h: 1 },
            customUnknown: { keep: true },
        };
        const copy = JSON.parse(JSON.stringify(state));
        const saved = normalizeEdits(state);
        expect(state).toEqual(copy); // entrée intacte
        expect(saved.v).toBe(EDIT_SCHEMA_VERSION);
        expect(saved.customUnknown.keep).toBe(true);
        expect(saved.targetFps).toBe(30);
        expect(saved.playbackRate).toBe(1.0);
        expect(saved.interpolate).toBe(false);
        expect(saved.crop).toEqual({ x: 0, y: 0, w: 1, h: 1 });
        expect(saved.controls[0]).toEqual({
            id: "c_1", type: "brightness", zones: { all: 1.2, shadows: 1, midtones: 1, highlights: 1 },
        });
        expect(saved.controls[1]).toEqual({ id: "c_2", type: "blur", value: 8 });
        expect(saved.controls[2]).toEqual({ id: "m_1", type: "mask", value: 12, file: "edit/x_mask_m_1.png" });
    });

    it("normalizeEdits est idempotent (deux passes = une passe)", () => {
        const state = { controls: [{ id: "c_1", type: "contrast", value: 1.4, range: "" }], v: 1 };
        const once = normalizeEdits(state);
        expect(normalizeEdits(once)).toEqual(once);
    });

    it("convertit le format plat historique quand `controls` est ABSENT", () => {
        const migrated = normalizeEdits({ brightness: 1.2, brightnessRange: "shadows", crop: { x: 0, y: 0, w: 1, h: 1 } });
        expect(migrated.v).toBe(2);
        expect(migrated.brightness).toBeUndefined();
        expect(migrated.brightnessRange).toBeUndefined();
        expect(migrated.controls).toEqual([{
            id: "c_1", type: "brightness", zones: { all: 1, shadows: 1.2, midtones: 1, highlights: 1 },
        }]);
    });

    it("ignore le format plat quand `controls` est PRÉSENT (règle du rendu serveur)", () => {
        const migrated = normalizeEdits({ brightness: 1.9, controls: [] });
        expect(migrated.controls).toEqual([]);
        expect(migrated.brightness).toBe(1.9);
    });

    it("rend tel quel un état non-objet (jamais d'exception)", () => {
        expect(normalizeEdits(null)).toBe(null);
        expect(normalizeEdits("nope")).toBe("nope");
        expect(normalizeEdits(42)).toBe(42);
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("HolafImageEditor — validateEdits (un cas par code)", () => {
    const okState = () => ({
        v: 2,
        controls: [
            zonal("c_1", "brightness", { all: 1.2 }),
            { id: "c_2", type: "blur", value: 4 },
            { id: "m_1", type: "mask", value: 2, file: "edit/m.png" },
        ],
        crop: { x: 0, y: 0, w: 1, h: 1 },
    });

    it("valide un état sain", () => {
        const res = validateEdits(okState());
        expect(res.ok).toBe(true);
        expect(res.errors).toEqual([]);
    });

    it("too_many_controls : plus de 32 contrôles", () => {
        const controls = [];
        for (let i = 0; i < CONTROL_LIMITS.maxControls + 1; i += 1) controls.push({ id: `c_${i}`, type: "blur", value: 1 });
        const res = validateEdits({ v: 2, controls });
        expect(res.ok).toBe(false);
        expect(res.errors.map((e) => e.code)).toContain("too_many_controls");
    });

    it("too_many_controls : plus de 8 masques", () => {
        const controls = [];
        for (let i = 0; i < CONTROL_LIMITS.maxMasks + 1; i += 1) {
            controls.push({ id: `m_${i}`, type: "mask", value: 0, file: `edit/m_${i}.png` });
        }
        const res = validateEdits({ v: 2, controls });
        expect(res.errors.map((e) => e.code)).toContain("too_many_controls");
    });

    it("unknown_type : type inconnu et contrôle illisible", () => {
        const res = validateEdits({ v: 2, controls: [{ id: "c_1", type: "glow", value: 2 }, 42] });
        const unknown = res.errors.filter((e) => e.code === "unknown_type");
        expect(unknown).toHaveLength(2);
        expect(unknown[0].path).toBe("controls[0].type");
    });

    it("out_of_bounds : valeur de bande hors bornes et valeur globale hors bornes", () => {
        const res = validateEdits({
            v: 2,
            controls: [
                zonal("c_1", "brightness", { all: 5 }),
                { id: "c_2", type: "blur", value: 500 },
            ],
        });
        const oob = res.errors.filter((e) => e.code === "out_of_bounds");
        expect(oob).toHaveLength(2);
        expect(oob.map((e) => e.path)).toEqual(["controls[0].zones.all", "controls[1].value"]);
    });

    it("out_of_bounds : image au-delà de maxEditPixels", () => {
        const res = validateEdits(okState(), { w: 6000, h: 5000 });
        expect(res.errors.map((e) => e.code)).toContain("out_of_bounds");
        expect(res.ok).toBe(false);
    });

    it("bad_crop : objet de recadrage invalide", () => {
        const zero = validateEdits({ v: 2, controls: [], crop: { x: 0, y: 0, w: 0, h: 1 } });
        expect(zero.errors.map((e) => e.code)).toContain("bad_crop");
        const outside = validateEdits({ v: 2, controls: [], crop: { x: 2, y: 0, w: 1, h: 1 } });
        expect(outside.errors.map((e) => e.path)).toContain("crop.x");
        const notObject = validateEdits({ v: 2, controls: [], crop: 12 });
        expect(notObject.errors.map((e) => e.code)).toContain("bad_crop");
    });

    it("duplicate_id : deux contrôles partagent le même id", () => {
        const res = validateEdits({ v: 2, controls: [{ id: "c_1", type: "blur", value: 1 }, { id: "c_1", type: "sharpen", value: 1 }] });
        expect(res.errors.map((e) => e.code)).toEqual(["duplicate_id"]);
        expect(res.errors[0].path).toBe("controls[1].id");
    });

    it("mask_ref_unknown : masque sans fichier ou non fourni", () => {
        const noFile = validateEdits({ v: 2, controls: [{ id: "m_1", type: "mask", value: 0 }] });
        expect(noFile.errors.map((e) => e.code)).toEqual(["mask_ref_unknown"]);
        const notProvided = validateEdits(
            { v: 2, controls: [{ id: "m_1", type: "mask", value: 0, file: "edit/absent.png" }] },
            { maskIds: ["edit/present.png"] },
        );
        expect(notProvided.errors.map((e) => e.code)).toEqual(["mask_ref_unknown"]);
    });

    it("ne lève jamais, même sur une entrée absurde", () => {
        expect(() => validateEdits(null)).not.toThrow();
        expect(validateEdits(null).ok).toBe(false);
        expect(validateEdits([]).ok).toBe(false);
        expect(validateEdits({ v: 2, controls: "nope" }).ok).toBe(false);
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("HolafImageEditor — poids de bandes (table de 256 entrées)", () => {
    const table = (zone) => {
        const out = [];
        for (let l = 0; l < 256; l += 1) out.push(zoneWeight(l, zone));
        return out;
    };

    it("chaque bande produit INTÉGRALEMENT 256 valeurs, toutes dans [0,255]", () => {
        for (const zone of ZONE_KEYS) {
            const values = table(zone);
            expect(values).toHaveLength(256);
            for (const v of values) {
                expect(Number.isInteger(v)).toBe(true);
                expect(v).toBeGreaterThanOrEqual(0);
                expect(v).toBeLessThanOrEqual(255);
            }
            expect(ZONE_WEIGHTS[zone]).toHaveLength(256);
        }
    });

    it("bande 'all' : effet plein partout", () => {
        expect(table("all").every(() => true)).toBe(true);
        expect(new Set(table("all"))).toEqual(new Set([255]));
    });

    it("bande 'shadows' : profil épinglé (/127, pas /128)", () => {
        // 0 → 255 ; 1 → 253 (un /128 donnerait 251) ; 64 → 126 ; 127 → 0.
        expect(zoneWeight(0, "shadows")).toBe(255);
        expect(zoneWeight(1, "shadows")).toBe(253);
        expect(zoneWeight(64, "shadows")).toBe(126);
        expect(zoneWeight(126, "shadows")).toBe(2);
        expect(zoneWeight(127, "shadows")).toBe(0);
        expect(zoneWeight(128, "shadows")).toBe(0);
        expect(zoneWeight(255, "shadows")).toBe(0);
    });

    it("bande 'midtones' : montée 64→127, descente 127→192", () => {
        expect(zoneWeight(63, "midtones")).toBe(0);
        expect(zoneWeight(64, "midtones")).toBe(0);
        expect(zoneWeight(65, "midtones")).toBe(4);
        expect(zoneWeight(126, "midtones")).toBe(251); // un /64 donnerait 247
        expect(zoneWeight(127, "midtones")).toBe(255);
        expect(zoneWeight(191, "midtones")).toBe(4);
        expect(zoneWeight(192, "midtones")).toBe(0);
    });

    it("bande 'highlights' : montée 128→255", () => {
        expect(zoneWeight(127, "highlights")).toBe(0);
        expect(zoneWeight(128, "highlights")).toBe(0);
        expect(zoneWeight(129, "highlights")).toBe(2);
        expect(zoneWeight(192, "highlights")).toBe(129); // un /128 donnerait 128
        expect(zoneWeight(255, "highlights")).toBe(255);
    });

    it("borne la luminance et tolère une bande inconnue (effet plein)", () => {
        expect(zoneWeight(-10, "shadows")).toBe(255);
        expect(zoneWeight(999, "highlights")).toBe(255);
        expect(zoneWeight(128, "inconnue")).toBe(255);
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("HolafImageEditor — vignette analytique (valeur calculée à la main)", () => {
    const vig = (value, w = 4, h = 4, base = 200) =>
        render(flat(base, w, h), w, h, { v: 2, controls: [{ id: "c_1", type: "vignette", value }] }).rgba;

    it("4×4 uni à 200, vignette 0.5 : centre intact, coin et bords calculés à la main", () => {
        // coin (0,0) : d = 4344 → a = 145 → m = 51 → rdiv(200·204, 255) = 160
        // bord (1,0) : d = 3071 → a = 56  → m = 19 → rdiv(200·236, 255) = 185 ? (voir ci-dessous)
        // centre (1,1) : d = 1448 < 2253 → a = 0 → pixel inchangé (200)
        const out = redChannel(vig(0.5));
        expect(out).toEqual([
            160, 181, 181, 160,
            181, 200, 200, 181,
            181, 200, 200, 181,
            160, 181, 181, 160,
        ]);
    });

    it("le centre reste STRICTEMENT intact quelle que soit l'intensité", () => {
        for (const value of [0.25, 0.5, 1]) {
            const out = redChannel(vig(value, 5, 5, 200));
            expect(out[2 * 5 + 2]).toBe(200);
        }
    });

    it("une intensité nulle ne change rien et l'alpha est conservé", () => {
        const src = flat(200, 4, 4, 128);
        const out = render(src, 4, 4, { v: 2, controls: [{ id: "c_1", type: "vignette", value: 0 }] }).rgba;
        expect(redChannel(out)).toEqual(redChannel(src));
        expect(alphaChannel(out)).toEqual(alphaChannel(src));
    });

    it("le noir et le blanc restent dans les bornes (aucun dépassement)", () => {
        for (const base of [0, 255]) {
            const out = redChannel(vig(1, 4, 4, base));
            expect(Math.min(...out)).toBeGreaterThanOrEqual(0);
            expect(Math.max(...out)).toBeLessThanOrEqual(255);
            expect(out[0]).toBeLessThanOrEqual(base);
        }
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("HolafImageEditor — pixelate (un seul arrondi)", () => {
    it("blocs 2×2 : représentant = pixel supérieur gauche, blocs de bord tronqués", () => {
        const src = rampX(8, 4);
        const out = redChannel(applySpatial(src, 8, 4, [{ type: "pixelate", value: 2 }]));
        // x = 0..7 de valeur x·16 ; blocs (0,1) (2,3) (4,5) (6,7)
        expect(out.slice(0, 8)).toEqual([0, 0, 32, 32, 64, 64, 96, 96]);
        expect(out.slice(8, 16)).toEqual([0, 0, 32, 32, 64, 64, 96, 96]);
    });

    it("2.5 → blocs de 3 (arrondi half-up, pas floor)", () => {
        const src = rampX(8, 2);
        const out = redChannel(applySpatial(src, 8, 2, [{ type: "pixelate", value: 2.5 }]));
        // floor donnerait des blocs de 2 : [0,0,32,32,…]
        expect(out.slice(0, 8)).toEqual([0, 0, 0, 48, 48, 48, 96, 96]);
    });

    it("une valeur qui s'arrondit à 2 (1.6) donne des blocs de 2 ; l'alpha suit le bloc", () => {
        const src = rampX(4, 2);
        src[3] = 10; // alpha du pixel (0,0)
        const out = applySpatial(src, 4, 2, [{ type: "pixelate", value: 1.6 }]);
        expect(alphaChannel(out)).toEqual([10, 10, 255, 255, 10, 10, 255, 255]);
    });

    it("valeur < 1.5 : aucun effet (pas de bloc parasite)", () => {
        const src = rampX(8, 2);
        const out = applySpatial(src, 8, 2, [{ type: "pixelate", value: 0 }]);
        expect(redChannel(out)).toEqual(redChannel(src));
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("HolafImageEditor — blur / sharpen (noyaux entiers)", () => {
    // Cas 3×3 calculé à la main :
    //   0   60  120
    //   120 180  240
    //   255 255    0
    const case3x3 = () => {
        const buf = new Uint8ClampedArray(3 * 3 * 4);
        const values = [0, 60, 120, 120, 180, 240, 255, 255, 0];
        values.forEach((v, p) => {
            buf[p * 4] = v; buf[p * 4 + 1] = v; buf[p * 4 + 2] = v; buf[p * 4 + 3] = 255;
        });
        return buf;
    };

    it("box blur k=3 (value 1) : (somme + 3//2)//3, bords répliqués, deux passes", () => {
        const out = applySpatial(case3x3(), 3, 3, [{ type: "blur", value: 1 }]);
        // Passe horizontale :  [20,60,100] / [140,180,220] / [255,170,85]
        // Puis verticale    :  [60,100,140] / [138,137,135] / [217,173,130]
        expect(redChannel(out)).toEqual([60, 100, 140, 138, 137, 135, 217, 173, 130]);
        // Les trois canaux sont identiques par construction et l'alpha est intact.
        for (let p = 0; p < 9; p += 1) {
            expect(out[p * 4 + 1]).toBe(out[p * 4]);
            expect(out[p * 4 + 2]).toBe(out[p * 4]);
            expect(out[p * 4 + 3]).toBe(255);
        }
    });

    it("box blur : un noyau k=3 reproduit la moyenne exacte sur une image unie", () => {
        const out = applySpatial(flat(123, 5, 5), 5, 5, [{ type: "blur", value: 1 }]);
        expect(new Set(redChannel(out))).toEqual(new Set([123]));
    });

    it("sharpen (unsharp entier, rayon 3×3) : 2c − B, borné [0,255]", () => {
        const out = applySpatial(case3x3(), 3, 3, [{ type: "sharpen", value: 1 }]);
        // c + (c − B) avec B = flou ci-dessus → 0,20,100 / 102,223,255 / 255,255,0
        expect(redChannel(out)).toEqual([0, 20, 100, 102, 223, 255, 255, 255, 0]);
    });

    it("sharpen d'une image unie = identité (aucune accentuation sans écart)", () => {
        const out = applySpatial(flat(77, 4, 4), 4, 4, [{ type: "sharpen", value: 3 }]);
        expect(new Set(redChannel(out))).toEqual(new Set([77]));
    });

    it("sharpen 0 n'a aucun effet ; l'alpha n'est pas touché", () => {
        const src = flat(77, 4, 4, 200);
        const out = applySpatial(src, 4, 4, [{ type: "sharpen", value: 0 }]);
        expect(redChannel(out)).toEqual(redChannel(src));
        expect(alphaChannel(out)).toEqual(alphaChannel(src));
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("HolafImageEditor — pipeline, ordre, idempotence", () => {
    it("buildPipeline : un segment global, passes ordonnées all → shadows", () => {
        const pipeline = buildPipeline({
            v: 2,
            controls: [zonal("c_1", "brightness", { all: 1.2, shadows: 1.6 })],
        });
        expect(pipeline.segments).toHaveLength(1);
        expect(pipeline.segments[0].passes).toEqual([
            { type: "brightness", zone: "all", value: 1.2 },
            { type: "brightness", zone: "shadows", value: 1.6 },
        ]);
        expect(pipeline.segments[0].spatial).toEqual([]);
        expect(pipeline.crop).toBe(null);
    });

    it("buildPipeline : un contrôle `mask` ouvre un segment pour les contrôles SUIVANTS", () => {
        const pipeline = buildPipeline({
            v: 2,
            controls: [
                { id: "c_0", type: "contrast", zones: { all: 1.2 } },
                { id: "m_1", type: "mask", value: 3, file: "edit/m.png" },
                { id: "c_1", type: "blur", value: 1 },
            ],
            crop: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
        });
        expect(pipeline.segments).toHaveLength(2);
        expect(pipeline.segments[0].maskId).toBe(null);
        expect(pipeline.segments[0].passes).toEqual([{ type: "contrast", zone: "all", value: 1.2 }]);
        expect(pipeline.segments[1].maskId).toBe("m_1");
        expect(pipeline.segments[1].maskFile).toBe("edit/m.png");
        expect(pipeline.segments[1].feather).toBe(3);
        expect(pipeline.segments[1].spatial).toEqual([{ type: "blur", value: 1 }]);
        expect(pipeline.crop).toEqual({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
    });

    it("un contrôle tonal neutre ne produit AUCUNE passe", () => {
        const pipeline = buildPipeline({
            v: 2,
            controls: [zonal("c_1", "brightness", { all: 1, shadows: 1 }), { id: "c_2", type: "blur", value: 0 }],
        });
        expect(pipeline.segments).toHaveLength(0);
    });

    it("les passes tonales précèdent les effets spatiaux (dans l'ordre du fichier)", () => {
        const pipeline = buildPipeline({
            v: 2,
            controls: [
                { id: "c_1", type: "blur", value: 1 },
                zonal("c_2", "brightness", { all: 1.3 }),
                { id: "c_3", type: "vignette", value: 0.4 },
            ],
        });
        expect(pipeline.segments[0].passes).toEqual([{ type: "brightness", zone: "all", value: 1.3 }]);
        expect(pipeline.segments[0].spatial).toEqual([
            { type: "blur", value: 1 },
            { type: "vignette", value: 0.4 },
        ]);
    });

    it("render est PUR : l'entrée n'est pas mutée et deux appels donnent le même résultat", () => {
        const src = rampX(6, 6);
        const copy = new Uint8ClampedArray(src);
        const edits = { v: 2, controls: [zonal("c_1", "contrast", { all: 1.4 }), { id: "c_2", type: "blur", value: 1 }] };
        const a = render(src, 6, 6, edits).rgba;
        const b = render(src, 6, 6, edits).rgba;
        expect(src).toEqual(copy);
        expect(Array.from(a)).toEqual(Array.from(b));
        expect(a).not.toBe(src);
    });

    it("n'accumule pas : un rendu n'applique la passe qu'UNE fois (mais rejouer l'édition s'accumule)", () => {
        const src = flat(100, 2, 2);
        const edits = { v: 2, controls: [zonal("c_1", "brightness", { all: 1.5 })] };
        const once = render(src, 2, 2, edits);
        expect(once.rgba[0]).toBe(150); // 100 · 1.5, pas 100 · 1.5²
        const twice = render(once.rgba, 2, 2, edits);
        expect(twice.rgba[0]).toBe(225); // c'est bien l'hôte qui rejoue, pas la brique
        expect(buildPipeline(edits).segments[0].passes).toHaveLength(1);
    });

    it("contraste : pivot explicite 128 (indépendant du contenu de l'image)", () => {
        // Deux images de moyennes très différentes, même pixel 100 : même sortie.
        const a = render(flat(100, 2, 2), 2, 2, { v: 2, controls: [zonal("c_1", "contrast", { all: 2 })] }).rgba;
        const dark = new Uint8ClampedArray(2 * 2 * 4).fill(0);
        for (let i = 3; i < dark.length; i += 4) dark[i] = 255;
        dark[0] = 100; dark[1] = 100; dark[2] = 100;
        const b = render(dark, 2, 2, { v: 2, controls: [zonal("c_1", "contrast", { all: 2 })] }).rgba;
        expect(a[0]).toBe(72); // 128 + (100 − 128)·2 = 72
        expect(b[0]).toBe(72);
    });

    it("saturation : Rec.601, matrice unique (gris préservé)", () => {
        const src = flat(100, 2, 2);
        const out = applyTonalPasses(src, 2, 2, [{ type: "saturation", zone: "all", value: 2 }]);
        // Un gris n'a aucune composante chromatique : il reste identique.
        expect(redChannel(out)).toEqual([100, 100, 100, 100]);
        const red = new Uint8ClampedArray([255, 0, 0, 255]);
        const boosted = applyTonalPasses(red, 1, 1, [{ type: "saturation", zone: "all", value: 0 }]);
        // saturation 0 → luminance Rec.601 = rdiv(255·299, 1000) = 76
        expect([boosted[0], boosted[1], boosted[2]]).toEqual([76, 76, 76]);
    });

    it("hue : rotation entière exacte (rouge → vert → bleu) et gris inchangé", () => {
        const red = new Uint8ClampedArray([255, 0, 0, 255]);
        const green = applyTonalPasses(red, 1, 1, [{ type: "hue", zone: "all", value: 120 }]);
        expect([green[0], green[1], green[2]]).toEqual([0, 255, 0]);
        const blue = applyTonalPasses(red, 1, 1, [{ type: "hue", zone: "all", value: 240 }]);
        expect([blue[0], blue[1], blue[2]]).toEqual([0, 0, 255]);
        const same = applyTonalPasses(red, 1, 1, [{ type: "hue", zone: "all", value: 360 }]);
        expect([same[0], same[1], same[2]]).toEqual([255, 0, 0]);
        const gray = applyTonalPasses(flat(80, 1, 1), 1, 1, [{ type: "hue", zone: "all", value: 90 }]);
        expect(redChannel(gray)).toEqual([80]);
        expect(HUE_SHIFT_TABLE).toHaveLength(360);
        expect(HUE_SHIFT_TABLE[120]).toBe(512);
    });

    it("la bande est calculée sur l'image ENTRANTE de la passe (sémantique « pass-input »)", () => {
        // Un pixel sombre : 'shadows' à 255 ; après un brightness global il
        // devient clair et sortirait de la bande si le masque était recalculé.
        const src = flat(20, 1, 1);
        const pipeline = buildPipeline({
            v: 2,
            controls: [zonal("c_1", "brightness", { all: 3 }), zonal("c_2", "brightness", { shadows: 2 })],
        });
        // pass 1 : 20·3 = 60 ; pass 2 : masque calculé sur l'ENTRÉE (luma 60 →
        // poids 135) → top = 120, m = 135 ⇒ rdiv(60·120 + 120·135, 255) = 92.
        const res = render(src, 1, 1, { v: 2, controls: pipeline.segments[0].passes.map((p) => ({ id: "x", type: p.type, zones: { [p.zone]: p.value } })) });
        expect(res.rgba[0]).toBe(92);
    });

    it("l'alpha traverse les passes tonales et le flou sans être modifié", () => {
        const buf = new Uint8ClampedArray(3 * 3 * 4);
        for (let p = 0; p < 9; p += 1) {
            buf[p * 4] = 200; buf[p * 4 + 1] = 200; buf[p * 4 + 2] = 200; buf[p * 4 + 3] = 30 + p;
        }
        const tonal = applyTonalPasses(buf, 3, 3, [{ type: "brightness", zone: "all", value: 1.5 }]);
        expect(alphaChannel(tonal)).toEqual([30, 31, 32, 33, 34, 35, 36, 37, 38]);
        const blurred = applySpatial(buf, 3, 3, [{ type: "blur", value: 1 }]);
        expect(alphaChannel(blurred)).toEqual([30, 31, 32, 33, 34, 35, 36, 37, 38]);
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("HolafImageEditor — masque & feather", () => {
    const mask4 = () => {
        const gray = new Uint8ClampedArray(16);
        for (let y = 0; y < 4; y += 1) for (let x = 0; x < 4; x += 1) gray[y * 4 + x] = x < 2 ? 255 : 0;
        return gray;
    };

    it("composite m=0 → base, m=255 → segment (aucune inversion 1-m)", () => {
        const base = flat(100, 2, 2);
        const top = flat(200, 2, 2);
        const mask = new Uint8ClampedArray([0, 0, 255, 255]);
        const out = compositeMask(top, base, mask, 2, 2, 0);
        expect(redChannel(out)).toEqual([100, 100, 200, 200]);
    });

    it("feather 2 (k=5) : masque flouté AVANT le composite, valeurs calculées à la main", () => {
        // masque [255,255,0,0] flouté à k=5 bords répliqués → [204,153,102,51]
        // base 100, segment 160 → [148,136,124,112] sur chaque ligne.
        const src = flat(100, 4, 4);
        const res = render(src, 4, 4, {
            v: 2,
            controls: [
                { id: "m_1", type: "mask", value: 2, file: "edit/m.png" },
                zonal("c_1", "brightness", { all: 1.6 }),
            ],
        }, { masks: { "edit/m.png": { gray: mask4(), w: 4, h: 4 } } });
        expect(redChannel(res.rgba)).toEqual([
            148, 136, 124, 112,
            148, 136, 124, 112,
            148, 136, 124, 112,
            148, 136, 124, 112,
        ]);
    });

    it("feather 0 : masque dur, deux valeurs seulement", () => {
        const res = render(flat(100, 4, 4), 4, 4, {
            v: 2,
            controls: [
                { id: "m_1", type: "mask", value: 0, file: "edit/m.png" },
                zonal("c_1", "brightness", { all: 1.6 }),
            ],
        }, { masks: { "edit/m.png": { gray: mask4(), w: 4, h: 4 } } });
        expect(redChannel(res.rgba)).toEqual([160, 160, 100, 100, 160, 160, 100, 100, 160, 160, 100, 100, 160, 160, 100, 100]);
    });

    it("le feather appliqué APRÈS le composite donnerait un autre résultat (garde du mutant)", () => {
        // Image à gradient horizontal + contraste saturant (écrêtage) : la
        // composition n'est alors PAS linéaire, donc flouter le RÉSULTAT n'est
        // pas équivalent à flouter le MASQUE.
        const src = rampX(8, 8);
        const edits = {
            v: 2,
            controls: [
                { id: "m_1", type: "mask", value: 2, file: "edit/m.png" },
                zonal("c_1", "contrast", { all: 3 }),
            ],
        };
        const gray = new Uint8ClampedArray(64);
        for (let y = 0; y < 8; y += 1) for (let x = 0; x < 8; x += 1) gray[y * 8 + x] = x < 4 ? 255 : 0;
        const masks = { "edit/m.png": { gray, w: 8, h: 8 } };
        const res = render(src, 8, 8, edits, { masks });
        // Masque flouté k=5 → [204,255,204,153,102,51,0,0] ; colonne par colonne :
        // base = [0,16,32,48,64,80,96,112], top (contraste 3) = [0,0,0,0,0,0,32,80].
        const row = [0, 0, 6, 19, 38, 64, 96, 112];
        const got = redChannel(res.rgba);
        for (let y = 0; y < 8; y += 1) expect(got.slice(y * 8, y * 8 + 8)).toEqual(row);
        // Référence « feather après le composite » : masque dur puis flou du résultat.
        const hard = compositeMask(applyTonalPasses(src, 8, 8, [{ type: "contrast", zone: "all", value: 3 }]), src, gray, 8, 8, 0);
        const afterComposite = redChannel(applySpatial(hard, 8, 8, [{ type: "blur", value: 2 }]));
        expect(got).not.toEqual(afterComposite);
        expect(got[3]).toBe(19);
        expect(afterComposite[3]).not.toBe(19);
    });

    it("un masque absent ou de dimension incompatible ⇒ segment global + avertissement", () => {
        const edits = {
            v: 2,
            controls: [
                { id: "m_1", type: "mask", value: 0, file: "edit/m.png" },
                zonal("c_1", "brightness", { all: 1.6 }),
            ],
        };
        const absent = render(flat(100, 4, 4), 4, 4, edits);
        expect(new Set(redChannel(absent.rgba))).toEqual(new Set([160]));
        expect(absent.warnings.map((w) => w.code)).toEqual(["mask_unresolved"]);
        const wrongSize = render(flat(100, 4, 4), 4, 4, edits, { masks: { "edit/m.png": { gray: new Uint8ClampedArray(4), w: 2, h: 2 } } });
        expect(wrongSize.warnings.map((w) => w.code)).toEqual(["mask_unresolved"]);
    });

    it("le masque est retrouvé par son `file` puis, à défaut, par son `id`", () => {
        const edits = {
            v: 2,
            controls: [
                { id: "m_1", type: "mask", value: 0, file: "edit/m.png" },
                zonal("c_1", "brightness", { all: 1.6 }),
            ],
        };
        const byId = render(flat(100, 4, 4), 4, 4, edits, { masks: { m_1: { gray: mask4(), w: 4, h: 4 } } });
        expect(redChannel(byId.rgba)[0]).toBe(160);
        expect(byId.warnings).toEqual([]);
    });

    it("compositeMask refuse un masque trop court (erreur d'hôte explicite)", () => {
        expect(() => compositeMask(flat(1, 2, 2), flat(1, 2, 2), new Uint8ClampedArray(2), 2, 2)).toThrow(TypeError);
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("HolafImageEditor — recadrage (rectangle entier, appliqué en dernier)", () => {
    it("resolveCrop : rectangle entier exact, pleine image quand aucun crop", () => {
        expect(resolveCrop({ v: 2, controls: [], crop: { x: 0, y: 0, w: 1, h: 1 } }, 4, 4)).toEqual({ x: 0, y: 0, w: 4, h: 4 });
        expect(resolveCrop({ v: 2, controls: [], crop: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } }, 4, 4)).toEqual({ x: 1, y: 1, w: 2, h: 2 });
        expect(resolveCrop({ v: 2, controls: [] }, 5, 7)).toEqual({ x: 0, y: 0, w: 5, h: 7 });
        expect(resolveCrop({ v: 2, controls: [], crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } }, 32, 32)).toEqual({ x: 3, y: 3, w: 26, h: 26 });
    });

    it("resolveCrop : bornes (x ≤ W−1, w ≥ 1, w ≤ W−x) et entiers", () => {
        const rect = resolveCrop({ v: 2, controls: [], crop: { x: 1, y: 1, w: 0.001, h: 1 } }, 10, 10);
        expect(rect).toEqual({ x: 9, y: 9, w: 1, h: 1 });
        for (const v of Object.values(rect)) expect(Number.isInteger(v)).toBe(true);
    });

    it("render : la sortie est recadrée et les dimensions sont mises à jour", () => {
        const res = render(rampX(8, 8), 8, 8, { v: 2, controls: [], crop: { x: 0, y: 0, w: 0.5, h: 0.5 } });
        expect(res.w).toBe(4);
        expect(res.h).toBe(4);
        expect(res.rgba.length).toBe(4 * 4 * 4);
        expect(redChannel(res.rgba).slice(0, 4)).toEqual([0, 16, 32, 48]);
    });

    it("le crop est appliqué EN DERNIER : contrôle global puis recadrage", () => {
        const src = flat(200, 8, 8);
        const edits = { v: 2, controls: [{ id: "c_1", type: "vignette", value: 1 }], crop: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } };
        const res = render(src, 8, 8, edits);
        // Référence : vignette sur l'image COMPLÈTE, puis découpe manuelle.
        const full = render(src, 8, 8, { v: 2, controls: [{ id: "c_1", type: "vignette", value: 1 }] });
        const rect = resolveCrop(edits, 8, 8);
        expect(rect).toEqual({ x: 2, y: 2, w: 4, h: 4 });
        const expected = [];
        for (let y = 0; y < 4; y += 1) {
            for (let x = 0; x < 4; x += 1) expected.push(full.rgba[((rect.y + y) * 8 + (rect.x + x)) * 4]);
        }
        expect(redChannel(res.rgba)).toEqual(expected);
        // Un crop AVANT la vignette (centre recalculé sur 4×4) donnerait autre chose.
        const croppedFirst = render(res.rgba, 4, 4, { v: 2, controls: [{ id: "c_1", type: "vignette", value: 1 }] });
        expect(redChannel(croppedFirst.rgba)).not.toEqual(redChannel(res.rgba));
    });

    it("le masque vit sur l'image COMPLÈTE : le recadrage ne le décale pas", () => {
        const gray = new Uint8ClampedArray(8 * 8);
        for (let y = 0; y < 8; y += 1) for (let x = 0; x < 8; x += 1) gray[y * 8 + x] = x < 4 ? 255 : 0;
        const edits = {
            v: 2,
            controls: [
                { id: "m_1", type: "mask", value: 0, file: "edit/m.png" },
                zonal("c_1", "brightness", { all: 2 }),
            ],
            crop: { x: 0.25, y: 0, w: 0.5, h: 1 },
        };
        const masked = render(flat(100, 8, 8), 8, 8, edits, { masks: { "edit/m.png": { gray, w: 8, h: 8 } } });
        // Colonnes 2..5 : 2 et 3 dans le masque (200), 4 et 5 hors masque (100).
        expect(redChannel(masked.rgba).slice(0, 4)).toEqual([200, 200, 100, 100]);
        expect(masked.w).toBe(4);
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("HolafImageEditor — parité", () => {
    it("PARITY_SPEC déclare la tolérance ZÉRO LSB et les choix tranchés", () => {
        expect(PARITY_SPEC.tolerance).toEqual({ maxAbsDiff: 0, unit: "LSB", scope: "all cases" });
        expect(PARITY_SPEC.contrastPivot).toBe(128);
        expect(PARITY_SPEC.saturationMatrix).toBe("rec601");
        expect(PARITY_SPEC.bandMaskSemantic).toBe("pass-input");
        expect(PARITY_SPEC.rounding).toBe("half-up");
        expect(PARITY_SPEC.cropApplied).toBe("last");
        expect(PARITY_SPEC.zoneOrder).toEqual([...ZONE_KEYS]);
        expect(PARITY_SPEC.structuralExceptions).toEqual([]);
        expect(JSON.parse(JSON.stringify(PARITY_SPEC)).specVersion).toBe(1);
    });

    it("embarque plus de 200 cas couvrant 1×1, 2×2, 4×4, 8×8, 16×16 et 32×32", () => {
        expect(PARITY_CASES.length).toBeGreaterThan(200);
        const dims = new Set(PARITY_CASES.map((c) => `${c.w}x${c.h}`));
        for (const d of ["1x1", "2x2", "4x4", "8x8", "16x16", "32x32"]) expect(dims.has(d)).toBe(true);
        const names = PARITY_CASES.map((c) => c.name);
        expect(new Set(names).size).toBe(names.length); // noms uniques
        expect(names.some((n) => n.startsWith("m."))).toBe(true);
        expect(names.some((n) => n.startsWith("crop."))).toBe(true);
        expect(names.some((n) => n.startsWith("edge."))).toBe(true);
    });

    it("chaque cas est auto-cohérent : rendu == empreinte figée, écart <= expect.maxAbsDiff", () => {
        const failures = [];
        for (const parityCase of PARITY_CASES) {
            const out = renderParityCase(parityCase);
            expect(parityCase.expect.sha256).toMatch(/^[0-9a-f]{64}$/);
            expect(out.maxAbsDiff).toBeLessThanOrEqual(parityCase.expect.maxAbsDiff);
            expect(out.maxAbsDiff).toBe(0);
            if (sha256(out.rgba) !== parityCase.expect.sha256) failures.push(parityCase.name);
            expect(out.warnings).toEqual([]);
        }
        expect(failures).toEqual([]);
    });

    it("les cas ≤ 4×4 embarquent leurs pixels de sortie en base64", () => {
        const small = PARITY_CASES.filter((c) => c.w <= 4 && c.h <= 4);
        expect(small.length).toBeGreaterThan(10);
        for (const c of small) expect(typeof c.expect.pixels_b64).toBe("string");
        const big = PARITY_CASES.filter((c) => c.w > 4 || c.h > 4);
        for (const c of big) expect(c.expect.pixels_b64).toBeUndefined();
    });

    it("les pixels d'entrée sont exposés en base64 (matérialisation paresseuse) et exploitables", () => {
        const parityCase = PARITY_CASES.find((c) => c.name === "id.2x2");
        const decoded = Buffer.from(parityCase.pixels_b64, "base64");
        expect(decoded.length).toBe(2 * 2 * 4);
        const replayed = renderParityCase({ ...parityCase, pixels_b64: parityCase.pixels_b64, pattern: "" });
        expect(sha256(replayed.rgba)).toBe(parityCase.expect.sha256);
    });

    it("les masques des cas masqués sont fournis avec leur grille", () => {
        const masked = PARITY_CASES.filter((c) => c.masks);
        expect(masked.length).toBeGreaterThan(5);
        for (const c of masked) {
            for (const key of Object.keys(c.masks)) {
                expect(c.masks[key].w).toBe(c.w);
                expect(c.masks[key].h).toBe(c.h);
                expect(Buffer.from(c.masks[key].gray_b64, "base64").length).toBe(c.w * c.h);
            }
        }
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("HolafImageEditor — surface fermée (headless strict)", () => {
    // Chemin résolu depuis la racine du dépôt (vitest tourne à la racine).
    const source = readFileSync(resolve(process.cwd(), "js", "holaf-image-editor.js"), "utf8");

    it("ne cite AUCUNE API d'hôte (DOM, transport, pixels de navigateur)", () => {
        for (const forbidden of ["document", "window", "fetch", "canvas", "ImageData", "getImageData", "putImageData"]) {
            expect(source.includes(forbidden), `chaîne interdite présente : ${forbidden}`).toBe(false);
        }
    });

    it("n'importe aucun module et n'appelle aucun require", () => {
        expect(/(^|[^A-Za-z_])import([^A-Za-z_]|$)/.test(source)).toBe(false);
        expect(/(^|[^A-Za-z_])require([^A-Za-z_]|$)/.test(source)).toBe(false);
        expect(/from\s+["']/.test(source)).toBe(false);
    });

    it("ne porte aucune clé i18n (aucun préfixe de traduction)", () => {
        expect(/\bt\(\s*["']/.test(source)).toBe(false);
        expect(/\biv\./.test(source)).toBe(false);
    });

    it("les entrées/sorties sont des tableaux RGBA + dimensions", () => {
        const res = render(flat(10, 3, 2), 3, 2, { v: 2, controls: [] });
        expect(res.rgba).toBeInstanceOf(Uint8ClampedArray);
        expect(res.w).toBe(3);
        expect(res.h).toBe(2);
        expect(res.rgba.length).toBe(3 * 2 * 4);
    });

    it("render refuse un tampon de mauvaise taille et une image hors limites", () => {
        expect(() => render(new Uint8ClampedArray(8), 3, 2, { v: 2 })).toThrow(TypeError);
        expect(() => render(new Uint8ClampedArray(0), 5000, 5000, { v: 2 })).toThrow(RangeError);
    });
});

// ─────────────────────────────────────────────────────────────────────────────

// P3e — RÉFÉRENCE LENTE indépendante : mêmes règles que PARITY_SPEC, écrites
// une à une (rdiv half-up explicite, aucune table), pour prouver que les
// CHEMINS OPTIMISÉS (tables 256 / 65 536 au-delà du seuil, rotation de teinte
// inlinée) rendent EXACTEMENT les mêmes octets que le calcul direct — c'est
// ce test qui tue un mutant « 1 LSB d'écart » dans une table.
describe("HolafImageEditor — optimisation bit-exacte (tables exactes)", () => {
    const rdivSlow = (n, d) => {
        if (d < 0) { n = -n; d = -d; }
        const q = Math.floor(n / d);
        const r = n - q * d;
        return (2 * r >= d) ? q + 1 : q;
    };
    const clampSlow = (v) => (v < 0 ? 0 : (v > 255 ? 255 : v));
    const lumaSlow = (r, g, b) => rdivSlow(299 * r + 587 * g + 114 * b, 1000);
    const mixSlow = (base, top, m) => {
        if (m >= 255) return top;
        if (m <= 0) return base;
        return rdivSlow(base * (255 - m) + top * m, 255);
    };
    const weightSlow = (zone, l) => {
        if (zone === "all") return 255;
        if (zone === "shadows") return l <= 127 ? rdivSlow(255 * (127 - l), 127) : 0;
        if (zone === "midtones") {
            if (l < 64) return 0;
            if (l < 127) return rdivSlow(255 * (l - 64), 63);
            if (l < 192) return rdivSlow(255 * (192 - l), 65);
            return 0;
        }
        return l < 128 ? 0 : rdivSlow(255 * (l - 128), 127);
    };
    const milliSlow = (v) => Math.floor(v * 1000 + 0.5);

    /** Bruit déterministe (LCG) : couvre tout le domaine 0..255 par canal. */
    function noise(w, h, seed0 = 0x51ed) {
        const out = new Uint8ClampedArray(w * h * 4);
        let seed = seed0;
        for (let i = 0; i < out.length; i += 1) {
            seed = (Math.imul(1103515245, seed) + 12345) & 0x7fffffff;
            out[i] = (seed >>> 16) & 255;
        }
        return out;
    }

    /** Passe tonale de référence (calcul direct, pixel par pixel). */
    function tonalRef(src, w, h, type, zone, value) {
        const out = new Uint8ClampedArray(src);
        const f = milliSlow(value);
        const degInt = ((Math.round(value) % 360) + 360) % 360;
        const shift = rdivSlow(degInt * 1536, 360);
        for (let i = 0; i < out.length; i += 4) {
            const r = src[i];
            const g = src[i + 1];
            const b = src[i + 2];
            let tr;
            let tg;
            let tb;
            if (type === "brightness") {
                tr = clampSlow(rdivSlow(r * f, 1000));
                tg = clampSlow(rdivSlow(g * f, 1000));
                tb = clampSlow(rdivSlow(b * f, 1000));
            } else if (type === "contrast") {
                tr = clampSlow(128 + rdivSlow((r - 128) * f, 1000));
                tg = clampSlow(128 + rdivSlow((g - 128) * f, 1000));
                tb = clampSlow(128 + rdivSlow((b - 128) * f, 1000));
            } else if (type === "saturation") {
                const y = lumaSlow(r, g, b);
                tr = clampSlow(rdivSlow(1000 * y + (r - y) * f, 1000));
                tg = clampSlow(rdivSlow(1000 * y + (g - y) * f, 1000));
                tb = clampSlow(rdivSlow(1000 * y + (b - y) * f, 1000));
            } else {
                // teinte : HSV entier en 1/1536 de tour
                const mx = Math.max(r, g, b);
                const mn = Math.min(r, g, b);
                const d = mx - mn;
                let t = 0;
                if (d > 0) {
                    const num = (mx === r) ? (g - b) : ((mx === g) ? (b - r + 2 * d) : (r - g + 4 * d));
                    t = rdivSlow(num * 256, d);
                    t = ((t % 1536) + 1536) % 1536;
                    t = (t + shift) % 1536;
                }
                const sector = Math.floor(t / 256);
                const frac = t - sector * 256;
                const x = rdivSlow(d * frac, 256);
                const x2 = d - x;
                if (d === 0) { tr = r; tg = g; tb = b; } else if (sector === 0) { tr = mx; tg = mn + x; tb = mn; } else if (sector === 1) { tr = mn + x2; tg = mx; tb = mn; } else if (sector === 2) { tr = mn; tg = mx; tb = mn + x; } else if (sector === 3) { tr = mn; tg = mn + x2; tb = mx; } else if (sector === 4) { tr = mn + x; tg = mn; tb = mx; } else { tr = mx; tg = mn; tb = mn + x2; }
                tr = clampSlow(tr); tg = clampSlow(tg); tb = clampSlow(tb);
            }
            const m = weightSlow(zone, lumaSlow(r, g, b));
            if (m === 0) continue;
            out[i] = mixSlow(r, tr, m);
            out[i + 1] = mixSlow(g, tg, m);
            out[i + 2] = mixSlow(b, tb, m);
        }
        return out;
    }

    // 128×128 = 16 384 pixels : PILE au seuil des tables (chemin optimisé).
    const W = 128;
    const H = 128;
    const BIG = noise(W, H);

    const CASES = [
        ["brightness", "all", 1.2],
        ["brightness", "all", 0],
        ["brightness", "all", 2],
        ["brightness", "shadows", 1.6],
        ["brightness", "highlights", 0.85],
        ["contrast", "all", 1.4],
        ["contrast", "all", 0],
        ["contrast", "midtones", 2],
        ["saturation", "all", 1.3],
        ["saturation", "all", 0],
        ["saturation", "all", 2],
        ["saturation", "shadows", 0.4],
        ["hue", "all", 12],
        ["hue", "all", -180],
        ["hue", "shadows", 45],
        ["hue", "highlights", 359],
    ];

    it("les tables (≥ 16 384 px) rendent EXACTEMENT le calcul direct — 0 LSB", () => {
        for (const [type, zone, value] of CASES) {
            const fast = applyTonalPasses(BIG, W, H, [{ type, zone, value }]);
            const slow = tonalRef(BIG, W, H, type, zone, value);
            expect(sha256(fast), `${type}/${zone}/${value} : divergence avec la référence lente`).toBe(sha256(slow));
        }
    });

    it("le calcul direct (< seuil) et les tables donnent le même résultat sur un extrait", () => {
        // 16×16 = 256 px : sous le seuil → calcul direct ; la référence lente
        // doit aussi coïncider (les deux chemins sont couverts).
        const small = noise(16, 16, 0x77);
        for (const [type, zone, value] of CASES) {
            const fast = applyTonalPasses(small, 16, 16, [{ type, zone, value }]);
            const slow = tonalRef(small, 16, 16, type, zone, value);
            expect(sha256(fast), `${type}/${zone}/${value} (petit) : divergence`).toBe(sha256(slow));
        }
    });

    it("la rotation de teinte inlinée traite les gris sans les modifier", () => {
        const gray = flat(80, W, H);
        const out = applyTonalPasses(gray, W, H, [{ type: "hue", zone: "all", value: 90 }]);
        expect(redChannel(out).every((v) => v === 80)).toBe(true);
    });

    it("l'optimisation ne touche ni l'alpha ni les bords répliqués du flou", () => {
        const src = noise(64, 64, 0x99);
        const blurred = applySpatial(src, 64, 64, [{ type: "blur", value: 2 }]);
        expect(alphaChannel(blurred)).toEqual(alphaChannel(src));
        // Référence : box blur SÉPARABLE (PARITY_SPEC.boxBlur) — moyenne
        // entière (somme + k//2)//k, bords répliqués, k = 2·2 + 1 = 5.
        const k = 5;
        const half = (k - 1) >> 1;
        const rowMean = (x, y, c) => {
            let s = 0;
            for (let i2 = -half; i2 <= half; i2 += 1) {
                s += src[(y * 64 + Math.min(63, Math.max(0, x + i2))) * 4 + c];
            }
            return Math.floor((s + (k >> 1)) / k);
        };
        for (const [x, y] of [[0, 0], [63, 0], [0, 63], [63, 63], [31, 17]]) {
            for (let c = 0; c < 3; c += 1) {
                let s = 0;
                for (let j = -half; j <= half; j += 1) {
                    s += rowMean(x, Math.min(63, Math.max(0, y + j)), c);
                }
                expect(blurred[(y * 64 + x) * 4 + c]).toBe(Math.floor((s + (k >> 1)) / k));
            }
        }
    });

    it("la netteté (table exacte ≥ seuil) rend le même résultat que le calcul direct", () => {
        const f = milliSlow(1);
        const blurred = applySpatial(BIG, W, H, [{ type: "blur", value: 1 }]);
        const sharp = applySpatial(BIG, W, H, [{ type: "sharpen", value: 1 }]);
        // référence : unsharp sur le flou box 3×3 (blur 1 = noyau 3×3)
        for (let i = 0; i < BIG.length; i += 4) {
            for (let c = 0; c < 3; c += 1) {
                const v = BIG[i + c];
                const b = blurred[i + c];
                expect(sharp[i + c]).toBe(clampSlow(v + rdivSlow((v - b) * f, 1000)));
            }
            expect(sharp[i + 3]).toBe(BIG[i + 3]);
        }
    });

    it("la vignette (tables ux/uy/m(d)) rend le même résultat que la formule analytique", () => {
        const intensity = 0.5;
        const iMilli = milliSlow(intensity);
        const out = applySpatial(BIG, W, H, [{ type: "vignette", value: intensity }]);
        const VIG_SCALE2 = 4096 * 4096;
        const isqrtSlow = (n) => {
            let r = Math.floor(Math.sqrt(n));
            while (r > 0 && r * r > n) r -= 1;
            while ((r + 1) * (r + 1) <= n) r += 1;
            return r;
        };
        for (const [x, y] of [[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1], [64, 64], [3, 117]]) {
            const qx = 2 * x + 1 - W;
            const qy = 2 * y + 1 - H;
            const ux = Math.floor((qx * qx * VIG_SCALE2) / (W * W));
            const uy = Math.floor((qy * qy * VIG_SCALE2) / (H * H));
            const d = isqrtSlow(ux + uy);
            const a = clampSlow(rdivSlow((d - 2253) * 255, 3686));
            const m = clampSlow(rdivSlow(iMilli * a * 7, 10000));
            const i = (y * W + x) * 4;
            for (let c = 0; c < 3; c += 1) {
                const want = (m === 0) ? BIG[i + c] : rdivSlow(BIG[i + c] * (255 - m), 255);
                expect(out[i + c]).toBe(want);
            }
            expect(out[i + 3]).toBe(BIG[i + 3]);
        }
    });
});
