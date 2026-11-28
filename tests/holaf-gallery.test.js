// Tests — brique HolafGallery (contrat de galerie PUR, sans DOM ni transport).
// Runner vitest/jsdom. La brique ne touche ni au DOM ni au réseau : tests purs.
import { describe, it, expect, vi } from "vitest";
import HolafGalleryDefault, {
    VERSION,
    HolafGallery,
    SOURCE_IDS,
    DEFAULT_CAPABILITIES,
    KINDS,
    STATUSES,
    DEFAULT_STATUS,
    SEARCH_SCOPES,
    SORT_OPTIONS,
    DEFAULT_SORT,
    ITEM_FIELDS,
    CAPABILITY_KEYS,
    BUTTON_SPECS,
    ACTION_CAPABILITIES,
    normalizeItem,
    normalizeItems,
    inferSourceId,
    itemKey,
    serverIdOf,
    itemSortKey,
    normalizeCapabilities,
    defineSource,
    isKnownSourceId,
    deriveButtons,
    enabledButtons,
    itemAllowsButton,
    capabilityForAction,
    hasAction,
    getAction,
    dispatch,
    normalizeStatus,
    normalizeKind,
    normalizeFavorite,
    resolveSort,
    sortChoices,
    unsupportedFilters,
    buildQuery,
    queryToPairs,
} from "../js/holaf-gallery.js";

// ─────────────────────────────────────────────────────────────────────────────
// Échantillons RÉELS des deux schémas (copiés des producteurs, pas inventés).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Ligne de la galerie LOCALE du pack — `query_fields` de
 * holaf_image_viewer_backend/routes/image_routes.py:295 (format = MAJUSCULES,
 * mtime = secondes epoch, size_bytes, aucun `kind`, aucun `favorite`).
 */
function localRow(overrides = {}) {
    return {
        id: 12,
        filename: "ComfyUI_00042_.png",
        subfolder: "upscale",
        format: "PNG",
        mtime: 1717000000.123,
        size_bytes: 20480,
        path_canon: "output/upscale/ComfyUI_00042_.png",
        thumbnail_status: 2,
        thumbnail_last_generated_at: 1717000100,
        is_trashed: 0,
        original_path_canon: null,
        has_edit_file: 1,
        has_workflow: 1,
        has_prompt: 1,
        has_tags: 0,
        thumb_hash: "abc123",
        ...overrides,
    };
}

/**
 * Item de l'API serveur — `_media_json` de backend/routes/media.py:696
 * (filename AVEC extension, size, created_at ISO, kind, favorite, tags,
 * status, trashed).
 */
function serverRaw(overrides = {}) {
    return {
        id: 421,
        path: "/srv/media/421_1720.png",
        filename: "1720_render.png",
        subfolder: "renders",
        size: 512000,
        url: "/api/media/421/download",
        thumb: "/api/media/421/thumbnail",
        thumb_available: true,
        created_at: "2024-06-01T09:30:00",
        has_prompt: true,
        has_workflow: false,
        kind: "image",
        duration_ms: null,
        favorite: true,
        tags: ["portrait", "nuit"],
        tags_detail: [{ tag: "portrait", source: "manual" }],
        status: "complete",
        trashed: false,
        trashed_at: "",
        ...overrides,
    };
}

