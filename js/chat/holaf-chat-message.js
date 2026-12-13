/* ═══════════════════════════════════════════════════════════════════════════
 * Holaf Chat — Brique HolafChatMessage · version 0.1.0
 * ─────────────────────────────────────────────────────────────────────────────
 * MODÈLE DE MESSAGE normalisé + opérations PURES.
 *
 * ZÉRO DOM, zéro markdown, zéro persistance, zéro réseau : la brique ne connaît
 * que des objets JavaScript — testable en Node pur (aucun `document`).
 * (Seule concession au pattern du kit : l'exposition globale
 *  `window.HolafChatMessage`, gardée par `typeof window !== "undefined"`.)
 *
 * À QUOI ÇA SERT
 *   Les trois fils de chat de l'écosystème (Pi-Web, Yuki, Blobby) modélisent le
 *   même objet de façons différentes : Blobby garde des lignes de texte, Yuki
 *   des blocs markdown, Pi-Web un `DisplayMessage` à blocs CHRONOLOGIQUES. Ce
 *   qui manque, c'est le CONTRAT de données commun — celui qu'un hôte peut
 *   sérialiser, dédupliquer, replier et rendre sans jamais se demander d'où il
 *   vient. C'est cette brique (et elle seule dans le socle) qui le porte.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 1. MODÈLE
 * ─────────────────────────────────────────────────────────────────────────────
 *   ChatBlock  { kind: string, text?: string, data?: object }
 *     `kind` est un ENSEMBLE OUVERT : text | thinking | toolCall | toolResult |
 *     image | file | ack sont nos défauts, mais l'hôte peut en inventer — la
 *     brique ne les INTERPRÈTE JAMAIS (aucun `switch` métier, passe-plat).
 *     Les kinds TEXTUELS connus (`TEXTUAL_KINDS` = text, thinking) portent du
 *     `text` ; un kind inconnu SANS `data` est traité comme textuel (on ne perd
 *     pas le texte d'un hôte) ; un kind avec `data` porte du `data` (le texte
 *     éventuel est écarté : un seul des deux champs selon la nature).
 *
 *   ChatMessage {
 *     id           identifiant unique (généré si absent) — identité de rendu.
 *     clientMsgId  identifiant CLIENT (dédup optimiste) ou null.
 *     role         ENSEMBLE OUVERT (user | assistant | blobby | action | …).
 *                  `blobby` et `action` passent : la brique ne filtre rien.
 *     kind         kind d'HÔTE ('action'|'recap'|'compaction'|'subagent_result')
 *                  ou null — jamais lu, transmis tel quel.
 *     ts           horodatage ms, ou null si non daté (null / 0 / NaN / ∞).
 *     blocks       blocs en ordre CHRONOLOGIQUE STRICT — jamais triés, jamais
 *                  réordonnés par cette brique.
 *     streaming    tour encore ouvert (la bulle peut grandir).
 *     stopReason   raison d'arrêt du provider (chaîne) ou null.
 *     errorMessage message d'erreur affichable ou null.
 *     usage        objet d'usage (tokens…) ou null — jamais lu.
 *     meta         SAC OPAQUE de l'hôte — jamais lu, jamais interprété.
 *   }
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 2. INVARIANTS (vérifiés par les tests)
 * ─────────────────────────────────────────────────────────────────────────────
 *   - l'ordre des blocks n'est JAMAIS modifié ; append ajoute en FIN ;
 *   - aucune fonction ne MUTE une liste reçue (toutes renvoient une nouvelle
 *     liste ; `replaceById` sans correspondance renvoie la MÊME référence) ;
 *   - `dedupeMessages` et `reduceMessages` sont IDEMPOTENTS : rejouer les mêmes
 *     entrées depuis le même état initial produit le même état ;
 *   - `mergeStreamingDelta` sans texte renvoie la MÊME référence (no-op) — un
 *     delta vide ne crée jamais de bulle orpheline ;
 *   - `reduceMessages` ne produit AUCUN message non rendable (sauf un message
 *     encore `streaming`, dont les blocs arrivent par deltas).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 3. TEMPS (« daté » ≠ « ordonné »)
 * ─────────────────────────────────────────────────────────────────────────────
 *   `dayKey` / `groupByDay` / `daySeparatorIndices` / `formatDayLabel` sont des
 *   PORTAGES STRICTS de `Pi-Web/frontend/src/utils/day-separator.ts` :
 *   - `ts <= 0`, NaN, ±∞ = « pas d'horodatage » (sentinelle du fil) ;
 *   - la journée est LOCALE (le format de clé est interne, jamais affiché) ;
 *   - une entrée non datée n'ouvre JAMAIS de séparateur et ne DÉPLACE jamais le
 *     repère de jour (elle rejoint le groupe courant) ;
 *   - le libellé est TOUJOURS la date complète (« Sunday 4 February 2024 »),
 *     sans « Aujourd'hui » / « Hier » (choix explicite de l'utilisateur).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 4. LIBELLÉS
 * ─────────────────────────────────────────────────────────────────────────────
 *   Aucun libellé affiché ici, donc aucune clé i18n : `formatDayLabel` prend une
 *   `locale` BCP-47 (`en-US` par défaut, la traduction viendra plus tard).
 * ═════════════════════════════════════════════════════════════════════════ */

