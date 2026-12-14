/* ═══════════════════════════════════════════════════════════════════════════
 * Holaf Chat — Brique HolafChatActions · version 0.1.0
 * ───────────────────────────────────────────────────────────────────────────
 * ACTIONS PAR MESSAGE d'un fil de chat. Deux étages, un seul fichier :
 *   1. CŒUR PUR — `availableActions(message, opts)` : QUELLES actions sont
 *      proposées pour ce message, et dans QUEL ÉTAT (`enabled` ou désactivée
 *      avec une RAISON lisible par l'hôte). Aucun DOM, aucun état : la décision
 *      dépend uniquement du message et d'un petit contexte de tour.
 *      C'est le cœur qui porte la règle, pas la barre DOM : un hôte qui a déjà
 *      sa barre peut l'appeler seul.
 *   2. PARTIE DOM — `createMessageActions({actions, labels, onAction,
 *      classNames, reactions})` : une barre discrète (un bouton par action),
 *      un MENU CONTEXTUEL ANCRÉ pour les réactions (`menuPlacement`, reprise de
 *      Yuki `public/ui/reactions.js`), navigation clavier complète et libellés
 *      INJECTÉS. La copie est faite par la brique (elle a le texte du message) ;
 *      citer / réessayer / réagir sont DÉLÉGUÉS à l'hôte via `onAction`.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * D'OÙ VIENNENT LES RÈGLES (sources réelles, pas d'invention)
 * ─────────────────────────────────────────────────────────────────────────────
 *   • `REACTIONS` / `REACTION_GROUPS` / `reactionById` / `menuPlacement` :
 *     reprise de Yuki `public/ui/reactions.js` (catalogue identifiant par
 *     identifiant, placement du menu flottant au-dessus du bouton quand il n'y
 *     a pas la place en dessous). Le catalogue est FR (source Yuki) et reste
 *     INJECTABLE : l'hôte passe sa propre liste si ses libellés diffèrent.
 *   • « Annuler » (undo) d'une pastille d'action et « Réessayer » de la carte
 *     d'erreur (Blobby) : d'où la RAISON de désactivation — une action
 *     disponible mais impossible MAINTENANT est rendue `enabled:false` avec
 *     une raison, jamais retirée en silence (l'utilisateur ne voit pas sa barre
 *     changer de forme sous son curseur).
 *   • `onRetry(anchorId)` et copie de message (Pi-Web) : d'où l'exigence d'un
 *     IDENTIFIANT STABLE pour `retry` et `react` — sans identifiant, l'hôte ne
 *     saurait pas quoi rejouer ni où persister la réaction, donc l'action est
 *     désactivée (`no_id`) et non proposée à l'aveugle.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * RÈGLES DU CŒUR (contrat figé)
 * ─────────────────────────────────────────────────────────────────────────────
 *   rôle `system` (ou rôle inconnu/vide) ⇒ AUCUNE action : une ligne d'état,
 *     un séparateur ou une carte d'erreur ne sont pas de la conversation.
 *   rôle `user`      ⇒ copy, quote, retry.
 *   rôle `assistant` ⇒ copy, quote, retry, react.
 *   (`blobby`, `bot` et `model` sont des alias d'assistant ; `human` de user.)
 *   ORDRE : copy, quote, retry, react — sauf message PORTANT UNE ERREUR, où
 *     `retry` passe en tête (c'est l'action attendue).
 *   `retry` : désactivé pendant un tour actif (`turn_active`) et sans
 *     identifiant stable (`no_id`) ; un message porteur d'erreur y a droit
 *     quel que soit son rôle (sauf `system`).
 *   `react` : désactivé pendant un tour actif (le message n'est pas encore
 *     définitif) et sans identifiant stable.
 *   `copy` / `quote` : retirés si le message n'a AUCUN texte ; jamais
 *     désactivés par un tour actif (ils ne touchent pas au flux).
 *   `reason` vaut `null` quand l'action est disponible, sinon un CODE stable
 *     (`turn_active`, `no_id`) que l'hôte traduit.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * LIBELLÉS (anglais par défaut, INJECTABLES — aucune clé i18n)
 * ─────────────────────────────────────────────────────────────────────────────
 *   labels = {
 *     group: "Message actions", copy: "Copy", quote: "Quote",
 *     retry: "Retry", react: "React", close: "Close", menu: "Reactions",
 *     removeReaction: "Remove reaction",
 *     copied: "Copied", copyFailed: "Copy failed",
 *     reason: { turn_active: "A turn is running", no_id: "Unidentified message" },
 *   }
 *   Un libellé manquant, vide ou qui LÈVE retombe sur le défaut anglais.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CSS : scopé `.holaf-chat-actions*`, exposé par `getCss()`, injectable
 * (`injectStyles`, `nonce`, `configure`). Un hôte qui possède DÉJÀ son style
 * passe ses classes (`classNames`) et `injectStyles: false` — la brique
 * n'impose alors AUCUNE apparence, seulement l'ARBRE et l'ÉTAT.
 * ═════════════════════════════════════════════════════════════════════════ */

