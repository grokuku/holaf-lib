#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * holaf-lib — émetteur des fixtures de parité de la brique `imageeditor`
 * ─────────────────────────────────────────────────────────────────────────────
 * Écrit (et vérifie) les deux fixtures qui servent d'ORACLE aux hôtes et au
 * portage serveur :
 *   image-editor.parity.v1.json    — spec + cas + empreintes de sortie
 *   image-editor.controls.v1.json  — types de contrôles + bornes + codes
 *
 * USAGE
 *   node scripts/holaf-parity-emit.mjs --out [répertoire]   (défaut js/fixtures)
 *   node scripts/holaf-parity-emit.mjs --check [répertoire] (échoue si dérive)
 *   node scripts/holaf-parity-emit.mjs --fill               (fige les empreintes
 *                                                           DANS la brique)
 *
 * POURQUOI `--fill` SÉPARÉ
 *   La brique reste SANS dépendance : elle ne peut pas calculer de SHA-256.
 *   Les empreintes de `PARITY_DIGESTS` / `PARITY_EXPECT_PIXELS` sont donc
 *   calculées ici (Node) puis figées dans le fichier de la brique. `--fill`
 *   réécrit UNIQUEMENT les deux blocs balisés et rappelle l'empreinte SHA-256
 *   du fichier avant/après, de sorte qu'une dérive soit toujours visible.
 *
 * CODES DE SORTIE : 0 = conforme, 1 = dérive / erreur.
 * ═══════════════════════════════════════════════════════════════════════════ */

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const BRICK_PATH = join(REPO, "js", "holaf-image-editor.js");
const DEFAULT_DIR = join(REPO, "js", "fixtures");
const PARITY_FILE = "image-editor.parity.v1.json";
const CONTROLS_FILE = "image-editor.controls.v1.json";
const BRICK_NAME = "imageeditor";

/* ── Chargement de la brique (import dynamique, une seule fois) ─────────── */

const brick = await import(BRICK_PATH);

function sha256(bytes) {
    return createHash("sha256").update(Buffer.from(bytes)).digest("hex");
}

function canonical(value) {
    return `${JSON.stringify(value, null, 2)}\n`;
}

/* ── Exécution des cas ───────────────────────────────────────────────────── */

function runCases() {
    const results = [];
    for (const parityCase of brick.PARITY_CASES) {
        const out = brick.renderParityCase(parityCase);
        results.push({
            name: parityCase.name,
            w: out.w,
            h: out.h,
            rgba: out.rgba,
            maxAbsDiff: out.maxAbsDiff,
            warnings: out.warnings,
            digest: sha256(out.rgba),
            expected: (parityCase.expect && parityCase.expect.sha256) || "",
        });
    }
    return results;
}

function report(results) {
    let failures = 0;
    let worst = 0;
    for (const r of results) {
        if (r.expected && r.expected !== r.digest) {
            failures += 1;
            if (failures <= 5) {
                console.error(`  ✗ ${r.name} : empreinte figée ${r.expected.slice(0, 12)}… ≠ rendu ${r.digest.slice(0, 12)}…`);
            }
        } else if (!r.expected) {
            failures += 1;
            if (failures <= 5) console.error(`  ✗ ${r.name} : aucune empreinte figée (lancer --fill)`);
        }
        for (const w of r.warnings) console.error(`  ⚠️  ${r.name} : ${w.code} — ${w.message}`);
        const diff = Math.max(r.maxAbsDiff, 0);
        if (diff > worst) worst = diff;
    }
    const dims = [...new Set(brick.PARITY_CASES.map((c) => `${c.w}x${c.h}`))].sort();
    console.log(`  cas          : ${results.length}`);
    console.log(`  dimensions   : ${dims.join(", ")}`);
    console.log(`  tolérance    : ${brick.PARITY_SPEC.tolerance.maxAbsDiff} ${brick.PARITY_SPEC.tolerance.unit} (pire écart mesuré : ${worst})`);
    if (failures > 0) {
        console.error(`  ✗ ${failures} cas non conformes`);
        return false;
    }
    console.log("  ✓ tous les cas sont conformes à leurs empreintes figées");
    return true;
}