const VERSION = "0.1.0";

/** Kinds de bloc qui portent du TEXTE (le reste porte du `data`). */
const TEXTUAL_KINDS = Object.freeze(["text", "thinking"]);

/** Kinds d'hôte documentés (jamais interprétés : simple aide à l'écriture). */
const HOST_KINDS = Object.freeze(["action", "recap", "compaction", "subagent_result"]);

// ─── Identifiants ────────────────────────────────────────────────────────────
// Compteur monotone + suffixe aléatoire : unique même si deux messages sont
// créés dans la même milliseconde (le cas courant d'un rejeu de session).
let idSeq = 0;

function nextId() {
    idSeq += 1;
    const salt = Math.random().toString(36).slice(2, 8);
    return "cm_" + Date.now().toString(36) + "_" + idSeq.toString(36) + "_" + salt;
}

// ─── Normalisation des champs ────────────────────────────────────────────────

/**
 * Horodatage exploitable ou null. `0`, NaN, ±Infinity, négatif = non daté
 * (sentinelle historique du fil : un message sans date n'est pas « de 1970 »).
 */
function normalizeTs(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
    return value;
}

function isPlainObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

/** `true` si le kind est textuel (connu, ou inconnu mais sans `data`). */
function isTextualKind(kind) {
    return TEXTUAL_KINDS.indexOf(kind) !== -1;
}

/**
 * Normalise un bloc. Ne lève JAMAIS sur un contenu malformé : tout ce qui n'est
 * pas un bloc exploitable devient un bloc texte vide.
 *
 * Règles (cf. en-tête § 1) :
 *   - null / undefined            → { kind: "text", text: "" }
 *   - chaîne                      → { kind: "text", text: chaîne } (raccourci)
 *   - `kind` absent / blanc / non
 *     chaîne                      → "text"
 *   - kind textuel (ou inconnu sans `data`) → { kind, text }
 *   - kind non textuel            → { kind, data }
 */
function normalizeBlock(block) {
    if (block === undefined || block === null) return { kind: "text", text: "" };
    if (typeof block === "string") return { kind: "text", text: block };
    if (!isPlainObject(block)) return { kind: "text", text: "" };

    const kind = (typeof block.kind === "string" && block.kind.trim() !== "")
        ? block.kind
        : "text";
    const hasData = block.data !== undefined && block.data !== null;
    const textual = isTextualKind(kind) || !hasData;

    if (textual) {
        let text = "";
        if (typeof block.text === "string") text = block.text;
        else if (block.text !== undefined && block.text !== null) text = String(block.text);
        return { kind, text };
    }
    return { kind, data: isPlainObject(block.data) ? block.data : {} };
}

function normalizeBlocks(value) {
    if (!Array.isArray(value)) return [];
    return value.map(normalizeBlock);
}

/** Sac `meta` : objet repris TEL QUEL (l'hôte peut y garder ses références). */
function normalizeMeta(value) {
    return isPlainObject(value) ? value : {};
}

// ─── Création ────────────────────────────────────────────────────────────────