// ─────────────────────────────────────────────────────────────────────────────
describe("surface / constantes du contrat", () => {
    it("expose la version 0.1.0 (nommée, agrégée et par défaut)", () => {
        expect(VERSION).toBe("0.1.0");
        expect(HolafGallery.VERSION).toBe("0.1.0");
        expect(HolafGalleryDefault).toBe(HolafGallery);
        expect(globalThis.window?.HolafGallery).toBe(HolafGallery);
    });

    it("les 3 sources canoniques et le défaut", () => {
        expect(SOURCE_IDS).toEqual({ LOCAL: "local", REMOTE: "remote", ONLINE: "online" });
        expect(isKnownSourceId("local")).toBe(true);
        expect(isKnownSourceId("remote")).toBe(true);
        expect(isKnownSourceId("online")).toBe(true);
        expect(isKnownSourceId("ftp")).toBe(false);
    });

    it("l'union fermée des tris = les 6 tris serveur (_SORT_SQL)", () => {
        expect([...SORT_OPTIONS]).toEqual([
            "created_at_desc", "created_at_asc", "name_asc", "name_desc", "size_desc", "size_asc",
        ]);
        expect(DEFAULT_SORT).toBe("created_at_desc");
        expect([...STATUSES]).toEqual(["complete", "trashed", "all"]);
        expect(DEFAULT_STATUS).toBe("complete");
        expect([...SEARCH_SCOPES]).toEqual(["filename", "prompt", "workflow"]);
        expect([...KINDS]).toEqual(["image", "video", "audio"]);
    });

    it("les 15 capacités canoniques et les 21 champs d'item", () => {
        expect([...CAPABILITY_KEYS]).toEqual([
            "edit", "trash", "restore", "tags", "autoTag", "favorite", "export",
            "extractInject", "serverDownload", "pollDelta", "mediaPlayback",
            "preloadFull", "videoPreview", "searchScopes", "sortOptions",
        ]);
        expect(CAPABILITY_KEYS).toHaveLength(15);
        expect(ITEM_FIELDS).toHaveLength(21);
        for (const field of ["path_canon", "server_id", "filename", "subfolder", "format",
            "mtime", "size_bytes", "kind", "is_trashed", "status", "favorite", "tags",
            "has_prompt", "has_workflow", "created_at", "width", "height", "duration_ms",
            "codec", "source_id"]) {
            expect(ITEM_FIELDS).toContain(field);
        }
    });

    it("matrice par défaut : tout false, aucune liste (jamais de capacité implicite)", () => {
        for (const key of CAPABILITY_KEYS) {
            if (key === "searchScopes" || key === "sortOptions") expect(DEFAULT_CAPABILITIES[key]).toEqual([]);
            else expect(DEFAULT_CAPABILITIES[key]).toBe(false);
        }
        expect(Object.isFrozen(DEFAULT_CAPABILITIES)).toBe(true);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("normalizeItem — schéma LOCAL (image_routes.py)", () => {
    it("produit le schéma canonique complet, sans clé manquante", () => {
        const item = normalizeItem(localRow(), { source_id: "local" });
        expect(Object.keys(item).sort()).toEqual([...ITEM_FIELDS].sort());
        expect(item.source_id).toBe("local");
        expect(item.path_canon).toBe("output/upscale/ComfyUI_00042_.png");
        expect(item.server_id).toBeNull();           // `id` local ≠ id serveur
        expect(item.filename).toBe("ComfyUI_00042_.png");
        expect(item.subfolder).toBe("upscale");
        expect(item.format).toBe("PNG");
        expect(item.mtime).toBe(1717000000.123);
        expect(item.size_bytes).toBe(20480);
        expect(item.kind).toBe("image");             // déduit du format
        expect(item.is_trashed).toBe(false);
        expect(item.status).toBe("complete");
        expect(item.favorite).toBe(false);
        expect(item.tags).toEqual([]);
        expect(item.has_prompt).toBe(true);
        expect(item.has_workflow).toBe(true);
        expect(item.created_at).toBe("");            // le local ne le fournit pas
        expect(item.width).toBeNull();
        expect(item.height).toBeNull();
        expect(item.duration_ms).toBeNull();
        expect(item.codec).toBeNull();
        expect(item.has_edit_file).toBe(true);
    });

    it("mtime/size/kind absents ou nuls retombent sur des valeurs sûres", () => {
        const item = normalizeItem(localRow({ mtime: null, size_bytes: null, format: "" }), { source_id: "local" });
        expect(item.mtime).toBe(0);
        expect(item.size_bytes).toBe(0);
        expect(item.format).toBe("PNG");             // déduit du filename
        expect(item.kind).toBe("image");
    });

    it("is_trashed=1 → status trashed cohérent", () => {
        const item = normalizeItem(localRow({ is_trashed: 1 }), { source_id: "local" });
        expect(item.is_trashed).toBe(true);
        expect(item.status).toBe("trashed");
    });

    it("formats vidéo/audio → kind déduit des listes du pack", () => {
        expect(normalizeItem(localRow({ format: "MP4" }), { source_id: "local" }).kind).toBe("video");
        expect(normalizeItem(localRow({ format: "WEBM" }), { source_id: "local" }).kind).toBe("video");
        expect(normalizeItem(localRow({ format: "WAV" }), { source_id: "local" }).kind).toBe("audio");
        expect(normalizeItem(localRow({ format: "MP3" }), { source_id: "local" }).kind).toBe("audio");
    });

    it("ne mute pas la source et est idempotent", () => {
        const raw = localRow();
        const snapshot = JSON.stringify(raw);
        const once = normalizeItem(raw, { source_id: "local" });
        expect(JSON.stringify(raw)).toBe(snapshot);
        expect(normalizeItem(once, {})).toEqual(once);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("normalizeItem — schéma REMOTE (_media_json)", () => {
    it("produit le schéma canonique et la clé opaque srv:<id>", () => {
        const item = normalizeItem(serverRaw(), { source_id: "remote" });
        expect(item.path_canon).toBe("srv:421");
        expect(item.server_id).toBe(421);
        expect(item.filename).toBe("1720_render.png");
        expect(item.subfolder).toBe("renders");
        expect(item.format).toBe("PNG");
        expect(item.size_bytes).toBe(512000);        // `size` → size_bytes
        expect(item.kind).toBe("image");
        expect(item.is_trashed).toBe(false);
        expect(item.status).toBe("complete");
        expect(item.favorite).toBe(true);
        expect(item.tags).toEqual(["portrait", "nuit"]);
        expect(item.has_prompt).toBe(true);
        expect(item.has_workflow).toBe(false);
        expect(item.created_at).toBe("2024-06-01T09:30:00");
        expect(item.mtime).toBe(Date.parse("2024-06-01T09:30:00") / 1000);
        expect(item.width).toBeNull();
        expect(item.height).toBeNull();
        expect(item.duration_ms).toBeNull();
        expect(item.codec).toBeNull();
        expect(item.has_edit_file).toBe(false);
        expect(item.source_id).toBe("remote");
    });

    it("média corbeillé et durée (vidéo) transportés tels quels", () => {
        const raw = serverRaw({ kind: "video", status: "trashed", trashed: true, duration_ms: 4200 });
        const item = normalizeItem(raw, { source_id: "online" });
        expect(item.kind).toBe("video");
        expect(item.is_trashed).toBe(true);
        expect(item.status).toBe("trashed");
        expect(item.duration_ms).toBe(4200);
        expect(item.source_id).toBe("online");
    });

    it("source_id déduit quand il n'est pas fourni (srv: → remote, chemin → local)", () => {
        expect(normalizeItem(serverRaw()).source_id).toBe("remote");
        expect(normalizeItem(localRow()).source_id).toBe("local");
        expect(normalizeItem(serverRaw()).path_canon).toBe("srv:421");
        expect(inferSourceId({ server_id: 7 })).toBe("remote");
        expect(inferSourceId({ path_canon: "srv:3" })).toBe("remote");
        expect(inferSourceId({ path_canon: "output/a.png" })).toBe("local");
        expect(inferSourceId({ kind: "video" })).toBe("remote");
        expect(inferSourceId({ tags: ["a"] })).toBe("remote");
        expect(inferSourceId(localRow())).toBe("local");
        expect(inferSourceId({})).toBe("local");
    });

    it("tolère un item brut vide ou non-objet sans lever", () => {
        const item = normalizeItem(null);
        expect(item.path_canon).toBeNull();
        expect(item.filename).toBe("");
        expect(item.tags).toEqual([]);
        expect(normalizeItem("nope").format).toBe("");
    });

    it("normalizeItems ignore les entrées non-objet", () => {
        const list = normalizeItems([serverRaw(), null, 42, localRow()]);
        expect(list).toHaveLength(2);
        expect(list.map((i) => i.path_canon)).toEqual(["srv:421", "output/upscale/ComfyUI_00042_.png"]);
        expect(normalizeItems(null)).toEqual([]);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("clés métier", () => {
    it("itemKey préfère path_canon puis synthétise srv:<id>", () => {
        expect(itemKey({ path_canon: "output/a.png" })).toBe("output/a.png");
        expect(itemKey({ path_canon: "srv:9", server_id: 9 })).toBe("srv:9");
        expect(itemKey({ server_id: 9 })).toBe("srv:9");
        expect(itemKey({})).toBeNull();
        expect(itemKey(null)).toBeNull();
    });

    it("serverIdOf lit le champ direct ou décode srv:<id>", () => {
        expect(serverIdOf({ server_id: 5 })).toBe(5);
        expect(serverIdOf({ path_canon: "srv:77" })).toBe(77);
        expect(serverIdOf({ path_canon: "output/a.png" })).toBeNull();
        expect(serverIdOf(null)).toBeNull();
    });

    it("itemSortKey = mtime numérique (0 si absent)", () => {
        expect(itemSortKey({ mtime: 12 })).toBe(12);
        expect(itemSortKey({})).toBe(0);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("normalizeCapabilities / defineSource", () => {
    it("booléens STRICTEMENT true, valeurs inconnues éliminées", () => {
        const caps = normalizeCapabilities({
            edit: "true", trash: 1, restore: true, favorite: "yes",
            searchScopes: ["prompt", "nope", "filename", "prompt"],
            sortOptions: ["name_asc", "bogus", "name_asc"],
        });
        expect(caps.edit).toBe(false);
        expect(caps.trash).toBe(false);
        expect(caps.restore).toBe(true);
        expect(caps.favorite).toBe(false);
        expect(caps.searchScopes).toEqual(["prompt", "filename"]);
        expect(caps.sortOptions).toEqual(["name_asc"]);
        expect(Object.isFrozen(caps)).toBe(true);
    });

    it("une capacité déjà normalisée se renormalise à l'identique", () => {
        const caps = normalizeCapabilities({ trash: true, sortOptions: ["size_desc"] });
        expect(normalizeCapabilities(caps)).toEqual(caps);
    });

    it("defineSource fige et valide le descripteur", () => {
        const src = defineSource({ id: "remote", label: "Server", capabilities: { trash: true }, pageSize: 500 });
        expect(src.id).toBe("remote");
        expect(src.label).toBe("Server");
        expect(src.pageSize).toBe(500);
        expect(src.capabilities.trash).toBe(true);
        expect(Object.isFrozen(src)).toBe(true);
        expect(() => defineSource(null)).toThrow(TypeError);
        expect(() => defineSource({ id: "  " })).toThrow(TypeError);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("capacités → boutons (l'UI ne branche jamais sur la source)", () => {
    it("chaque capacité booléenne produit un bouton, dans l'ordre du contrat", () => {
        expect(BUTTON_SPECS.map((b) => b.id)).toEqual([
            "edit", "trash", "restore", "tags", "autoTag", "favorite", "export",
            "extractInject", "serverDownload", "pollDelta", "mediaPlayback",
            "preloadFull", "videoPreview",
        ]);
        const buttons = deriveButtons({ edit: true, trash: false, favorite: true });
        expect(buttons).toHaveLength(BUTTON_SPECS.length);
        expect(buttons.find((b) => b.id === "edit").enabled).toBe(true);
        expect(buttons.find((b) => b.id === "favorite").enabled).toBe(true);
        expect(buttons.find((b) => b.id === "export").enabled).toBe(false);
    });

    it("[m1] trash:false → AUCUN bouton corbeille proposé", () => {
        const enabled = enabledButtons({ edit: true, trash: false, restore: false, favorite: true });
        expect(enabled).toEqual(["edit", "favorite"]);
        expect(enabled).not.toContain("trash");
        expect(deriveButtons({ trash: false }).find((b) => b.id === "trash").enabled).toBe(false);
    });

    it("capacités absentes → aucun bouton (fail-closed)", () => {
        expect(enabledButtons(null)).toEqual([]);
        expect(enabledButtons({})).toEqual([]);
    });

    it("gating par item : trash sur vivant, restore sur corbeillé", () => {
        expect(itemAllowsButton("trash", { is_trashed: false })).toBe(true);
        expect(itemAllowsButton("trash", { is_trashed: true })).toBe(false);
        expect(itemAllowsButton("restore", { is_trashed: true })).toBe(true);
        expect(itemAllowsButton("restore", { is_trashed: false })).toBe(false);
        expect(itemAllowsButton("favorite", { is_trashed: true })).toBe(true);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("dispatch d'action null-safe", () => {
    function makeSource(capabilities, actions = {}) {
        return { id: "remote", capabilities, ...actions };
    }

    it("capabilityForAction mappe les actions réelles des providers", () => {
        expect(capabilityForAction("deleteImages")).toBe("trash");
        expect(capabilityForAction("emptyTrashcan")).toBe("trash");
        expect(capabilityForAction("restoreImages")).toBe("restore");
        expect(capabilityForAction("setTags")).toBe("tags");
        expect(capabilityForAction("runMetadataOperation")).toBe("autoTag");
        expect(capabilityForAction("download")).toBe("serverDownload");
        expect(capabilityForAction("loadEdits")).toBe("edit");
        expect(capabilityForAction("nope")).toBeNull();
        expect(Object.isFrozen(ACTION_CAPABILITIES)).toBe(true);
    });

    it("action présente + capacité true → appelée avec ses arguments", () => {
        const deleteImages = vi.fn(() => "ok");
        const src = makeSource({ trash: true }, { deleteImages });
        expect(hasAction(src, "deleteImages")).toBe(true);
        expect(dispatch(src, "deleteImages", [["a.png"], { permanent: false }])).toBe("ok");
        expect(deleteImages).toHaveBeenCalledWith(["a.png"], { permanent: false });
    });

    it("[m3] action null/absente → dispatch rend null et n'appelle rien", () => {
        const src = makeSource({ trash: true }, { deleteImages: null });
        expect(getAction(src, "deleteImages")).toBeNull();
        expect(hasAction(src, "deleteImages")).toBe(false);
        expect(dispatch(src, "deleteImages", [["a.png"]])).toBeNull();
    });

    it("[m3] action inconnue, source nulle ou capacité false → null, jamais d'exception", () => {
        const spy = vi.fn();
        const src = makeSource({ trash: false }, { deleteImages: spy });
        expect(dispatch(src, "deleteImages", [["a.png"]])).toBeNull();  // capacité false
        expect(spy).not.toHaveBeenCalled();
        expect(dispatch(src, "unknownAction", [])).toBeNull();
        expect(dispatch(null, "deleteImages", [])).toBeNull();
        expect(dispatch(undefined, "favorite")).toBeNull();
        expect(getAction(src, "")).toBeNull();
    });

    it("une capacité true SANS méthode ne suffit pas (pas d'appel fantôme)", () => {
        const src = makeSource({ favorite: true });
        expect(hasAction(src, "favorite")).toBe(false);
        expect(dispatch(src, "favorite", [["srv:1"]])).toBeNull();
    });

    it("un argument non-tableau est transmis tel quel (tolérance du contrat)", () => {
        const favorite = vi.fn(() => true);
        const src = makeSource({ favorite: true }, { favorite });
        expect(dispatch(src, "favorite", "srv:1")).toBe(true);
        expect(favorite).toHaveBeenCalledWith("srv:1");
    });

    it("les exceptions de l'hôte remontent (pas de swallow silencieux)", () => {
        const boom = () => { throw new Error("boom"); };
        const src = makeSource({ trash: true }, { deleteImages: boom });
        expect(() => dispatch(src, "deleteImages", [[]])).toThrow("boom");
    });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("vocabulaire de filtres", () => {
    const FULL = normalizeCapabilities({
        searchScopes: ["filename", "prompt", "workflow"],
        sortOptions: [...SORT_OPTIONS],
    });
    const FILENAME_ONLY = normalizeCapabilities({ searchScopes: ["filename"], sortOptions: [...SORT_OPTIONS] });

    it("statut / kind / favori normalisés (repli explicite)", () => {
        expect(normalizeStatus("trashed")).toBe("trashed");
        expect(normalizeStatus("ALL")).toBe("all");
        expect(normalizeStatus("bogus")).toBe(DEFAULT_STATUS);
        expect(normalizeStatus(null)).toBe(DEFAULT_STATUS);
        expect(normalizeKind("VIDEO")).toBe("video");
        expect(normalizeKind("all")).toBeNull();
        expect(normalizeKind("doc")).toBeNull();
        expect(normalizeFavorite(true)).toBe(true);
        expect(normalizeFavorite("0")).toBe(false);
        expect(normalizeFavorite("false")).toBe(false);
        expect(normalizeFavorite("")).toBeNull();
    });

    it("les valeurs par défaut ne sont pas émises (query minimale)", () => {
        expect(buildQuery({}, FULL)).toEqual({});
        expect(buildQuery({ status: "complete", kind: "all", favorite: null }, FULL)).toEqual({});
        expect(buildQuery({ sort: DEFAULT_SORT }, FULL)).toEqual({});
    });

    it("filtres nominaux → query canonique (aligné sur buildMediaListQuery)", () => {
        const query = buildQuery({
            filename_search: "  chat  ",
            tags: ["nuit", "nuit", "", "portrait"],
            subfolders: ["root", "upscale"],
            kind: "image",
            status: "all",
            from: "2024-01-01",
            to: "2024-12-31",
            favorite: true,
            sort: "name_asc",
            page: 3,
            limit: 60,
        }, FULL);
        expect(query).toEqual({
            status: "all",
            subfolders: ["", "upscale"],
            kind: "image",
            tags: ["nuit", "portrait"],
            q: "chat",
            from: "2024-01-01",
            to: "2024-12-31",
            favorite: true,
            sort: "name_asc",
            page: 3,
            limit: 60,
        });
    });

    it("subfolder « trashcan » bascule le statut sur trashed", () => {
        expect(buildQuery({ subfolders: ["trashcan"] }, FULL)).toEqual({ status: "trashed" });
        expect(buildQuery({ subfolders: ["trashcan"], status: "all" }, FULL))
            .toEqual({ status: "all" });
    });

    it("favori tri-état : true → true, false → false, null → absent", () => {
        expect(buildQuery({ favorite: true }, FULL).favorite).toBe(true);
        expect(buildQuery({ favorite: "0" }, FULL).favorite).toBe(false);
        expect(buildQuery({ favorite: "peut-être" }, FULL).favorite).toBeUndefined();
    });

    it("portées déclarées : prompt/workflow honorés seulement si déclarés", () => {
        const full = buildQuery({ prompt_search: "sunset", workflow_search: "sampler" }, FULL);
        expect(full.prompt_q).toBe("sunset");
        expect(full.workflow_q).toBe("sampler");

        const limited = buildQuery({ filename_search: "a", prompt_search: "sunset" }, FILENAME_ONLY);
        expect(limited.q).toBe("a");
        expect(limited.prompt_q).toBeUndefined();
        expect(unsupportedFilters({ filename_search: "a", prompt_search: "sunset" }, FILENAME_ONLY))
            .toEqual(["prompt_search"]);
    });

    it("une source sans searchScopes ne reçoit aucune recherche (fail-closed)", () => {
        const query = buildQuery({ filename_search: "chat" }, DEFAULT_CAPABILITIES);
        expect(query.q).toBeUndefined();
        expect(unsupportedFilters({ filename_search: "chat" }, DEFAULT_CAPABILITIES))
            .toEqual(["filename_search"]);
    });

    it("[m2] un tri inconnu retombe sur le défaut, il n'est jamais émis tel quel", () => {
        expect(resolveSort("bogus", FULL)).toBe(DEFAULT_SORT);
        expect(resolveSort("", FULL)).toBe(DEFAULT_SORT);
        expect(resolveSort(null, FULL)).toBe(DEFAULT_SORT);
        const query = buildQuery({ sort: "bogus" }, FULL);
        expect(query.sort).toBeUndefined();
        expect(query).toEqual({});
        expect(unsupportedFilters({ sort: "bogus" }, FULL)).toEqual(["sort"]);
    });

    it("[m2] un tri NON DÉCLARÉ par la source retombe sur son défaut", () => {
        const caps = normalizeCapabilities({ sortOptions: ["name_asc", "created_at_desc"] });
        expect(resolveSort("size_desc", caps)).toBe(DEFAULT_SORT);
        expect(resolveSort("name_asc", caps)).toBe("name_asc");
        expect(sortChoices(caps)).toEqual(["name_asc", "created_at_desc"]);
        // sortOptions non déclaré : le défaut reste utilisable, l'UI n'a pas de choix.
        expect(sortChoices(DEFAULT_CAPABILITIES)).toEqual([DEFAULT_SORT]);
        expect(resolveSort("size_asc", DEFAULT_CAPABILITIES)).toBe(DEFAULT_SORT);
    });

    it("un défaut non déclaré retombe sur le premier tri de la source", () => {
        const caps = normalizeCapabilities({ sortOptions: ["name_desc", "size_asc"] });
        expect(resolveSort("created_at_desc", caps)).toBe("name_desc");
    });

    it("page/limit invalides ignorés, valeurs fractionnaires tronquées", () => {
        expect(buildQuery({ page: 0, limit: -3 }, FULL)).toEqual({});
        expect(buildQuery({ page: "nope" }, FULL)).toEqual({});
        expect(buildQuery({ page: 2.9, limit: 10.4 }, FULL)).toEqual({ page: 2, limit: 10 });
    });

    it("queryToPairs : multi-valeurs répétées, booléens 1/0, racine conservée", () => {
        const pairs = queryToPairs(buildQuery({
            subfolders: ["root", "upscale"],
            tags: ["a", "b"],
            favorite: false,
            sort: "size_desc",
            page: 2,
        }, FULL));
        expect(pairs).toEqual([
            ["subfolders", ""],
            ["subfolders", "upscale"],
            ["tags", "a"],
            ["tags", "b"],
            ["favorite", "0"],
            ["sort", "size_desc"],
            ["page", "2"],
        ]);
        expect(queryToPairs(null)).toEqual([]);
        expect(queryToPairs({ q: "" })).toEqual([]);
    });

    it("buildQuery est robuste aux entrées nulles", () => {
        expect(buildQuery(null, null)).toEqual({});
        expect(buildQuery("nope", "nope")).toEqual({});
    });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("intégration : les 2 sources réelles dérivent leur UI du contrat", () => {
    // Matrices reconstituées depuis image_viewer_source.js (local) et
    // image_viewer_source_remote.js (remote) — mêmes clés, mêmes valeurs.
    const localCaps = normalizeCapabilities({
        edit: true, trash: true, export: true, extractInject: true, favorite: false,
        serverDownload: false, pollDelta: true, mediaPlayback: true, preloadFull: true,
        videoPreview: true, searchScopes: ["filename", "prompt", "workflow"],
    });
    const remoteCaps = normalizeCapabilities({
        edit: false, trash: false, export: false, extractInject: false, favorite: true,
        serverDownload: true, pollDelta: true, mediaPlayback: false, videoPreview: true,
        preloadFull: false, searchScopes: ["filename"],
    });

    it("boutons dérivés : local édite/supprime, remote favorite/télécharge", () => {
        const local = enabledButtons(localCaps);
        expect(local).toContain("edit");
        expect(local).toContain("trash");
        expect(local).toContain("export");
        expect(local).not.toContain("favorite");
        expect(local).not.toContain("serverDownload");

        const remote = enabledButtons(remoteCaps);
        expect(remote).toContain("favorite");
        expect(remote).toContain("serverDownload");
        expect(remote).not.toContain("edit");
        expect(remote).not.toContain("trash");
        expect(remote).not.toContain("export");
    });

    it("recherche : 3 portées en local, nom de fichier seul en remote (D3)", () => {
        expect(localCaps.searchScopes).toEqual(["filename", "prompt", "workflow"]);
        expect(remoteCaps.searchScopes).toEqual(["filename"]);
        const asked = { prompt_search: "sunset", workflow_search: "ksampler" };
        expect(buildQuery(asked, localCaps)).toEqual({ prompt_q: "sunset", workflow_q: "ksampler" });
        expect(buildQuery(asked, remoteCaps)).toEqual({});
        expect(unsupportedFilters(asked, remoteCaps)).toEqual(["prompt_search", "workflow_search"]);
    });

    it("items des deux sources → même forme canonique, clés distinctes", () => {
        const local = normalizeItem(localRow(), { source_id: "local" });
        const remote = normalizeItem(serverRaw(), { source_id: "remote" });
        expect(Object.keys(local).sort()).toEqual(Object.keys(remote).sort());
        expect(itemKey(local)).not.toBe(itemKey(remote));
        expect(itemSortKey(local)).toBeGreaterThan(0);
        expect(itemSortKey(remote)).toBeGreaterThan(0);
    });
});