const VERSION = "0.1.0";

/* ═══════════════════════ 1. CŒUR PUR ═══════════════════════════════════ */

/** Alias de rôles → rôle canonique (`user` / `assistant` / `system`). */
const ROLE_ALIASES = Object.freeze({
    user: "user",
    human: "user",
    assistant: "assistant",
    bot: "assistant",
    blobby: "assistant",
    model: "assistant",
    system: "system",
});

/** Ordre par défaut des actions dans la barre. */
const ACTION_ORDER = Object.freeze(["copy", "quote", "retry", "react"]);

/** Rôles pour lesquels `retry` est proposé par défaut. */
const RETRY_ROLES = Object.freeze(["user", "assistant"]);

/** Codes de raison de désactivation (stables, traduits par l'hôte). */
const REASONS = Object.freeze({
    TURN_ACTIVE: "turn_active",
    NO_ID: "no_id",
});

const DEFAULT_LABELS = Object.freeze({
    group: "Message actions",
    copy: "Copy",
    quote: "Quote",
    retry: "Retry",
    react: "React",
    close: "Close",
    menu: "Reactions",
    removeReaction: "Remove reaction",
    copied: "Copied",
    copyFailed: "Copy failed",
    reason: Object.freeze({
        [REASONS.TURN_ACTIVE]: "A turn is running",
        [REASONS.NO_ID]: "Unidentified message",
    }),
});

/** Fusionne des libellés d'hôte avec les défauts (défaut gagnant si vide). */
function mergeLabels(labels) {
    const out = {};
    for (const key of Object.keys(DEFAULT_LABELS)) {
        const fallback = DEFAULT_LABELS[key];
        const value = labels ? labels[key] : undefined;
        if (key === "reason") {
            const merged = Object.assign({}, fallback);
            const incoming = value && typeof value === "object" ? value : null;
            if (incoming) {
                for (const code of Object.keys(incoming)) {
                    const text = incoming[code];
                    if (typeof text === "string" && text.trim() !== "") merged[code] = text;
                }
            }
            out.reason = merged;
            continue;
        }
        out[key] = (typeof value === "string" && value.trim() !== "") ? value : fallback;
    }
    return out;
}

/** Libellé lisible d'une raison de désactivation (jamais un code brut). */
function reasonText(reason, labels) {
    const l = mergeLabels(labels);
    if (!reason) return "";
    return l.reason[reason] || String(reason);
}

/** Rôle canonique d'un message (`""` si inconnu). */
function normalizeRole(message) {
    const raw = message && typeof message === "object" ? message.role : message;
    if (typeof raw !== "string") return "";
    return ROLE_ALIASES[raw.trim().toLowerCase()] || "";
}

/**
 * Texte PLAT d'un message : chaîne, `{text}`, `{parts:[…]}` (parties `text`
 * recollées, images ignorées), `{content}` chaîne ou parties. Jamais `[object
 * Object]`, jamais le HTML.
 */
function messageText(message) {
    if (typeof message === "string") return message;
    if (!message || typeof message !== "object") return "";
    const direct = [message.text, message.plainText, message.body];
    for (const candidate of direct) {
        if (typeof candidate === "string" && candidate !== "") return candidate;
    }
    const content = message.content;
    if (typeof content === "string" && content !== "") return content;
    const list = Array.isArray(message.parts) ? message.parts : (Array.isArray(content) ? content : null);
    if (list) {
        const chunks = [];
        for (const part of list) {
            if (typeof part === "string") { if (part !== "") chunks.push(part); continue; }
            if (part && typeof part.text === "string" && part.text !== "") chunks.push(part.text);
        }
        return chunks.join("\n\n");
    }
    return "";
}

/** Identifiant STABLE du message (`""` si absent) — jamais inventé côté brique. */
function messageId(message) {
    if (!message || typeof message !== "object") return "";
    const id = message.id !== undefined && message.id !== null ? message.id
        : (message.entryId !== undefined && message.entryId !== null ? message.entryId
            : (message.messageId !== undefined && message.messageId !== null ? message.messageId : ""));
    return typeof id === "number" ? String(id) : (typeof id === "string" ? id : "");
}

/** Le message porte-t-il une erreur (champ, code ou drapeau) ? */
function hasError(message) {
    if (!message || typeof message !== "object") return false;
    if (message.error) return true;
    if (message.isError === true) return true;
    const status = message.status;
    return typeof status === "string" && status.toLowerCase() === "error";
}