/**
 * Crée un message normalisé.
 *
 * @param {object} input champs du ChatMessage (tous optionnels sauf `role`).
 * @returns {object} ChatMessage (nouvelle liste de blocs, aucun partage avec
 *   l'entrée hormis le sac `meta`).
 * @throws {TypeError} si `role` est absent ou n'est pas une chaîne — c'est le
 *   SEUL cas où la brique lève : un message sans locuteur n'est pas un message.
 */
function createMessage(input) {
    const src = isPlainObject(input) ? input : {};
    if (typeof src.role !== "string") {
        throw new TypeError(
            "HolafChatMessage.createMessage : `role` est requis (chaîne non nulle)."
        );
    }
    return {
        id: (typeof src.id === "string" && src.id !== "") ? src.id : nextId(),
        clientMsgId: (typeof src.clientMsgId === "string" && src.clientMsgId !== "")
            ? src.clientMsgId
            : null,
        role: src.role,
        kind: (typeof src.kind === "string" && src.kind !== "") ? src.kind : null,
        ts: normalizeTs(src.ts),
        blocks: normalizeBlocks(src.blocks),
        streaming: src.streaming === true,
        stopReason: typeof src.stopReason === "string" ? src.stopReason : null,
        errorMessage: typeof src.errorMessage === "string" ? src.errorMessage : null,
        usage: isPlainObject(src.usage) ? src.usage : null,
        meta: normalizeMeta(src.meta),
    };
}

// ─── Opérations sur UN message ───────────────────────────────────────────────

/** Ajoute un bloc en FIN de liste (ordre chronologique strict). Retourne `msg`. */
function appendBlock(message, block) {
    if (!isPlainObject(message)) return message;
    if (!Array.isArray(message.blocks)) message.blocks = [];
    message.blocks.push(normalizeBlock(block));
    return message;
}

/**
 * Concatène un delta de streaming au DERNIER bloc du kind demandé.
 *
 * - delta non-chaîne ou chaîne vide → MÊME référence (no-op) ;
 * - dernier bloc du kind trouvé ET textuel → concaténation en place ;
 * - aucun bloc de ce kind (ou dernier bloc non textuel) → `appendBlock`.
 *
 * Le `message` est muté (comme `appendBlock`) : `reduceMessages` clone avant,
 * pour ne jamais toucher l'état d'un hôte.
 */
function mergeStreamingDelta(message, delta, opts) {
    if (!isPlainObject(message)) return message;
    if (typeof delta !== "string" || delta === "") return message;
    const options = isPlainObject(opts) ? opts : {};
    const blockKind = (typeof options.blockKind === "string" && options.blockKind !== "")
        ? options.blockKind
        : "text";

    if (!Array.isArray(message.blocks)) message.blocks = [];
    for (let i = message.blocks.length - 1; i >= 0; i -= 1) {
        const block = message.blocks[i];
        if (!block || typeof block !== "object" || block.kind !== blockKind) continue;
        // DERNIER bloc de ce kind : s'il ne peut pas porter de texte (data),
        // on n'en fabrique pas un hybride — on ouvre un bloc neuf en fin.
        if (typeof block.text === "string") {
            block.text += delta;
            return message;
        }
        break;
    }
    message.blocks.push({ kind: blockKind, text: delta });
    return message;
}

/** Ferme le tour de streaming. Retourne `msg`. */
function sealStreaming(message) {
    if (!isPlainObject(message)) return message;
    message.streaming = false;
    return message;
}

/**
 * `true` si le message porte quelque chose à afficher : au moins un bloc avec du
 * texte non blanc OU un `data` non vide. Ne juge PAS `errorMessage` (un message
 * d'erreur sans bloc n'a pas de bulle : l'hôte affiche l'erreur autrement).
 */
function isRenderable(message) {
    if (!isPlainObject(message)) return false;
    const blocks = Array.isArray(message.blocks) ? message.blocks : [];
    for (const block of blocks) {
        if (!block || typeof block !== "object") continue;
        if (typeof block.text === "string" && block.text.trim() !== "") return true;
        if (isPlainObject(block.data) && Object.keys(block.data).length > 0) return true;
    }
    return false;
}

// ─── Opérations sur une LISTE (jamais de mutation) ────────────────────────────

