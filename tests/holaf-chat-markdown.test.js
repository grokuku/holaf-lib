// Tests — brique HolafChatMarkdown (parseur incrémental + rendu HTML STRING).
// Runner vitest/jsdom. La brique n'utilise PAS le DOM : les assertions portent
// sur des chaînes HTML exactes (parité Blobby) et sur le découpage en blocs.
import { describe, it, expect } from "vitest";
import HolafChatMarkdownDefault, {
    VERSION,
    HolafChatMarkdown,
    COPY_LABEL,
    COPIED_LABEL,
    COPY_FAILED_LABEL,
    DEFAULT_STYLES,
    createBlockParser,
    toBlocks,
    tokenizeInline,
    renderBlocks,
    renderTail,
    toHtml,
    escapeHtml,
    normalizeUrlInput,
    safeUrl,
    isSafeLink,
    isSafeImageSrc,
} from "../js/chat/holaf-chat-markdown.js";

// ─────────────────────────────────────────────────────────────────────────────
// Attendus construits sur les MÊMES styles (valeurs `_BL_MD` de Blobby) : si un
// style change, les tests de parité échouent — c'est voulu.
// ─────────────────────────────────────────────────────────────────────────────
const S = DEFAULT_STYLES;
const h = (level, inner) =>
    `<h${level} style="${S.heading}font-size:${S.headingSizes[level - 1]}px;">${inner}</h${level}>`;
const p = (inner) => `<p style="${S.p}">${inner}</p>`;
const codeInline = (inner) => `<code style="${S.code}">${inner}</code>`;
const link = (href, inner, title) =>
    `<a href="${href}" target="_blank" rel="noopener noreferrer"`
    + (title ? ` title="${title}"` : "")
    + ` style="${S.a}">${inner}</a>`;
const pre = (inner, info) =>
    `<pre data-copy="${COPY_LABEL}" data-copy-done="${COPIED_LABEL}"`
    + ` data-copy-failed="${COPY_FAILED_LABEL}" style="${S.pre}">`
    + `<code${info ? ` class="language-${info}"` : ""} style="${S.preCode}">${inner}</code></pre>`;
const ul = (items) =>
    `<ul style="${S.ul}">` + items.map((i) => `<li style="${S.li}">${i}</li>`).join("") + "</ul>";
const ol = (items) =>
    `<ol style="${S.ol}">` + items.map((i) => `<li style="${S.li}">${i}</li>`).join("") + "</ol>";
const quote = (inner) => `<blockquote style="${S.quote}">${inner}</blockquote>`;
const hr = `<hr style="${S.hr}">`;
const th = (inner, align) => `<th style="${S.th}text-align:${align || "left"};">${inner}</th>`;
const td = (inner, align) =>
    `<td style="${S.td}${align ? `text-align:${align};` : ""}">${inner}</td>`;
const table = (header, rows) =>
    `<table style="${S.table}"><thead><tr>${header.join("")}</tr></thead><tbody>`
    + rows.map((r) => `<tr>${r.join("")}</tr>`).join("")
    + "</tbody></table>";

// ─────────────────────────────────────────────────────────────────────────────
// Utilitaires de streaming, partagés par les tests de parité et le fuzz.
// ─────────────────────────────────────────────────────────────────────────────
/** Pousse `text` par tranches de `size` caractères, puis `flush()`. */
function streamed(text, size) {
    const parser = createBlockParser();
    const blocks = [];
    let lastTail = "";
    for (let i = 0; i < text.length; i += size) {
        const result = parser.push(text.slice(i, i + size));
        blocks.push(...result.blocks);
        lastTail = result.tail;
    }
    const end = parser.flush();
    blocks.push(...end.blocks);
    return { blocks, tail: end.tail, lastTail, parser };
}