function action(id, enabled, reason) {
    return { id, enabled: enabled !== false, reason: enabled === false ? (reason || null) : null };
}

/**
 * ACTIONS DISPONIBLES pour un message, dans l'ordre d'affichage.
 *
 * @param {object|string} message `{role, id?, text?, error?, status?}`
 * @param {object} [opts]
 * @param {boolean} [opts.turnActive]  un tour est en cours (retry/react bloqués)
 * @param {boolean} [opts.allowRetry=true] l'hôte autorise « Réessayer »
 * @param {boolean} [opts.allowQuote=true] l'hôte autorise « Citer »
 * @param {boolean} [opts.reactions=true] `false` = aucune réaction proposée
 * @param {string[]} [opts.retryRoles] rôles acceptant `retry`
 * @returns {{id:string, enabled:boolean, reason:string|null}[]}
 */
function availableActions(message, opts) {
    const o = opts || {};
    const role = normalizeRole(message);
    if (!role || role === "system") return [];

    const text = messageText(message);
    const id = messageId(message);
    const errored = hasError(message);
    const turnActive = o.turnActive === true;
    const retryRoles = Array.isArray(o.retryRoles) && o.retryRoles.length
        ? o.retryRoles.map((r) => ROLE_ALIASES[String(r).toLowerCase()] || "")
        : RETRY_ROLES;

    const out = [];

    // copy / quote : seulement s'il y a du TEXTE (copier du vide n'a pas de sens).
    if (text.trim() !== "") {
        out.push(action("copy", true));
        if (o.allowQuote !== false) out.push(action("quote", true));
    }

    // retry : le rôle compte, SAUF pour un message porteur d'erreur.
    const retryOffered = o.allowRetry !== false
        && (errored ? true : retryRoles.indexOf(role) !== -1);
    if (retryOffered) {
        if (!id) out.push(action("retry", false, REASONS.NO_ID));
        else out.push(action("retry", !turnActive, turnActive ? REASONS.TURN_ACTIVE : null));
    }

    // react : sur une RÉPONSE (assistant) uniquement, et sur un message définitif.
    if (o.reactions !== false && role === "assistant") {
        if (!id) out.push(action("react", false, REASONS.NO_ID));
        else out.push(action("react", !turnActive, turnActive ? REASONS.TURN_ACTIVE : null));
    }

    // Un message en erreur : « Réessayer » en TÊTE (l'action attendue).
    if (errored) {
        out.sort((a, b) => {
            const score = (item) => (item.id === "retry" ? -1 : ACTION_ORDER.indexOf(item.id));
            return score(a) - score(b);
        });
    }
    return out;
}

/** L'action `id` de cette liste est-elle utilisable ? */
function isActionEnabled(actions, id) {
    const list = Array.isArray(actions) ? actions : [];
    for (const item of list) {
        if (item && item.id === id) return item.enabled === true;
    }
    return false;
}

/** Identifiants des actions UTILISABLES (pratique pour les tests et l'hôte). */
function enabledActionIds(actions) {
    return (Array.isArray(actions) ? actions : [])
        .filter((item) => item && item.enabled === true)
        .map((item) => item.id);
}

/* ── Réactions (reprises de Yuki `public/ui/reactions.js`) ──────────────── */

/** Sections du menu de réactions (miroir de Yuki). */
const REACTION_GROUPS = Object.freeze([
    Object.freeze({ id: "judgement", title: "Jugement technique", meaning: "sur la QUALITÉ de la réponse ⇒ corrige le COMPORTEMENT" }),
    Object.freeze({ id: "emotion", title: "Réaction émotionnelle", meaning: "sur le CONTENU (registre casual) ⇒ informe sur le REGISTRE" }),
    Object.freeze({ id: "mood", title: "Humeur", meaning: "sur MOI, pas sur le message ⇒ module le TON" }),
    Object.freeze({ id: "gratitude", title: "Gratitude", meaning: "un MERCI ⇒ accusé de réception : rien à corriger, rien à moduler" }),
]);