/**
 * Déduplique par `clientMsgId` (première occurrence gagnante). Les messages sans
 * `clientMsgId` sont TOUJOURS conservés (rien ne permet de les dédoublonner).
 * Ordre préservé ; idempotent ; renvoie une NOUVELLE liste.
 */
function dedupeMessages(list) {
    const src = Array.isArray(list) ? list : [];
    const seen = Object.create(null);
    const out = [];
    for (const message of src) {
        const key = (isPlainObject(message) && typeof message.clientMsgId === "string"
            && message.clientMsgId !== "")
            ? message.clientMsgId
            : null;
        if (key !== null) {
            if (seen[key] === true) continue;
            seen[key] = true;
        }
        out.push(message);
    }
    return out;
}

/** Préfixe un message (index 0) — renvoie une NOUVELLE liste. */
function insertTop(list, message) {
    const src = Array.isArray(list) ? list : [];
    return [message, ...src];
}

/**
 * Remplace un message par `{ ...ancien, ...patch }` à la MÊME position.
 * L'`id` est celui de l'élément trouvé (l'identité ne change pas de place).
 * `id` absent → la MÊME référence de liste (aucune allocation inutile).
 */
function replaceById(list, id, patch) {
    const src = Array.isArray(list) ? list : [];
    if (typeof id !== "string") return src;
    const index = src.findIndex((m) => isPlainObject(m) && m.id === id);
    if (index === -1) return src;
    const out = src.slice();
    out[index] = { ...src[index], ...(isPlainObject(patch) ? patch : {}), id: src[index].id };
    return out;
}

/** Retire le(s) message(s) d'`id` donné. Inconnu → MÊME référence. */
function removeById(list, id) {
    const src = Array.isArray(list) ? list : [];
    if (typeof id !== "string") return src;
    const out = src.filter((m) => !(isPlainObject(m) && m.id === id));
    return out.length === src.length ? src : out;
}

// ─── Journées ────────────────────────────────────────────────────────────────

/**
 * Clé de jour LOCAL (YYYY-MM-DD) d'un horodatage ms, ou null si non daté.
 * Format purement INTERNE (comparaison) : jamais affiché, donc insensible à la
 * locale de l'utilisateur.
 */
function dayKey(timestamp) {
    if (typeof timestamp !== "number" || !Number.isFinite(timestamp) || timestamp <= 0) return null;
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return null;
    return date.getFullYear()
        + "-" + String(date.getMonth() + 1).padStart(2, "0")
        + "-" + String(date.getDate()).padStart(2, "0");
}

function tsOf(entry, getTs) {
    if (typeof entry === "number") return entry;
    if (getTs) return getTs(entry);
    return (entry && typeof entry === "object") ? entry.ts : undefined;
}

/**
 * Regroupe une liste ORDONNÉE par journée locale.
 *
 * @param {Array} list messages (ou entrées portant `ts`).
 * @param {{getTs?: function}} [opts] extracteur d'horodatage (défaut `m.ts`).
 * @returns {Array<{key: string|null, entries: Array}>} groupes dans l'ordre.
 *
 * Choix explicite (même sémantique que `daySeparatorIndices`) : une entrée NON
 * datée ne DÉPLACE jamais le repère de jour.
 *   - avant le premier repère (début de fil) → groupe `key: null` ;
 *   - après un repère → elle rejoint le groupe du jour COURANT (une bulle non
 *     datée entre deux messages du même jour appartient à cette journée).
 * Conséquence : un même jour peut être coupé en deux groupes si un jour
 * différent s'intercale — c'est l'ordre du fil qui commande, jamais un tri.
 */
function groupByDay(list, opts) {
    const src = Array.isArray(list) ? list : [];
    const options = isPlainObject(opts) ? opts : {};
    const getTs = typeof options.getTs === "function" ? options.getTs : null;
    const groups = [];
    let lastDay = null;

    for (const entry of src) {
        const key = dayKey(tsOf(entry, getTs));
        if (key === null) {
            if (groups.length === 0) groups.push({ key: null, entries: [] });
            groups[groups.length - 1].entries.push(entry);
            continue;
        }
        if (key !== lastDay) {
            groups.push({ key, entries: [] });
            lastDay = key;
        }
        groups[groups.length - 1].entries.push(entry);
    }
    return groups;
}