/* ── Fixtures ───────────────────────────────────────────────────────────── */

function parityFixture() {
    const cases = brick.PARITY_CASES.map((c) => {
        const out = {
            name: c.name,
            w: c.w,
            h: c.h,
            pattern: c.pattern,
            pixels_b64: c.pixels_b64,
        };
        if (c.masks) {
            out.masks = {};
            for (const key of Object.keys(c.masks)) {
                out.masks[key] = { w: c.masks[key].w, h: c.masks[key].h, pattern: c.masks[key].pattern, gray_b64: c.masks[key].gray_b64 };
            }
        }
        out.edits = c.edits;
        out.expect = { sha256: c.expect.sha256, maxAbsDiff: c.expect.maxAbsDiff };
        if (c.expect.pixels_b64) out.expect.pixels_b64 = c.expect.pixels_b64;
        return out;
    });
    return {
        brick: BRICK_NAME,
        version: brick.VERSION,
        schemaVersion: brick.EDIT_SCHEMA_VERSION,
        specVersion: brick.PARITY_SPEC.specVersion,
        tolerance: brick.PARITY_SPEC.tolerance,
        spec: brick.PARITY_SPEC,
        cases,
    };
}

function controlsFixture() {
    return {
        brick: BRICK_NAME,
        version: brick.VERSION,
        specVersion: brick.PARITY_SPEC.specVersion,
        schemaVersion: brick.EDIT_SCHEMA_VERSION,
        zoneKeys: brick.ZONE_KEYS,
        tonalTypes: brick.TONAL_TYPES,
        spatialTypes: brick.SPATIAL_TYPES,
        maskType: brick.MASK_TYPE,
        neutral: brick.NEUTRAL_VALUES,
        limits: brick.CONTROL_LIMITS,
        codes: brick.VALIDATION_CODES,
        controls: brick.CONTROL_TYPES,
    };
}

/* ── Figement des empreintes dans la brique ─────────────────────────────── */

const DIGEST_BEGIN = "    /* PARITY_DIGESTS:BEGIN */";
const DIGEST_END = "    /* PARITY_DIGESTS:END */";
const PIXELS_BEGIN = "    /* PARITY_EXPECT_PIXELS:BEGIN */";
const PIXELS_END = "    /* PARITY_EXPECT_PIXELS:END */";

function replaceBlock(source, beginMarker, endMarker, lines) {
    const begin = source.indexOf(beginMarker);
    const end = source.indexOf(endMarker);
    if (begin < 0 || end < 0 || end < begin) throw new Error(`bloc introuvable : ${beginMarker}`);
    const head = source.slice(0, begin + beginMarker.length);
    const tail = source.slice(end);
    return `${head}\n${lines.join("\n")}\n${tail}`;
}

function fill() {
    const results = runCases();
    const before = readFileSync(BRICK_PATH, "utf8");
    const digestLines = results.map((r) => `    ${JSON.stringify(r.name)}: ${JSON.stringify(r.digest)},`);
    const pixelLines = [];
    for (const r of results) {
        const parityCase = brick.PARITY_CASES.find((c) => c.name === r.name);
        if (!parityCase || parityCase.w > 4 || parityCase.h > 4) continue;
        pixelLines.push(`    ${JSON.stringify(r.name)}: ${JSON.stringify(pixelB64(r.rgba))},`);
    }
    let next = replaceBlock(before, DIGEST_BEGIN, DIGEST_END, digestLines);
    next = replaceBlock(next, PIXELS_BEGIN, PIXELS_END, pixelLines);
    if (next === before) {
        console.log(`ℹ️  empreintes déjà à jour (${results.length} cas)`);
    } else {
        writeFileSync(BRICK_PATH, next, "utf8");
        const after = readFileSync(BRICK_PATH, "utf8");
        console.log(`✅ empreintes figées dans ${basename(BRICK_PATH)} (${results.length} cas)`);
        console.log(`   sha256 avant : ${sha256(before)}`);
        console.log(`   sha256 après : ${sha256(after)}`);
    }
    console.log("   → relancer --out pour écrire les fixtures");
    return true;
}