/** Catalogue des réactions (identifiants et libellés VERBATIM de Yuki). */
const REACTIONS = Object.freeze([
    Object.freeze({ id: "utile", group: "judgement", emoji: "👍", label: "Utile", hint: "La réponse était ce qu'il fallait." }),
    Object.freeze({ id: "a-cote", group: "judgement", emoji: "👎", label: "À côté", hint: "La réponse ne répond pas à la question posée." }),
    Object.freeze({ id: "trop-long", group: "judgement", emoji: "🐢", label: "Trop long", hint: "Trop de texte pour ce qui était demandé." }),
    Object.freeze({ id: "trop-bavard", group: "judgement", emoji: "⚡", label: "Trop bavard", hint: "Trop de détails, de relances ou de remplissage." }),
    Object.freeze({ id: "incompris", group: "judgement", emoji: "❓", label: "Incompris", hint: "La demande n'a pas été comprise." }),
    Object.freeze({ id: "faux", group: "judgement", emoji: "⚠️", label: "Faux", hint: "Une affirmation de la réponse est fausse." }),
    Object.freeze({ id: "rire", group: "emotion", emoji: "😄", label: "Ça me fait rire", hint: "Ça m'a amusé — un ressenti, pas un avis sur la qualité." }),
    Object.freeze({ id: "touche", group: "emotion", emoji: "😢", label: "Ça me touche", hint: "Ça m'a ému." }),
    Object.freeze({ id: "reflexion", group: "emotion", emoji: "🤔", label: "Ça me fait réfléchir", hint: "Ça m'a donné à penser." }),
    Object.freeze({ id: "indifferent", group: "emotion", emoji: "😐", label: "Ça me laisse indifférent", hint: "Ni plus ni moins : neutre." }),
    Object.freeze({ id: "bien", group: "mood", emoji: "🙂", label: "Je vais bien", hint: "Mon humeur du moment, pas ton message." }),
    Object.freeze({ id: "fatigue", group: "mood", emoji: "😴", label: "Fatigué", hint: "Allège le rythme et la longueur." }),
    Object.freeze({ id: "agace", group: "mood", emoji: "😤", label: "Agacé", hint: "Ton plus direct, moins d'entrain." }),
    Object.freeze({ id: "content", group: "mood", emoji: "🎉", label: "Content", hint: "Ton enthousiaste bienvenu." }),
    Object.freeze({ id: "merci", group: "gratitude", emoji: "❤️", label: "Merci", hint: "Un simple merci — rien à corriger, rien à moduler." }),
]);

const REACTION_BY_ID = new Map(REACTIONS.map((item) => [item.id, item]));

/** Définition d'une réaction connue, ou `undefined`. */
function reactionById(id) {
    return typeof id === "string" ? REACTION_BY_ID.get(id) : undefined;
}

/** Pictogramme d'une réaction (`""` si aucune / inconnue). */
function reactionEmoji(id) {
    const def = reactionById(id);
    return def ? def.emoji : "";
}

/** Nom accessible complet d'une réaction (« 😄 Ça me fait rire »). */
function reactionName(id) {
    const def = reactionById(id);
    return def ? `${def.emoji} ${def.label}` : "";
}

/** Marge (px) conservée entre le menu et le bord de la fenêtre. */
const MENU_MARGIN_PX = 8;

/**
 * Place le menu flottant par rapport au bouton, en le faisant basculer VERS LE
 * HAUT quand il n'y a pas la place en dessous (dernier message, petit écran).
 * Fonction PURE (testable sans DOM) : elle ne connaît que des rectangles.
 *
 * @param {{left?:number, top?:number, bottom?:number, right?:number}} anchor
 * @param {{width?:number, height?:number}} size
 * @param {{width?:number, height?:number}} viewport
 * @param {number} [margin]
 * @returns {{left:number, top:number, flippedUp:boolean}}
 */
function menuPlacement(anchor, size, viewport, margin = MENU_MARGIN_PX) {
    const width = Math.max(0, Number(size && size.width) || 0);
    const height = Math.max(0, Number(size && size.height) || 0);
    const viewWidth = Math.max(0, Number(viewport && viewport.width) || 0);
    const viewHeight = Math.max(0, Number(viewport && viewport.height) || 0);
    const gap = 4;
    // Horizontal : le bord DROIT du menu s'aligne sur celui du bouton (barre en
    // bas à DROITE du message), puis on ramène dans la fenêtre si besoin.
    let left = (anchor ? (Number(anchor.right) || 0) : 0) - width;
    if (left < margin) left = margin;
    if (left + width > viewWidth - margin) left = Math.max(margin, viewWidth - width - margin);
    // Vertical : d'abord SOUS le bouton ; sinon AU-DESSUS ; sinon le côté qui a
    // le PLUS de place, ramené dans la fenêtre.
    const anchorTop = anchor ? (Number(anchor.top) || 0) : 0;
    const below = (anchor ? (Number(anchor.bottom) || 0) : 0) + gap;
    const above = anchorTop - height - gap;
    let flippedUp = false;
    let top = below;
    if (below + height > viewHeight - margin) {
        if (above >= margin) {
            flippedUp = true;
            top = above;
        } else {
            const roomAbove = anchorTop - margin;
            const roomBelow = viewHeight - margin - below;
            top = roomAbove > roomBelow ? margin : Math.max(margin, viewHeight - height - margin);
        }
    }
    return { left: Math.round(left), top: Math.round(top), flippedUp };
}