/**
 * Indices des entrées qui OUVRENT une journée : la première entrée datée, puis
 * chaque entrée dont le jour diffère de la dernière entrée datée. Les entrées
 * non datées sont ignorées (ni séparateur, ni déplacement du repère).
 *
 * Accepte des horodatages nus (`number`) ou des messages (via `opts.getTs`).
 */
function daySeparatorIndices(list, opts) {
    const src = Array.isArray(list) ? list : [];
    const options = isPlainObject(opts) ? opts : {};
    const getTs = typeof options.getTs === "function" ? options.getTs : null;
    const out = [];
    let last = null;
    for (let i = 0; i < src.length; i += 1) {
        const key = dayKey(tsOf(src[i], getTs));
        if (key === null || key === last) continue;
        out.push(i);
        last = key;
    }
    return out;
}

/** Première lettre en majuscule, le reste inchangé (« sunday » → « Sunday »). */
function capitalize(value) {
    const s = String(value === undefined || value === null ? "" : value);
    return s.length === 0 ? s : s[0].toLocaleUpperCase() + s.slice(1);
}

/**
 * Libellé d'une journée : TOUJOURS la date complète localisée, dans le fuseau
 * LOCAL — « Sunday 4 February 2024 » (en-US, défaut) / « Dimanche 4 Février
 * 2024 » (fr-FR). Jour de la semaine ET mois capitalisés, sans virgule.
 * Horodatage illisible → "".
 *
 * @param {number} timestamp ms.
 * @param {{locale?: string}} [opts] locale BCP-47 (défaut « en-US »).
 */
function formatDayLabel(timestamp, opts) {
    if (dayKey(timestamp) === null) return "";
    const options = isPlainObject(opts) ? opts : {};
    const locale = (typeof options.locale === "string" && options.locale !== "")
        ? options.locale
        : "en-US";
    let parts;
    try {
        parts = new Intl.DateTimeFormat(locale, {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
        }).formatToParts(new Date(timestamp));
    } catch (error) {
        return ""; // locale invalide : on ne casse pas le rendu du fil
    }
    const part = (type) => {
        const found = parts.find((p) => p.type === type);
        return found ? found.value : "";
    };
    return capitalize(part("weekday")) + " " + part("day") + " "
        + capitalize(part("month")) + " " + part("year");
}

// ─── Réduction (fold pur d'événements) ───────────────────────────────────────

/** Normalise un message entrant d'événement en préservant son `id` donné. */
function incomingMessage(raw, fallbackId) {
    if (!isPlainObject(raw)) return null;
    if (typeof raw.role !== "string") return null; // pas de locuteur → ignoré
    const id = (typeof raw.id === "string" && raw.id !== "") ? raw.id : fallbackId;
    return createMessage({ ...raw, id });
}

function applyAppend(list, raw) {
    // Identifiant déterministe quand l'événement n'en porte pas : rejouer la
    // même suite depuis le même état initial produit EXACTEMENT le même état.
    const message = incomingMessage(raw, "cm_evt_" + list.length);
    if (!message) return list;
    // Aucun message non rendable produit (sauf un tour encore ouvert).
    if (!isRenderable(message) && message.streaming !== true) return list;
    return [...list, message];
}

function applyDelta(list, evt, blockKind) {
    const id = (typeof evt.id === "string" && evt.id !== "") ? evt.id : null;
    const clientMsgId = (typeof evt.clientMsgId === "string" && evt.clientMsgId !== "")
        ? evt.clientMsgId
        : null;
    if (id === null && clientMsgId === null) return list; // cible inconnue
    if (typeof evt.text !== "string" || evt.text === "") return list;

    let index = -1;
    for (let i = list.length - 1; i >= 0; i -= 1) {
        const m = list[i];
        if (!isPlainObject(m)) continue;
        if (id !== null ? m.id === id : m.clientMsgId === clientMsgId) {
            index = i;
            break;
        }
    }
    // Delta orphelin : IGNORÉ — jamais de bulle sans message.
    if (index === -1) return list;

    // Clone du message ET de ses blocs : l'état d'entrée n'est jamais muté
    // (rejouer la même suite depuis le même état initial reste possible).
    const current = list[index];
    const next = {
        ...current,
        blocks: (Array.isArray(current.blocks) ? current.blocks : [])
            .map((block) => (isPlainObject(block) ? { ...block } : block)),
    };
    mergeStreamingDelta(next, evt.text, { blockKind });
    const out = list.slice();
    out[index] = next;
    return out;
}