describe("HolafChatMarkdown — exposition", () => {
    it("expose version, libellés, styles, API et global", () => {
        expect(VERSION).toBe("0.1.0");
        expect(HolafChatMarkdown.VERSION).toBe("0.1.0");
        expect(HolafChatMarkdownDefault).toBe(HolafChatMarkdown);
        expect(window.HolafChatMarkdown).toBe(HolafChatMarkdown);
        expect(COPY_LABEL).toBe("Copy code");
        expect(COPIED_LABEL).toBe("Copied!");
        expect(COPY_FAILED_LABEL).toBe("Copy failed: select the text manually");
        expect(DEFAULT_STYLES.headingSizes).toEqual([15, 14, 13, 12, 12, 12]);
        for (const fn of [
            "createBlockParser", "toBlocks", "tokenizeInline", "renderBlocks",
            "renderTail", "toHtml", "escapeHtml", "normalizeUrlInput", "safeUrl",
            "isSafeLink", "isSafeImageSrc",
        ]) {
            expect(typeof HolafChatMarkdown[fn]).toBe("function");
        }
    });

    it("échappe tout le texte (& < > \" ')", () => {
        expect(escapeHtml(`<a href="x">'&\``)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;`");
        expect(escapeHtml(null)).toBe("");
        expect(escapeHtml(undefined)).toBe("");
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Parité de rendu avec `_blobbyMarkdownToHtml` (Blobby), cas par cas.
// ─────────────────────────────────────────────────────────────────────────────
describe("parité Blobby", () => {
    const fixtures = [
        ["titre h1", "# Titre\n", h(1, "Titre")],
        ["titres h1..h6 (tailles décroissantes)",
            "# a\n## b\n### c\n#### d\n##### e\n###### f\n",
            h(1, "a") + h(2, "b") + h(3, "c") + h(4, "d") + h(5, "e") + h(6, "f")],
        ["titre avec dièses de fermeture", "# Titre ###\n", h(1, "Titre")],
        ["titre sans espace = paragraphe", "#Titre\n", p("#Titre")],
        ["titre avec emphases", "## Sous **gras**\n", h(2, "Sous <strong>gras</strong>")],
        ["paragraphe multi-lignes (<br>)", "un\npuis deux\n", p("un<br>puis deux")],
        ["deux paragraphes séparés", "un\n\ndeux\n", p("un") + p("deux")],
        ["liste à puces", "- a\n- b\n", ul(["a", "b"])],
        ["liste numérotée", "1. un\n2. deux\n", ol(["un", "deux"])],
        ["citation multi-lignes (<br>)", "> cite\n> encore\n", quote("cite<br>encore")],
        ["séparateur", "---\n", hr],
        ["fence avec info-string", "```js\nconst a = 1;\n```\n", pre("const a = 1;", "js")],
        ["fence ~~~ sans info", "~~~\nplain\n~~~\n", pre("plain")],
        ["code inline protégé des emphases", "`a **b** c`\n", p(codeInline("a **b** c"))],
        ["emphases", "**a** __b__ *c* _d_ ~~e~~\n",
            p("<strong>a</strong> <strong>b</strong> <em>c</em> <em>d</em> <del>e</del>")],
        ["lien avec titre", `[l](https://x.fr "t")\n`, p(link("https://x.fr", "l", "t"))],
        ["lien sans titre", "[l](https://x.fr)\n", p(link("https://x.fr", "l"))],
        ["URL refusée → libellé en TEXTE", "[l](javascript:alert(1))\n", p("l")],
        ["tableau avec alignements",
            "| a | b | c |\n| --- | :---: | ---: |\n| 1 | 2 | 3 |\n",
            table([th("a"), th("b", "center"), th("c", "right")],
                [[td("1"), td("2", "center"), td("3", "right")]])],
        ["tableau multi-lignes",
            "| a |\n| --- |\n| 1 |\n| 2 |\n",
            table([th("a")], [[td("1")], [td("2")]])],
    ];

    for (const [label, input, expected] of fixtures) {
        it(label, () => {
            expect(toHtml(input)).toBe(expected);
        });
    }

    it("bloc de code : marqueurs de copie + info-string assainie", () => {
        const html = toHtml("```js\nx\n```\n");
        expect(html).toContain(`data-copy="${COPY_LABEL}"`);
        expect(html).toContain(`data-copy-done="${COPIED_LABEL}"`);
        expect(html).toContain(`data-copy-failed="${COPY_FAILED_LABEL}"`);
        expect(html).toContain('class="language-js"');
    });

    it("blocs de code : contenu littéral (jamais interprété)", () => {
        const html = toHtml("```\n**pas de gras** <script>\n```\n");
        expect(html).toContain("**pas de gras** &lt;script&gt;");
        expect(html).not.toContain("<strong>");
        expect(html).not.toContain("<script>");
    });

    it("toHtml(null | '' | undefined) = '' ", () => {
        expect(toHtml(null)).toBe("");
        expect(toHtml(undefined)).toBe("");
        expect(toHtml("")).toBe("");
        expect(toHtml("   \n\n ")).toBe("");
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Sûreté (normative).
// ─────────────────────────────────────────────────────────────────────────────
describe("sûreté", () => {
    it("XSS : javascript:, java\\tscript:, JaVaScRiPt:, contrôle interne", () => {
        const cases = [
            "[x](javascript:alert(1))",
            "[x](java\tscript:alert(1))",
            "[x](JaVaScRiPt:alert(1))",
            "[x](java\u0000script:alert(1))",
            "[x](vbscript:msgbox(1))",
            "[x](file:///etc/passwd)",
            "[x](data:text/html,<script>alert(1)</script>)",
        ];
        for (const input of cases) {
            const html = toHtml(input);
            expect(html).not.toContain("<a ");
            expect(html).not.toContain("href=");
        }
    });

    it("XSS : image data:text/html refusée, <script> brut échappé, guillemets de titre", () => {
        const img = toHtml("![a](data:text/html,<script>alert(1)</script>)", { images: true });
        expect(img).not.toContain("<img");
        expect(img).not.toContain("<script");
        expect(img).toContain("a");

        const raw = toHtml("<script>alert(1)</script>\n");
        expect(raw).toBe(p("&lt;script&gt;alert(1)&lt;/script&gt;"));

        const title = toHtml('# " onmouseover="alert(1)\n');
        expect(title).not.toContain("onmouseover=\"");
        expect(title).toContain("&quot;");
    });

    it("un titre de lien ne peut pas sortir de son attribut", () => {
        const html = toHtml('[l](https://x.fr "onerror=alert(1) <b>")\n');
        // Le texte du titre est ÉCHAPPÉ dans l'attribut : aucun handler, aucune
        // balise ne peut être ouverte depuis le contenu du message.
        expect(html).not.toMatch(/<[^>]+\son[a-z]+=/i);
        expect(html).not.toContain("<b>");
        expect(html).toContain('title="onerror=alert(1) &lt;b&gt;"');
    });

    it("safeUrl : schémas acceptés / refusés", () => {
        expect(safeUrl("https://x.fr")).toBe("https://x.fr");
        expect(safeUrl("HTTP://x.fr")).toBe("HTTP://x.fr");
        expect(safeUrl("mailto:a@b.fr")).toBe("mailto:a@b.fr");
        expect(safeUrl("tel:+3312")).toBe("tel:+3312");
        expect(safeUrl("#ancre")).toBe("#ancre");
        expect(safeUrl("#")).toBe("");
        expect(safeUrl("")).toBe("");
        expect(safeUrl(null)).toBe("");
        expect(safeUrl("//evil.com")).toBe("");
        expect(safeUrl("javascript:alert(1)")).toBe("");
        expect(safeUrl("java\tscript:alert(1)")).toBe("");
        expect(safeUrl("java\u0000script:alert(1)")).toBe("");
        expect(safeUrl("data:image/png;base64,AAA")).toBe("");
        expect(safeUrl("/chemin/relatif")).toBe("");
        expect(isSafeLink("https://x.fr")).toBe(true);
        expect(isSafeLink("javascript:1")).toBe(false);
    });

    it("normalizeUrlInput retire tabulations/sauts de ligne et les bords", () => {
        expect(normalizeUrlInput("  a\tb\nc\r ")).toBe("abc");
        expect(normalizeUrlInput(null)).toBe("");
    });

    it("isSafeImageSrc : data:image/* et même origine seulement", () => {
        expect(isSafeImageSrc("img/a.png")).toBe(true);
        expect(isSafeImageSrc("/a.png")).toBe(true);
        expect(isSafeImageSrc("data:image/png;base64,AAA")).toBe(true);
        expect(isSafeImageSrc("data:text/html,x")).toBe(false);
        expect(isSafeImageSrc("https://x.fr/a.png")).toBe(false);
        expect(isSafeImageSrc("//x.fr/a.png")).toBe(false);
        expect(isSafeImageSrc("java\tscript:1")).toBe(false);
        expect(isSafeImageSrc("")).toBe(false);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Inline.
// ─────────────────────────────────────────────────────────────────────────────
describe("tokenizeInline", () => {
    it("reconnaît code, strong, em, del, lien, image", () => {
        const tokens = tokenizeInline("a `b` **c** *d* ~~e~~ [f](g) ![h](i)");
        expect(tokens.map((t) => t.type)).toEqual([
            "text", "code", "text", "strong", "text", "em", "text", "del",
            "text", "link", "text", "image",
        ]);
        expect(tokens.filter((t) => t.type === "code")[0].value).toBe("b");
        expect(tokens.filter((t) => t.type === "link")[0].href).toBe("g");
        expect(tokens.filter((t) => t.type === "image")[0]).toMatchObject({ alt: "h", src: "i" });
    });

    it("snake_case et a_b_c ne sont JAMAIS mis en italique", () => {
        const text = (s) => tokenizeInline(s).map((t) => t.value !== undefined ? t.value : t.type).join("");
        expect(text("snake_case")).toBe("snake_case");
        expect(text("a_b_c")).toBe("a_b_c");
        expect(tokenizeInline("_x_").some((t) => t.type === "em")).toBe(true);
    });

    it("un marqueur non fermé reste du texte littéral", () => {
        for (const input of ["**a", "*a", "_a", "~~a", "`a", "[a](b", "[a]("]) {
            const tokens = tokenizeInline(input);
            expect(tokens.every((t) => t.type === "text")).toBe(true);
            expect(tokens.map((t) => t.value).join("")).toBe(input);
        }
    });

    it("autolink désactivé par défaut, activé sur demande", () => {
        expect(tokenizeInline("voir https://x.fr/a").every((t) => t.type === "text")).toBe(true);
        const tokens = tokenizeInline("voir https://x.fr/a.", { autolink: true });
        const auto = tokens.filter((t) => t.type === "link");
        expect(auto).toHaveLength(1);
        expect(auto[0].autolink).toBe(true);
        expect(auto[0].href).toBe("https://x.fr/a"); // ponctuation retirée
        // Une URL qui prolonge un mot n'est pas reconnue.
        expect(tokenizeInline("xhTTps://x.fr", { autolink: true }).every((t) => t.type === "text")).toBe(true);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Analyse incrémentale.
// ─────────────────────────────────────────────────────────────────────────────
describe("parseur incrémental", () => {
    function collect(deltas) {
        const parser = createBlockParser();
        const blocks = [];
        const tails = [];
        for (const delta of deltas) {
            const result = parser.push(delta);
            blocks.push(...result.blocks);
            tails.push(result.tail);
        }
        return { blocks, tails, parser };
    }

    it("fence ouverte → tail ; fermeture → UN bloc", () => {
        const parser = createBlockParser();
        let r = parser.push("Voici:\n```js\nconst a = ");
        expect(r.blocks).toEqual([{ type: "paragraph", text: "Voici:" }]);
        expect(r.tail).toBe("```js\nconst a = ");
        r = parser.push("1;\n");
        expect(r.blocks).toEqual([]);
        expect(r.tail).toBe("```js\nconst a = 1;\n");
        r = parser.push("```\n");
        expect(r.blocks).toEqual([{ type: "code", info: "js", text: "const a = 1;" }]);
        expect(r.tail).toBe("");
        expect(parser.flush()).toEqual({ blocks: [], tail: "" });
    });

    it("tableau en cours → tail, puis bloc unique avec alignements", () => {
        const parser = createBlockParser();
        let r = parser.push("| a | b |\n| --- | :---: |\n");
        expect(r.blocks).toEqual([]);
        expect(r.tail).toBe("| a | b |\n| --- | :---: |\n");
        r = parser.push("| 1 | 2 |\n");
        expect(r.blocks).toEqual([]);
        r = parser.push("\n");
        expect(r.blocks).toEqual([{
            type: "table",
            header: ["a", "b"],
            rows: [["1", "2"]],
            aligns: ["", "center"],
        }]);
        expect(r.tail).toBe("");
    });

    it("titre partiel → tail jusqu'au saut de ligne", () => {
        const parser = createBlockParser();
        let r = parser.push("# Ti");
        expect(r.blocks).toEqual([]);
        expect(r.tail).toBe("# Ti");
        r = parser.push("tre\n");
        expect(r.blocks).toEqual([{ type: "heading", level: 1, text: "Titre" }]);
        expect(r.tail).toBe("");
    });

    it("paragraphe non terminé → tail ; une ligne vide le résout", () => {
        const parser = createBlockParser();
        let r = parser.push("Bonjour");
        expect(r.blocks).toEqual([]);
        expect(r.tail).toBe("Bonjour");
        r = parser.push("\n");
        expect(r.blocks).toEqual([]); // un paragraphe peut encore grandir
        r = parser.push("\n");
        expect(r.blocks).toEqual([{ type: "paragraph", text: "Bonjour" }]);
        expect(r.tail).toBe("");
    });

    it("jamais de re-parse : aucun doublon après N push, résultat = toBlocks", () => {
        const text = "## a\n\nbonjour **toi**\n\n- x\n- y\n\n```js\ncode\n```\n\nfin\n\n";
        const deltas = text.match(/[\s\S]{1,3}/g);
        const { blocks } = collect(deltas);
        const direct = toBlocks(text, true);
        expect(direct.tail).toBe("");
        expect(blocks).toEqual(direct.blocks);
        expect(blocks.filter((b) => b.type === "heading")).toHaveLength(1);
        expect(blocks.filter((b) => b.type === "code")).toHaveLength(1);
        expect(blocks.filter((b) => b.type === "list")).toHaveLength(1);
    });

    it("flush() résout le résidu (fin de flux)", () => {
        const parser = createBlockParser();
        expect(parser.push("```js\nconst a = 1").tail).toBe("```js\nconst a = 1");
        expect(parser.flush()).toEqual({
            blocks: [{ type: "code", info: "js", text: "const a = 1" }],
            tail: "",
        });
    });

    it("text() et reset()", () => {
        const parser = createBlockParser();
        parser.push("# a\n\n");
        expect(parser.text()).toBe("# a\n\n");
        parser.reset();
        expect(parser.text()).toBe("");
        expect(parser.push("b\n\n").blocks).toEqual([{ type: "paragraph", text: "b" }]);
    });

    it("rejouer les mêmes deltas = même sortie", () => {
        const deltas = ["# t\n\n", "un **deux**\n\n", "| a |\n| --- |\n| 1 |\n\n"];
        const a = collect(deltas);
        const b = collect(deltas);
        expect(b.blocks).toEqual(a.blocks);
        expect(b.tails).toEqual(a.tails);
        expect(renderBlocks(a.blocks)).toBe(renderBlocks(b.blocks));
    });

    it("accepte des deltas nuls et normalise les CR", () => {
        const parser = createBlockParser();
        expect(parser.push(null).blocks).toEqual([]);
        expect(parser.push("a\r\n\r\n").blocks).toEqual([{ type: "paragraph", text: "a" }]);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// PARITÉ INCRÉMENTALE — le filet qui manquait.
//
// Propriété testée : pour TOUT texte, découper la source en chunks et
// concaténer `push()` (+ `flush()`) doit produire EXACTEMENT la séquence de
// blocs de `toBlocks(text, true)`. C'est ce test qui interdit la fragmentation
// (une liste streamée qui devient deux `<ul>`), pas les tests cas par cas.
// ─────────────────────────────────────────────────────────────────────────────
describe("parité incrémentale : push() chunké ≡ toBlocks(text, true)", () => {
    const FIXTURES = [
        ["liste à puces 3 items", "- a\n- b\n- c\n"],
        ["liste ordonnée 3 items", "1. un\n2. deux\n3. trois\n"],
        ["tableau 3x3 avec alignements",
            "| a | b | c |\n| --- | :---: | ---: |\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |\n| 7 | 8 | 9 |\n"],
        ["paragraphe → liste → tableau",
            "intro\n- a\n- b\n| x | y |\n| --- | --- |\n| 1 | 2 |\n"],
        ["tableau collé à un paragraphe",
            "texte\n| a | b |\n| --- | --- |\n| 1 | 2 |\n"],
        // Corps de ligne sans « | » de tête : au découpage en 1 caractère, la
        // ligne est vue « 3 » (sans « | ») avant « 3 | 4 | » — c'est le cas qui
        // coupait le tableau en deux.
        ["tableau dont le corps commence sans « | »",
            "| a | b |\n| --- | --- |\n| 1 | 2 |\n3 | 4 |\n"],
        ["liste interrompue par du texte, puis seconde liste",
            "- a\n- b\nfin\n\n1. x\n2. y\n"],
        // Garde-fous : les blocs « immunisés » restent dans le même filet
        // (fence, citation, titres), plus les fins de ligne CRLF / CR seul.
        ["titre, citation, fence, hr et CR isolé",
            "# t\r\n> cite\r\n> encore\r\n```js\r\nlet a = 1;\r\n```\r\n---\r\nfin\r\n"],
        ["ligne de continuation commençant par une espace",
            "un\n puis deux\n\nfin\n"],
    ];
    // Tailles de tranche : 1 (le pire cas, chaque caractère est une frontière
    // potentielle), puis 2..5 qui coupent à des endroits variés (« - » seul,
    // « | », tabulation…), enfin 7 pour une frontière plus large. La taille 7
    // seule ne détecte AUCUNE mutation : c'est la combinaison qui fait le filet.
    const SIZES = [1, 2, 3, 4, 5, 7];

    for (const [label, text] of FIXTURES) {
        for (const size of SIZES) {
            it(`${label} — chunks de ${size}`, () => {
                const direct = toBlocks(text, true);
                expect(direct.tail).toBe("");
                const { blocks, tail } = streamed(text, size);

                // 1. mêmes blocs, dans le même ordre, avec les mêmes champs.
                expect(blocks).toEqual(direct.blocks);
                // 2. aucun résidu après flush, et le rendu HTML est identique.
                expect(tail).toBe("");
                expect(renderBlocks(blocks)).toBe(toHtml(text));
            });
        }
    }

    it("aucune fragmentation : UNE liste pour 3 items, UN tableau 3x3", () => {
        for (const size of SIZES) {
            const list = streamed("- a\n- b\n- c\n", size).blocks;
            expect(list).toHaveLength(1);
            expect(list[0]).toEqual({ type: "list", ordered: false, items: ["a", "b", "c"] });

            const ordered = streamed("1. un\n2. deux\n3. trois\n", size).blocks;
            expect(ordered).toHaveLength(1);
            expect(ordered[0].ordered).toBe(true);
            expect(ordered[0].items).toEqual(["un", "deux", "trois"]);

            const table = streamed(FIXTURES[2][1], size).blocks;
            expect(table).toHaveLength(1);
            expect(table[0].type).toBe("table");
            expect(table[0].rows).toHaveLength(3);
            expect(table[0].aligns).toEqual(["", "center", "right"]);
        }
    });

    // Tranche qui se termine PILE APRÈS le « - » d'une puce : la ligne est
    // partielle, elle peut encore devenir « - b ». La liste ne doit pas être
    // close à cet instant (deux <ul> sinon), et le résultat doit être celui de
    // toBlocks sur le texte complet.
    it("tranche qui coupe pile après « - » : la liste reste unique", () => {
        const cases = [
            ["- a\n- b\n", 5],          // « - a\n- » puis « b\n » (l'espace est conservée)
            ["intro\n\n- a\n- b\n", 8], // « intro\n\n- » puis « a\n- b\n »
        ];
        for (const [text, size] of cases) {
            // Vérifie que la tranche coupe bien juste après un « - » seul.
            expect(text.slice(0, size).endsWith("-")).toBe(true);
            const direct = toBlocks(text, true);
            const { blocks, tail } = streamed(text, size);
            expect(blocks, text).toEqual(direct.blocks);
            expect(tail).toBe("");
            expect(blocks.filter((b) => b.type === "list"), text).toHaveLength(1);
        }
    });

    // ── Régression C1 : ligne blanche PARTIELLE en fin de flux ────────────────
    // Un push qui se termine sur un delta UNIQUEMENT BLANC («  », «  », «\t »)
    // ne doit PAS consommer cette dernière ligne : elle peut encore porter
    // l'indentation de la ligne suivante («  suite »).
    it("régression C1 : push(\" \") puis push(\"b\") garde l'espace de tête", () => {
        const parser = createBlockParser();
        expect(parser.push(" ")).toEqual({ blocks: [], tail: " " });
        expect(parser.push("b")).toEqual({ blocks: [], tail: " b" });
        expect(parser.push("\n\n")).toEqual({ blocks: [{ type: "paragraph", text: " b" }], tail: "" });
        expect(parser.flush()).toEqual({ blocks: [], tail: "" });
        // Parité : c'est exactement ce que dit toBlocks sur le texte complet.
        expect(toBlocks(" b\n\n", true).blocks).toEqual([{ type: "paragraph", text: " b" }]);
    });

    it("régression C1 : tabulation et double espace seuls se comportent pareil", () => {
        for (const [blank, expected] of [["\t", "\tx"], ["  ", "  x"], [" \t ", " \t x"]]) {
            const parser = createBlockParser();
            expect(parser.push(blank), JSON.stringify(blank)).toEqual({ blocks: [], tail: blank });
            expect(parser.push("x")).toEqual({ blocks: [], tail: blank + "x" });
            const result = parser.push("\n\n");
            expect(result.blocks, JSON.stringify(blank)).toEqual([{ type: "paragraph", text: expected }]);
            expect(result.tail).toBe("");
            expect(parser.flush()).toEqual({ blocks: [], tail: "" });
        }
    });

    it("régression C1 : indentation d'une ligne streamée en chunks de 1", () => {
        // Sans le correctif, la ligne blanche «  » consommée par le push "\n\n"
        // faisait perdre l'indentation : p "b" au lieu de p "  b".
        for (const text of ["a\n\n  b\n\n", "a\n\n\tb\n\n", "a\n \n  b\n\n"]) {
            const direct = toBlocks(text, true);
            const { blocks, tail } = streamed(text, 1);
            expect(blocks, text).toEqual(direct.blocks);
            expect(tail).toBe("");
            const last = blocks[blocks.length - 1];
            expect(last.type).toBe("paragraph");
            expect(last.text.startsWith(" ") || last.text.startsWith("\t"), text).toBe(true);
        }
    });

    // Régression EXPLICITE du défaut bloquant : « - » seul ne matche pas
    // LIST_RE (« - » + espace). La liste ne doit pas être close à ce moment-là.
    it("régression : « - a\\n » + « - » + « b\\n » = UNE liste de 2 items", () => {
        const parser = createBlockParser();
        const emitted = [];

        expect(parser.push("- a\n")).toEqual({ blocks: [], tail: "- a\n" });
        // « - » : ligne partielle, elle peut encore devenir « - b » → on attend.
        expect(parser.push("-")).toEqual({ blocks: [], tail: "- a\n-" });
        emitted.push(...parser.push(" b\n").blocks);
        // Avant le correctif, la liste ["a"] sortait dès le « - » et « - b »
        // formait une SECONDE liste : deux <ul> pour une seule liste.
        emitted.push(...parser.push("\n").blocks);

        expect(emitted).toEqual([{ type: "list", ordered: false, items: ["a", "b"] }]);
        expect(emitted.filter((b) => b.type === "list")).toHaveLength(1);
        expect(parser.flush()).toEqual({ blocks: [], tail: "" });
    });

    it("régression : corps de tableau reçu sans « | » puis complété", () => {
        const parser = createBlockParser();
        expect(parser.push("| a | b |\n| --- | --- |\n| 1 | 2 |\n").blocks).toEqual([]);
        // « 3 » : le tableau ne doit PAS être clos (la ligne peut devenir
        // « 3 | 4 | »).
        expect(parser.push("3").blocks).toEqual([]);
        const result = parser.push(" | 4 |\n\n");
        expect(result).toEqual({
            blocks: [{
                type: "table",
                header: ["a", "b"],
                rows: [["1", "2"], ["3", "4"]],
                aligns: ["", ""],
            }],
            tail: "",
        });
        expect(parser.flush()).toEqual({ blocks: [], tail: "" });
    });

    it("« -b » (sans espace) n'est PAS un item : parité conservée", () => {
        // La règle LIST_RE exige une espace : la source décrit une liste de 1
        // item suivie d'un paragraphe, et le streaming doit dire la même chose.
        const text = "- a\n-b\n";
        const { blocks } = streamed(text, 1);
        expect(blocks).toEqual(toBlocks(text, true).blocks);
        expect(blocks.map((b) => b.type)).toEqual(["list", "paragraph"]);
    });

    it("CR : push('a\\rb') et toBlocks('a\\rb') décrivent le même texte", () => {
        const parser = createBlockParser();
        const pushed = parser.push("a\rb\n\n");
        // Sémantique de `normalizeSource` (celle de toBlocks) : \r seul = \n.
        expect(parser.text()).toBe("a\nb\n\n");
        expect(pushed.blocks).toEqual([{ type: "paragraph", text: "a\nb" }]);
        expect(parser.flush()).toEqual({ blocks: [], tail: "" });
    });

    it("CRLF coupé entre deux deltas : même découpage qu'en un seul push", () => {
        const split = createBlockParser();
        split.push("un\r");
        const pushed = split.push("\ndeux\r\n\r\n");
        expect(pushed.blocks).toEqual([{ type: "paragraph", text: "un\ndeux" }]);
        expect(split.flush()).toEqual({ blocks: [], tail: "" });

        const single = createBlockParser();
        const pushedSingle = single.push("un\r\ndeux\r\n\r\n");
        expect(pushedSingle.blocks).toEqual(pushed.blocks);
        expect(single.flush()).toEqual({ blocks: [], tail: "" });
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// FUZZ DÉTERMINISTE — corpus seedé, aucune source d'aléa non reproductible.
//
// Le fuzz généralise le test de parité : au lieu de 9 fixtures écrites à la
// main, il assemble ~90 textes à partir de fragments qui contiennent TOUS les
// pièges connus (lignes blanches faites d'espaces ou de tabulations — le défaut
// C1 —, puces seules, corps de tableau sans « | » de tête, fences non
// refermées, fins de texte sans saut de ligne, CRLF). Le générateur est un
// mulberry32 à graine fixe : le corpus est IDENTIQUE à chaque exécution et le
// test est donc reproductible (aucun Math.random).
// ─────────────────────────────────────────────────────────────────────────────

/** PRNG déterministe mulberry32 (graine 32 bits → suite reproductible). */
function mulberry32(seed) {
    let a = seed >>> 0;
    return function next() {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Fragments : chacun est un morceau de markdown plausible, et l'assemblage
// aléatoire crée les enchaînements que les fixtures n'imaginent pas.
const FUZZ_FRAGMENTS = [
    "paragraphe simple\n\n",
    "deux\nlignes\n\n",
    "  ligne indentée\n\n",
    "\tligne tabulée\n\n",
    "texte sans saut final",
    "  texte indenté sans saut",
    "\n",            // ligne blanche vide
    " \n",           // ligne blanche = UNE espace (défaut C1)
    "  \n",          // ligne blanche = deux espaces
    "\t\n",          // ligne blanche = une tabulation
    " \t \n",
    "\n\n",
    "- a\n- b\n",
    "- a\n\n",
    "- \n",          // puce à contenu encore vide (ligne partielle)
    "-\n",           // « - » seul : n'est PAS un item
    "  - imbriqué\n",
    "1. un\n2. deux\n",
    "3.\n",
    "> cite\n> encore\n",
    "> cite\n\n",
    "# titre\n",
    "## sous **gras**\n",
    "---\n",
    "```js\nconst a = 1;\n```\n",
    "```\nnon refermée\n",
    "~~~\nplain\n~~~\n",
    "| a | b |\n| --- | :---: |\n| 1 | 2 |\n",
    "| a |\n| --- |\n",
    "3 | 4 |\n",      // corps de tableau sans « | » de tête
    "| x | y |\n",
    "titre\r\net suite\r\n\r\n",
    "a\rb\n\n",
];

/** Textes choisis à la main : ils doivent TOUJOURS être dans le corpus. */
const FUZZ_FIXED = [
    " \nb\n\n",
    "a\n\n  b\n\n",
    "\tx\n\n",
    "- a\n- b\n",
    "\n \n\t\n\nfin\n",
    "| a |\n| --- |\n 3 |\n\n",
];

/** Assemble un corpus reproductible de `count` textes (seedé, seed fixe). */
function buildFuzzCorpus(count) {
    const rand = mulberry32(0x5eed1a);
    const corpus = FUZZ_FIXED.slice();
    while (corpus.length < count) {
        const parts = [];
        const fragments = 2 + Math.floor(rand() * 5); // 2..6 fragments
        for (let k = 0; k < fragments; k += 1) {
            parts.push(FUZZ_FRAGMENTS[Math.floor(rand() * FUZZ_FRAGMENTS.length)]);
        }
        corpus.push(parts.join(""));
    }
    return corpus;
}

describe("fuzz déterministe : push() chunké ≡ toBlocks(text, true)", () => {
    const CORPUS = buildFuzzCorpus(90);
    const CHUNK_SIZES = [1, 2, 3, 4, 5];

    it("le corpus est reproductible (mêmes textes à chaque exécution)", () => {
        const again = buildFuzzCorpus(90);
        expect(again).toEqual(CORPUS);
        expect(CORPUS).toHaveLength(90);
        // Les pièges du défaut C1 sont bien présents dans le corpus : une ligne
        // blanche faite d'espaces/tabulations, et des tabulations quelque part.
        expect(CORPUS.some((t) => /(^|\n)[ \t]+\n/.test(t))).toBe(true);
        expect(CORPUS.some((t) => /\t/.test(t))).toBe(true);
    });

    for (const size of CHUNK_SIZES) {
        it(`corpus seedé (${CORPUS.length} textes) — chunks de ${size}`, () => {
            for (const text of CORPUS) {
                const label = `texte=${JSON.stringify(text)} taille=${size}`;
                const direct = toBlocks(text, true);
                // `toBlocks(..., true)` ne laisse jamais de résidu : c'est la
                // référence absolue de la parité.
                expect(direct.tail, label).toBe("");

                const { blocks, tail, parser } = streamed(text, size);
                // 1. MÊMES blocs, dans le même ordre, avec les mêmes champs
                //    (une seule différence = fragmentation ou perte d'indentation).
                expect(blocks, label).toEqual(direct.blocks);
                // 2. aucun résidu après flush() : tout a été résolu.
                expect(tail, label).toBe("");
                // 3. le parser ne perd ni ne duplique aucun caractère (à la
                //    normalisation CRLF/CR près, celle de `normalizeSource`).
                expect(parser.text(), label).toBe(text.replace(/\r\n?/g, "\n"));
                // 4. le rendu HTML est identique à celui du texte complet.
                expect(renderBlocks(blocks), label).toBe(toHtml(text));
            }
        });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// Rendu et options.
// ─────────────────────────────────────────────────────────────────────────────
describe("rendu et options", () => {
    it("toBlocks : forme discriminée de chaque bloc", () => {
        expect(toBlocks("", true)).toEqual({ blocks: [], tail: "" });
        const { blocks } = toBlocks(
            "# t\n\np\n\n- l\n\n> q\n\n---\n\n```js\nc\n```\n\n| a |\n| --- |\n| 1 |\n",
            true,
        );
        expect(blocks.map((b) => b.type)).toEqual([
            "heading", "paragraph", "list", "quote", "hr", "code", "table",
        ]);
    });

    it("renderTail échappe le résidu dans un conteneur", () => {
        expect(renderTail("```js\n<script>")).toBe(
            `<div class="holaf-md-tail" style="${S.tail}">\`\`\`js\n&lt;script&gt;</div>`,
        );
        expect(renderTail("")).toBe("");
    });

    it("images:false par défaut (texte alternatif), images:true (img sûr)", () => {
        expect(toHtml("![alt](img/a.png)\n")).toBe(p("alt"));
        expect(toHtml("![alt](img/a.png)\n", { images: true }))
            .toBe(p(`<img src="img/a.png" alt="alt" loading="lazy" style="${S.image}">`));
        expect(toHtml("![alt](https://x.fr/a.png)\n", { images: true })).toBe(p("alt"));
    });

    it("autolink opt-in", () => {
        expect(toHtml("voir https://x.fr\n")).toBe(p("voir https://x.fr"));
        expect(toHtml("voir https://x.fr\n", { autolink: true }))
            .toBe(p(`voir ${link("https://x.fr", "https://x.fr")}`));
    });

    it("styles et libellés de copie injectables", () => {
        const custom = { p: "color:red;", pre: "color:blue;" };
        expect(toHtml("a\n", { styles: custom })).toBe('<p style="color:red;">a</p>');
        const html = toHtml("```\nx\n```\n", {
            styles: custom,
            copyLabel: "Copier",
            copiedLabel: "Copié",
            copyFailedLabel: "Échec",
        });
        expect(html).toContain('data-copy="Copier"');
        expect(html).toContain('data-copy-done="Copié"');
        expect(html).toContain('data-copy-failed="Échec"');
        expect(html).toContain('style="color:blue;"');
        // Les libellés sont échappés (jamais un attribut exécutable).
        const evil = toHtml("```\nx\n```\n", { copyLabel: '"><img src=x onerror=alert(1)>' });
        expect(evil).not.toContain("<img");
        expect(evil).toContain("&quot;&gt;&lt;img");
    });

    it("renderBlocks ignore les entrées non-blocs", () => {
        expect(renderBlocks(null)).toBe("");
        expect(renderBlocks([null, 42, { type: "inconnu" }, { type: "hr" }])).toBe(hr);
    });

    it("accent : cascade --holaf-accent puis --aih-accent puis repli Blobby", () => {
        // Ordre NORMATIF : holaf d'abord (la brique reste maîtresse du thème),
        // puis --aih-accent (thème historique de Blobby), puis la valeur
        // d'origine — le rendu actuel de Blobby ne change donc pas.
        expect(S.a).toContain("var(--holaf-accent, var(--aih-accent, #D8700D))");
        expect(S.th).toContain("var(--holaf-accent, var(--aih-accent, #FF8F00))");
        expect(S.heading).toContain("var(--holaf-accent, var(--aih-accent, #FF8F00))");
        // Aucun style restant ne s'appuie sur --holaf-accent SANS repli --aih-accent.
        for (const [key, value] of Object.entries(S)) {
            if (typeof value !== "string" || !value.includes("--holaf-accent")) continue;
            expect(value, key).toContain("var(--aih-accent,");
        }
    });
});