/* ═══════════════════════ 2. COPIE DU MESSAGE ═══════════════════════════ */

/**
 * Copie le TEXTE d'un message dans le presse-papiers.
 * `deps.clipboard` (objet `{writeText}`) permet à l'hôte (ou à un test) de
 * fournir le presse-papiers ; sinon `navigator.clipboard`. Ne lève JAMAIS :
 * rend `true` si la copie a réussi, `false` sinon (l'hôte décide du retour UI).
 *
 * @param {object|string} message
 * @param {{clipboard?: {writeText?: Function}}} [deps]
 * @returns {Promise<boolean>}
 */
async function copyMessage(message, deps) {
    const text = messageText(message);
    if (text === "") return false;
    const d = deps || {};
    let clipboard = d.clipboard || null;
    if (!clipboard || typeof clipboard.writeText !== "function") {
        const nav = typeof navigator !== "undefined" ? navigator : null;
        clipboard = nav && nav.clipboard ? nav.clipboard : null;
    }
    if (!clipboard || typeof clipboard.writeText !== "function") return false;
    try {
        await clipboard.writeText(text);
        return true;
    } catch (e) {
        return false;
    }
}

/* ═══════════════════════ 3. PARTIE DOM ═════════════════════════════════ */

/** Classes par défaut (neutres, préfixées holaf — l'hôte peut les remplacer). */
const DEFAULT_CLASS_NAMES = Object.freeze({
    bar: "holaf-chat-actions",
    button: "holaf-chat-actions__btn",
    menu: "holaf-chat-actions__menu",
    menuItem: "holaf-chat-actions__item",
    menuLabel: "holaf-chat-actions__label",
    menuSeparator: "holaf-chat-actions__sep",
    open: "is-open",
    disabled: "is-disabled",
});

function resolveClassNames(opts) {
    const source = (opts && opts.classNames) || opts || {};
    const out = {};
    for (const key of Object.keys(DEFAULT_CLASS_NAMES)) {
        const value = source[key];
        out[key] = (typeof value === "string" && value.trim() !== "") ? value : DEFAULT_CLASS_NAMES[key];
    }
    return out;
}

const CSS = `
.holaf-chat-actions {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    opacity: .55;
    transition: opacity .12s ease;
}
.holaf-chat-actions:hover,
.holaf-chat-actions:focus-within,
.holaf-chat-actions.is-open { opacity: 1; }
.holaf-chat-actions__btn {
    font: inherit;
    font-size: 11px;
    line-height: 1;
    padding: 3px 6px;
    border: 1px solid var(--holaf-chat-actions-border, rgba(255, 255, 255, .16));
    border-radius: 4px;
    background: transparent;
    color: var(--holaf-chat-actions-text, inherit);
    cursor: pointer;
}
.holaf-chat-actions__btn:hover { background: var(--holaf-chat-actions-hover, rgba(255, 255, 255, .08)); }
.holaf-chat-actions__btn.is-disabled { cursor: default; opacity: .45; }
.holaf-chat-actions__menu {
    position: fixed;
    z-index: 2147483000;
    min-width: 200px;
    max-height: 60vh;
    overflow: auto;
    margin: 0;
    padding: 4px;
    border: 1px solid var(--holaf-chat-actions-border, rgba(255, 255, 255, .16));
    border-radius: 6px;
    background: var(--holaf-chat-actions-menu-bg, #202024);
    color: var(--holaf-chat-actions-text, #e6e6e6);
    box-shadow: 0 8px 24px rgba(0, 0, 0, .35);
}
.holaf-chat-actions__menu[hidden] { display: none; }
.holaf-chat-actions__label {
    padding: 4px 8px;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: .04em;
    opacity: .6;
}
.holaf-chat-actions__sep { height: 1px; margin: 4px 2px; background: currentColor; opacity: .15; }
.holaf-chat-actions__item {
    display: block;
    width: 100%;
    text-align: left;
    font: inherit;
    font-size: 12px;
    padding: 5px 8px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: inherit;
    cursor: pointer;
}
.holaf-chat-actions__item:hover,
.holaf-chat-actions__item:focus-visible { background: var(--holaf-chat-actions-hover, rgba(255, 255, 255, .1)); outline: none; }
`;

let styleNonce = null;
let injectStylesGlobal = true;

function normalizeNonce(value) {
    if (value === null || value === undefined || value === "") return null;
    return String(value);
}

function setStyleNonce(nonce) {
    styleNonce = normalizeNonce(nonce);
}

/** `configure({injectStyles, nonce})` — réglage global des prochaines barres. */
function configure(opts) {
    const o = opts || {};
    if (o.injectStyles !== undefined) injectStylesGlobal = o.injectStyles !== false;
    if (o.nonce !== undefined) setStyleNonce(o.nonce);
}