function applySeal(list, id) {
    const target = (typeof id === "string" && id !== "") ? id : null;
    let index = -1;
    if (target !== null) {
        index = list.findIndex((m) => isPlainObject(m) && m.id === target);
    } else {
        for (let i = list.length - 1; i >= 0; i -= 1) {
            if (isPlainObject(list[i]) && list[i].streaming === true) {
                index = i;
                break;
            }
        }
    }
    if (index === -1 || list[index].streaming !== true) return list;
    const out = list.slice();
    out[index] = { ...list[index], streaming: false };
    return out;
}

function applyRemove(list, id) {
    if (typeof id !== "string" || id === "") return list; // pas de cible : no-op
    return removeById(list, id);
}

/**
 * Replie une suite d'événements de chat en une liste de messages — FOLD PUR.
 *
 * Événements :
 *   { type: "append", message }                 ajoute un message (fin de liste)
 *   { type: "delta", id?, clientMsgId?, text }  concatène au dernier bloc texte
 *   { type: "seal", id? }                       ferme le streaming (dernier si
 *                                               `id` absent)
 *   { type: "remove", id }                      retire un message
 * Un événement inconnu (ou malformé) est IGNORÉ. Un delta sans cible est
 * ignoré (aucune bulle orpheline). Aucune exception n'est levée.
 *
 * @param {Array<object>} events suite d'événements.
 * @param {{initial?: Array<object>, blockKind?: string}} [opts]
 *   `initial` = état de départ (jamais muté) ; `blockKind` = kind visé par les
 *   deltas (`text` par défaut).
 * @returns {Array<object>} NOUVELLE liste de messages.
 */
function reduceMessages(events, opts) {
    const options = isPlainObject(opts) ? opts : {};
    const initial = Array.isArray(options.initial) ? options.initial : [];
    const blockKind = (typeof options.blockKind === "string" && options.blockKind !== "")
        ? options.blockKind
        : "text";
    const source = Array.isArray(events) ? events : [];
    let list = initial.slice();

    for (const evt of source) {
        if (!isPlainObject(evt) || typeof evt.type !== "string") continue;
        switch (evt.type) {
            case "append": list = applyAppend(list, evt.message); break;
            case "delta": list = applyDelta(list, evt, blockKind); break;
            case "seal": list = applySeal(list, evt.id); break;
            case "remove": list = applyRemove(list, evt.id); break;
            default: break; // événement inconnu : ignoré
        }
    }
    return list;
}

/* ── Exposition ──────────────────────────────────────────────────────────── */

/** API publique, agrégée pour les hôtes qui chargent le fichier en global. */
const HolafChatMessage = Object.freeze({
    VERSION,
    TEXTUAL_KINDS,
    HOST_KINDS,
    createMessage,
    normalizeBlock,
    appendBlock,
    mergeStreamingDelta,
    sealStreaming,
    isRenderable,
    dedupeMessages,
    insertTop,
    replaceById,
    removeById,
    dayKey,
    groupByDay,
    daySeparatorIndices,
    formatDayLabel,
    reduceMessages,
});

// Exposition globale (scripts classiques de la page) — pattern du kit.
if (typeof window !== "undefined") {
    window.HolafChatMessage = HolafChatMessage;
}

export {
    VERSION,
    TEXTUAL_KINDS,
    HOST_KINDS,
    createMessage,
    normalizeBlock,
    appendBlock,
    mergeStreamingDelta,
    sealStreaming,
    isRenderable,
    dedupeMessages,
    insertTop,
    replaceById,
    removeById,
    dayKey,
    groupByDay,
    daySeparatorIndices,
    formatDayLabel,
    reduceMessages,
    HolafChatMessage,
};

export default HolafChatMessage;