function pixelB64(bytes) {
    return Buffer.from(bytes).toString("base64");
}

/* ── Point d'entrée ──────────────────────────────────────────────────────── */

function usage() {
    console.log(`holaf-parity-emit — fixtures de parité de la brique « ${BRICK_NAME} »

  --out [répertoire]     écrit ${PARITY_FILE} et ${CONTROLS_FILE}
                         (défaut : js/fixtures)
  --check [répertoire]   compare les fixtures commitées au rendu courant ;
                         tout écart (version, empreinte, spec) => code 1
  --fill                 fige les empreintes de sortie DANS la brique

Options : -h / --help`);
}

const args = process.argv.slice(2);
const mode = args.find((a) => a.startsWith("--")) || "";
const positional = args.filter((a) => !a.startsWith("-"));

if (mode === "-h" || mode === "--help" || mode === "") {
    usage();
    process.exit(mode === "--help" || mode === "-h" ? 0 : 1);
}

if (mode === "--fill") {
    const ok = fill();
    process.exit(ok ? 0 : 1);
}

if (mode !== "--out" && mode !== "--check") {
    console.error(`⛔ mode inconnu : ${mode}`);
    usage();
    process.exit(1);
}

const dir = positional.length > 0 ? resolve(process.cwd(), positional[0]) : DEFAULT_DIR;
const results = runCases();
console.log(`Parité « ${BRICK_NAME} » v${brick.VERSION} (spec v${brick.PARITY_SPEC.specVersion})`);
const conforms = report(results);
if (!conforms) process.exit(1);

const parityText = canonical(parityFixture());
const controlsText = canonical(controlsFixture());

if (mode === "--out") {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, PARITY_FILE), parityText, "utf8");
    writeFileSync(join(dir, CONTROLS_FILE), controlsText, "utf8");
    console.log(`✅ fixtures écrites dans ${dir}`);
    console.log(`   ${PARITY_FILE} (${parityText.length} octets, sha256 ${sha256(parityText).slice(0, 16)}…)`);
    console.log(`   ${CONTROLS_FILE} (${controlsText.length} octets, sha256 ${sha256(controlsText).slice(0, 16)}…)`);
    process.exit(0);
}

// --check : les deux fixtures doivent exister ET être identiques au rendu.
const drifts = [];
for (const [name, expected] of [[PARITY_FILE, parityText], [CONTROLS_FILE, controlsText]]) {
    const path = join(dir, name);
    if (!existsSync(path)) {
        drifts.push(`${name} : fichier absent (lancer --out ${dir})`);
        continue;
    }
    const current = readFileSync(path, "utf8");
    if (current === expected) continue;
    let reason = "contenu différent";
    try {
        const a = JSON.parse(current);
        const b = JSON.parse(expected);
        if (a.version !== b.version) reason = `version ${a.version} ≠ ${b.version}`;
        else if (a.specVersion !== b.specVersion) reason = `specVersion ${a.specVersion} ≠ ${b.specVersion}`;
        else {
            const da = new Map((a.cases || []).map((c) => [c.name, c.expect && c.expect.sha256]));
            const changed = (b.cases || []).filter((c) => da.get(c.name) !== (c.expect && c.expect.sha256));
            if (changed.length) reason = `${changed.length} empreinte(s) ont dérivé (ex. ${changed.slice(0, 3).map((c) => c.name).join(", ")})`;
            else reason = "mise en forme ou métadonnées divergentes";
        }
    } catch (err) {
        reason = `JSON illisible (${err.message})`;
    }
    drifts.push(`${name} : ${reason}`);
}

if (drifts.length) {
    console.error("⛔ dérive de fixture :");
    for (const d of drifts) console.error(`   - ${d}`);
    process.exit(1);
}
const present = readdirSync(dir).filter((f) => f.startsWith("image-editor."));
console.log(`✅ fixtures conformes dans ${dir} (${present.join(", ")})`);
process.exit(0);