function getCss() {
    return CSS;
}

/** Injecte la feuille UNE SEULE fois dans le document (idempotent, nonce CSP). */
function ensureCss(doc, nonce) {
    const d = doc || (typeof document !== "undefined" ? document : null);
    if (!d || typeof d.createElement !== "function") return null;
    const id = "holaf-chat-actions-css";
    if (d.getElementById && d.getElementById(id)) return d.getElementById(id);
    const style = d.createElement("style");
    style.id = id;
    const n = normalizeNonce(nonce) || styleNonce;
    if (n) style.setAttribute("nonce", n);
    style.textContent = CSS;
    const host = d.head || d.documentElement || d.body;
    if (host && host.appendChild) host.appendChild(style);
    return style;
}

/** Élément DOM minimal (aucun `innerHTML`, aucun style en ligne statique). */
function el(doc, tag, attrs, text) {
    const node = doc.createElement(tag);
    const a = attrs || {};
    for (const key of Object.keys(a)) {
        const value = a[key];
        if (value === undefined || value === null || value === false) continue;
        if (key === "class") node.className = value;
        else node.setAttribute(key, value === true ? "" : String(value));
    }
    if (typeof text === "string") node.textContent = text;
    return node;
}

/** Items focusables d'un menu (boutons non désactivés). */
function menuItems(menu) {
    if (!menu || !menu.querySelectorAll) return [];
    return Array.prototype.slice.call(menu.querySelectorAll('[role="menuitem"]'))
        .filter((node) => !node.disabled);
}

/**
 * BArre d'actions d'un message + menu contextuel de réactions.
 *
 * @param {object} opts
 * @param {{id:string, enabled:boolean, reason:string|null}[]} opts.actions
 * @param {object} [opts.labels] libellés (anglais par défaut)
 * @param {(id:string, detail:object, event?:Event) => void} [opts.onAction]
 *   appelé pour `quote` et `retry` (délégués) et pour `react`
 *   (`detail = {reactionId, reaction|null}` ; `reactionId === null` = retirer).
 *   Pour `copy`, la brique copie elle-même puis appelle `onAction('copy',
 *   {copied:boolean})`.
 * @param {object} [opts.classNames]
 * @param {object[]} [opts.reactions] catalogue injecté (défaut : REACTIONS)
 * @param {string|null} [opts.reaction] réaction posée (pour l'item « retirer »)
 * @param {object|string} [opts.message] message courant (pour la copie)
 * @param {{writeText?: Function}} [opts.clipboard]
 * @param {Document} [opts.document]
 * @param {boolean} [opts.injectStyles] `false` = l'hôte fournit le CSS
 * @param {string} [opts.nonce]
 * @param {boolean} [opts.open] menu ouvert au montage (tests / menu forcé)
 * @returns {object} contrôleur
 */
function createMessageActions(opts) {
    const o = opts || {};
    const doc = o.document || (typeof document !== "undefined" ? document : null);
    if (!doc || typeof doc.createElement !== "function") {
        throw new Error("HolafChatActions : aucun document (createMessageActions)");
    }
    const cn = resolveClassNames({ classNames: o.classNames });
    let labels = mergeLabels(o.labels);
    let actions = Array.isArray(o.actions) ? o.actions.slice() : [];
    let message = (o.message === undefined) ? null : o.message;
    let reaction = (typeof o.reaction === "string" && o.reaction !== "") ? o.reaction : null;
    const reactions = Array.isArray(o.reactions) ? o.reactions : REACTIONS;
    const onAction = typeof o.onAction === "function" ? o.onAction : null;
    const clipboard = o.clipboard || null;

    if (o.injectStyles !== false && injectStylesGlobal) {
        try { ensureCss(doc, o.nonce); } catch (e) { /* jamais bloquant */ }
    }

    const bar = el(doc, "div", { class: cn.bar, role: "group", "aria-label": labels.group });
    const buttons = new Map();   // id d'action → bouton
    const handlers = [];         // [{node, type, fn}] pour destroy()
    let menu = null;
    let menuOpen = false;
    let menuAnchorId = null;

    function on(node, type, fn) {
        if (!node || typeof node.addEventListener !== "function") return;
        node.addEventListener(type, fn);
        handlers.push({ node, type, fn });
    }

    function emit(id, detail, event) {
        if (!onAction) return;
        try { onAction(id, detail || {}, event); } catch (e) { /* l'hôte ne casse pas la barre */ }
    }

    function buttonLabel(id) {
        return labels[id] || id;
    }

    function renderBar() {
        while (bar.firstChild) bar.removeChild(bar.firstChild);
        buttons.clear();
        for (const item of actions) {
            if (!item || typeof item !== "object" || !item.id) continue;
            const disabled = item.enabled === false;
            const btn = el(doc, "button", {
                class: cn.button + (disabled ? " " + cn.disabled : ""),
                type: "button",
                "data-action": item.id,
                "aria-disabled": disabled ? "true" : null,
                title: disabled ? reasonText(item.reason, labels) : buttonLabel(item.id),
            }, buttonLabel(item.id));
            if (disabled) btn.disabled = true;
            if (item.id === "react") {
                btn.setAttribute("aria-haspopup", "menu");
                btn.setAttribute("aria-expanded", "false");
            }
            on(btn, "click", (event) => {
                if (event && typeof event.preventDefault === "function") event.preventDefault();
                if (btn.disabled) return;
                activate(item.id, event);
            });
            buttons.set(item.id, btn);
            bar.appendChild(btn);
        }
    }

    function activate(id, event) {
        if (id === "copy") {
            copyMessage(message, { clipboard }).then((copied) => emit("copy", { copied }, event));
            return;
        }
        if (id === "react") { openMenu(); return; }
        // citer / réessayer : l'hôte reçoit le TEXTE PLAT (il n'a pas à le
        // redériver, et la brique ne lui envoie jamais son objet message).
        emit(id, { text: messageText(message) }, event);
    }

    /* ── Menu des réactions (créé au PREMIER ouvert : aucun nœud au chargement) ── */
    function buildMenu() {
        menu = el(doc, "div", { class: cn.menu, role: "menu", hidden: true, "aria-label": labels.menu });
        const remove = el(doc, "button", { class: cn.menuItem, type: "button", role: "menuitem", "data-reaction": "" }, labels.removeReaction);
        on(remove, "click", (event) => {
            closeMenu();
            emit("react", { reactionId: null, reaction: null }, event);
        });
        menu.appendChild(remove);
        menu.appendChild(el(doc, "div", { class: cn.menuSeparator }));
        const groups = [];
        for (const def of reactions) {
            const groupId = def && def.group ? def.group : "";
            if (groups.indexOf(groupId) === -1) groups.push(groupId);
        }
        for (const groupId of groups) {
            const groupDef = REACTION_GROUPS.find((g) => g.id === groupId);
            if (groupDef) {
                const title = el(doc, "div", { class: cn.menuLabel }, groupDef.title);
                title.setAttribute("title", groupDef.meaning);
                menu.appendChild(title);
            }
            for (const def of reactions) {
                if (!def || def.group !== groupId) continue;
                const item = el(doc, "button", {
                    class: cn.menuItem, type: "button", role: "menuitem",
                    "data-reaction": def.id === null || def.id === undefined ? "" : String(def.id),
                }, `${def.emoji || ""} ${def.label || def.id || ""}`.trim());
                if (def.hint) item.setAttribute("title", def.hint);
                if (reaction && def.id === reaction) item.setAttribute("aria-current", "true");
                on(item, "click", (event) => {
                    closeMenu();
                    emit("react", { reactionId: def.id, reaction: reactionById(def.id) || def }, event);
                });
                menu.appendChild(item);
            }
        }
        on(menu, "keydown", onMenuKeydown);
        const host = doc.body || doc.documentElement;
        if (host && host.appendChild) host.appendChild(menu);
        else bar.appendChild(menu);
    }

    function onMenuKeydown(event) {
        const key = event && event.key;
        const items = menuItems(menu);
        if (!items.length) return;
        const current = doc.activeElement;
        let index = items.indexOf(current);
        if (key === "Escape") {
            if (event.preventDefault) event.preventDefault();
            closeMenu(true);
            return;
        }
        if (key === "ArrowDown" || key === "ArrowUp" || key === "Home" || key === "End") {
            if (event.preventDefault) event.preventDefault();
            if (key === "Home") index = 0;
            else if (key === "End") index = items.length - 1;
            else if (key === "ArrowDown") index = index < 0 ? 0 : (index + 1) % items.length;
            else index = index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length;
            items[index].focus();
        }
    }

    function placeMenu() {
        if (!menu) return;
        const anchorBtn = menuAnchorId ? buttons.get(menuAnchorId) : null;
        const rect = (anchorBtn && typeof anchorBtn.getBoundingClientRect === "function")
            ? anchorBtn.getBoundingClientRect() : { left: 0, top: 0, bottom: 0, right: 0 };
        const anchorRect = { left: rect.left || 0, top: rect.top || 0, bottom: rect.bottom || 0, right: rect.right || 0 };
        const size = {
            width: (menu.offsetWidth || menu.clientWidth || 200),
            height: (menu.offsetHeight || menu.clientHeight || 0),
        };
        const view = {
            width: (doc.documentElement && doc.documentElement.clientWidth) || (typeof window !== "undefined" && window.innerWidth) || 1024,
            height: (doc.documentElement && doc.documentElement.clientHeight) || (typeof window !== "undefined" && window.innerHeight) || 768,
        };
        const placed = menuPlacement(anchorRect, size, view, MENU_MARGIN_PX);
        // SEULE mutation CSSOM : la POSITION du menu flottant (pas de style inline
        // statique, aucune règle de mise en page écrite par la brique).
        menu.style.left = placed.left + "px";
        menu.style.top = placed.top + "px";
        menu.setAttribute("data-flipped", placed.flippedUp ? "up" : "down");
    }

    function openMenu(id) {
        if (!menu) buildMenu();
        menuAnchorId = typeof id === "string" ? id : "react";
        menu.hidden = false;
        menuOpen = true;
        if (bar.classList) bar.classList.add(cn.open);
        const anchorBtn = buttons.get(menuAnchorId);
        if (anchorBtn) anchorBtn.setAttribute("aria-expanded", "true");
        placeMenu();
        const items = menuItems(menu);
        if (items.length && typeof items[0].focus === "function") items[0].focus();
        return menu;
    }

    function closeMenu(restoreFocus) {
        if (!menu || !menuOpen) return false;
        menu.hidden = true;
        menuOpen = false;
        if (bar.classList) bar.classList.remove(cn.open);
        const anchorBtn = menuAnchorId ? buttons.get(menuAnchorId) : null;
        if (anchorBtn) {
            anchorBtn.setAttribute("aria-expanded", "false");
            if (restoreFocus && typeof anchorBtn.focus === "function") anchorBtn.focus();
        }
        menuAnchorId = null;
        return true;
    }

    renderBar();

    const controller = {
        element: bar,
        /** Menu créé à la demande (`null` tant qu'aucune réaction n'a été ouverte). */
        getMenu() { return menu; },
        getActions() { return actions.slice(); },
        getLabels() { return mergeLabels(labels); },
        setLabels(next) {
            labels = mergeLabels(next);
            bar.setAttribute("aria-label", labels.group);
            renderBar();
            if (menu) closeMenu();
            return controller;
        },
        setActions(next) {
            actions = Array.isArray(next) ? next.slice() : [];
            renderBar();
            return controller;
        },
        setMessage(next) { message = next; return controller; },
        setReaction(next) {
            reaction = (typeof next === "string" && next !== "") ? next : null;
            if (menu) { closeMenu(); menu.remove(); menu = null; }
            return controller;
        },
        openMenu(id) { return openMenu(id); },
        closeMenu(restoreFocus) { return closeMenu(restoreFocus); },
        isOpen() { return menuOpen; },
        getElement() { return bar; },
        destroy() {
            closeMenu();
            for (const h of handlers) {
                try { h.node.removeEventListener(h.type, h.fn); } catch (e) { /* ignore */ }
            }
            handlers.length = 0;
            if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
            menu = null;
            if (bar.parentNode) bar.parentNode.removeChild(bar);
            buttons.clear();
        },
    };

    if (o.open === true) openMenu("react");
    return controller;
}

/* ═══════════════════════ Exposition ════════════════════════════════════ */

const HolafChatActions = Object.freeze({
    VERSION,
    ACTION_ORDER,
    RETRY_ROLES,
    REASONS,
    DEFAULT_LABELS,
    DEFAULT_CLASS_NAMES,
    MENU_MARGIN_PX,
    REACTIONS,
    REACTION_GROUPS,
    mergeLabels,
    reasonText,
    normalizeRole,
    messageText,
    messageId,
    hasError,
    availableActions,
    isActionEnabled,
    enabledActionIds,
    reactionById,
    reactionEmoji,
    reactionName,
    menuPlacement,
    copyMessage,
    resolveClassNames,
    createMessageActions,
    getCss,
    ensureCss,
    setStyleNonce,
    configure,
});

// Exposition globale (scripts classiques de la page) — pattern du kit.
if (typeof window !== "undefined") {
    window.HolafChatActions = HolafChatActions;
}

export {
    VERSION,
    ACTION_ORDER,
    RETRY_ROLES,
    REASONS,
    DEFAULT_LABELS,
    DEFAULT_CLASS_NAMES,
    MENU_MARGIN_PX,
    REACTIONS,
    REACTION_GROUPS,
    mergeLabels,
    reasonText,
    normalizeRole,
    messageText,
    messageId,
    hasError,
    availableActions,
    isActionEnabled,
    enabledActionIds,
    reactionById,
    reactionEmoji,
    reactionName,
    menuPlacement,
    copyMessage,
    resolveClassNames,
    createMessageActions,
    getCss,
    ensureCss,
    setStyleNonce,
    configure,
    HolafChatActions,
};

export default HolafChatActions;
