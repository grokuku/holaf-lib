/* Tests HolafCharts — vitest + jsdom
 * ─────────────────────────────────────────────────────────────────────────────
 * Couverture : structure SVG (viewBox / preserveAspectRatio / role=img /
 * width:100%), géométrie des barres empilées (largeur de bande, hauteurs
 * proportionnelles, contiguïté et ordre d'empilement), échelles « rondes » et
 * graduations, aires (chemin fermé, arête supérieure monotone, segmentation sur
 * trou), courbes (nombre de points, dashed, axe dual explicite), barres
 * horizontales (largeur ∝ valeur/max, rangs), cas limites (série vide, une
 * valeur, trous, négatifs, conteneur minuscule, libellés longs, labels
 * absents), accessibilité (aria-label dérivé), CSS (getCss sans @layer ni zoom,
 * injection, nonce, injectStyles:false), cycle de vie (update idempotent sans
 * recréer le <svg>, destroy propre) et DENSITÉ 168 points.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HolafCharts } from "../js/holaf-charts.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const GUTTER_RATIO = 0.28; // part de bande laissée vide (cf. brique)

let handles = [];

function box() {
    const div = document.createElement("div");
    document.body.appendChild(div);
    return div;
}
// Crée un graphique en enregistrant son handle pour le destroy d'afterEach.
function make(fn, opts) {
    const container = box();
    const handle = fn(container, opts);
    handles.push(handle);
    return { container, handle, svg: handle.svg };
}
function rects(container) {
    return Array.from(container.querySelectorAll("rect"));
}
function num(el, name) {
    return Number(el.getAttribute(name));
}
function yTickLabels(container) {
    return Array.from(container.querySelectorAll(".holaf-chart__label--y")).map(
        (t) => t.textContent
    );
}
function xLabelNodes(container) {
    return Array.from(container.querySelectorAll(".holaf-chart__label--x"));
}
// "M x y L x y …" → [{x, y}, …]
function pathPoints(d) {
    const nums = String(d)
        .replace(/[A-Za-z]/g, " ")
        .trim()
        .split(/\s+/)
        .map(Number);
    const points = [];
    for (let i = 0; i + 1 < nums.length; i += 2) points.push({ x: nums[i], y: nums[i + 1] });
    return points;
}
function allAttributes(root) {
    const out = [];
    Array.from(root.querySelectorAll("*")).forEach((node) => {
        Array.from(node.attributes).forEach((a) => out.push([node.tagName, a.name, a.value]));
    });
    return out;
}
const HOURS = (n) => Array.from({ length: n }, (_, i) => `j${Math.floor(i / 24)}h${i % 24}`);

beforeEach(() => {
    handles = [];
    document.body.innerHTML = "";
    HolafCharts.configure({ injectStyles: true });
    HolafCharts.setStyleNonce(null);
});

afterEach(() => {
    handles.forEach((h) => {
        try {
            h.destroy();
        } catch (e) {
            /* noop */
        }
    });
    handles = [];
    document.body.innerHTML = "";
});

// ═══════════════════════════════════════════════════════════════════════════
describe("HolafCharts — structure du SVG", () => {
    it("crée un <svg> dans le conteneur, sans rien y laisser d'autre", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [{ name: "s", tone: "ok", values: [3] }],
        });
        expect(container.children.length).toBe(1);
        const svg = container.firstChild;
        expect(svg.namespaceURI).toBe(SVG_NS);
        expect(svg.tagName.toLowerCase()).toBe("svg");
        expect(svg.classList.contains("holaf-chart")).toBe(true);
        expect(svg.classList.contains("holaf-chart--bars")).toBe(true);
    });

    it("pose viewBox, preserveAspectRatio et width=100% (aucun pixel)", () => {
        const { svg } = make(HolafCharts.barsStacked, {
            labels: ["a", "b"],
            series: [{ values: [1, 2] }],
        });
        expect(svg.getAttribute("viewBox")).toBe("0 0 1000 220");
        expect(svg.getAttribute("preserveAspectRatio")).toBe("xMidYMid meet");
        expect(svg.getAttribute("width")).toBe("100%");
        // Hauteur auto : AUCUN attribut height imposé, c'est le CSS qui le pose.
        expect(svg.getAttribute("height")).toBe(null);
        expect(HolafCharts.getCss()).toMatch(/height:\s*auto/);
    });

    it("respecte l'option height (unités viewBox) et className", () => {
        const { svg } = make(HolafCharts.lines, {
            labels: ["a"],
            series: [{ values: [1] }],
            height: 400,
            className: "ma-classe",
        });
        expect(svg.getAttribute("viewBox")).toBe("0 0 1000 400");
        expect(svg.classList.contains("ma-classe")).toBe(true);
    });

    it("expose le handle { el, svg, update, destroy }", () => {
        const { container, handle } = make(HolafCharts.hbars, {
            labels: ["a"],
            values: [1],
        });
        expect(handle.el).toBe(container);
        expect(handle.svg.tagName.toLowerCase()).toBe("svg");
        expect(typeof handle.update).toBe("function");
        expect(typeof handle.destroy).toBe("function");
        expect(handle.type).toBe("hbars");
        expect(handle.version).toBe("0.6.0");
        expect(handle.version).toBe(HolafCharts.version);
    });

    it("refuse un conteneur qui n'est pas un élément du DOM", () => {
        expect(() => HolafCharts.barsStacked(null, { labels: [], series: [] })).toThrow();
        expect(() => HolafCharts.barsStacked({}, { labels: [], series: [] })).toThrow();
    });
});

// ═══════════════════════════════════════════════════════════════════════════
describe("HolafCharts.barsStacked — géométrie", () => {
    it("largeur de barre = bande moins la gouttière proportionnelle", () => {
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels: ["a", "b", "c"],
            series: [{ values: [1, 2, 3] }],
        });
        const band = handle.geometry.band;
        const width = num(rects(container)[0], "width");
        expect(band).toBeGreaterThan(0);
        expect(width).toBeCloseTo(band * (1 - GUTTER_RATIO), 2);
    });

    it("hauteur de barre proportionnelle à la valeur (échelle connue)", () => {
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels: ["petit", "grand"],
            series: [{ values: [10, 40] }],
        });
        const [petit, grand] = rects(container);
        const plotH = handle.geometry.plotH;
        // max = 40 → l'échelle vaut 40, la plus grande barre remplit la surface.
        expect(handle.scale.max).toBe(40);
        expect(num(grand, "height")).toBeCloseTo(plotH, 2);
        expect(num(petit, "height")).toBeCloseTo(plotH * (10 / 40), 2);
        expect(num(grand, "height") / num(petit, "height")).toBeCloseTo(4, 2);
    });

    it("somme des hauteurs empilées = cumul à l'échelle", () => {
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [
                { name: "ok", tone: "ok", values: [10] },
                { name: "ko", tone: "danger", values: [5] },
            ],
        });
        const plotH = handle.geometry.plotH;
        const [bas, haut] = rects(container);
        const cumul = (num(bas, "height") + num(haut, "height"));
        expect(handle.scale.max).toBe(20); // 15 → pas « nice » 5 × 4
        expect(cumul).toBeCloseTo(plotH * (15 / 20), 2);
    });

    it("ordre d'empilement : series[0] en bas, series[1] collée au-dessus", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [
                { name: "ok", tone: "ok", values: [10] },
                { name: "ko", tone: "danger", values: [5] },
            ],
        });
        const [bas, haut] = rects(container);
        // y croît vers le bas : series[0] à la base, donc y plus GRAND.
        expect(num(bas, "y")).toBeGreaterThan(num(haut, "y"));
        // Contiguïté exacte : haut.y + haut.height === bas.y
        expect(num(haut, "y") + num(haut, "height")).toBeCloseTo(num(bas, "y"), 2);
        // Un seul empilement par point : même abscisse et même largeur.
        expect(num(bas, "x")).toBe(num(haut, "x"));
        expect(num(bas, "width")).toBe(num(haut, "width"));
    });

    it("les barres sont centrées dans leur bande et ne se chevauchent pas", () => {
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels: ["a", "b", "c"],
            series: [{ values: [1, 2, 3] }],
        });
        const geo = handle.geometry;
        rects(container).forEach((rect, i) => {
            const attendu = geo.x0 + geo.band * i + (geo.band - num(rect, "width")) / 2;
            expect(num(rect, "x")).toBeCloseTo(attendu, 2);
        });
        const r0 = rects(container)[0];
        const r1 = rects(container)[1];
        expect(num(r0, "x") + num(r0, "width")).toBeLessThanOrEqual(num(r1, "x"));
    });

    it("un trou (null) ne produit AUCUN rectangle, un 0 en produit un de hauteur 0", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["trou", "zero"],
            series: [{ values: [null, 0] }],
        });
        const bars = rects(container);
        expect(bars.length).toBe(1);
        expect(bars[0].getAttribute("data-i")).toBe("1");
        expect(num(bars[0], "height")).toBe(0);
    });
});

// ═══════════════════════════════════════════════════════════════════════════
describe("HolafCharts — échelles et graduations", () => {
    it("maximum « rond » et 4 intervalles → 5 graduations", () => {
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [{ values: [7] }],
        });
        expect(handle.scale.max).toBe(8);
        expect(handle.scale.step).toBe(2);
        expect(yTickLabels(container)).toEqual(["0", "2", "4", "6", "8"]);
    });

    it("ticks pilote le nombre d'intervalles (3 → 4 graduations)", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [{ values: [7] }],
            ticks: 3,
        });
        const labels = yTickLabels(container);
        expect(labels.length).toBe(4); // 3 intervalles → 4 graduations
        expect(labels).toEqual(["0", "2,5", "5", "7,5"]);
    });

    it("l'unité est affichée (sur-titre) et reprise dans l'aria-label", () => {
        const { container, svg } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [{ values: [3] }],
            unit: "appels",
        });
        const captions = Array.from(container.querySelectorAll(".holaf-chart__caption"));
        expect(captions.map((c) => c.textContent)).toEqual(["appels"]);
        expect(svg.getAttribute("aria-label")).toContain("appels");
    });

    it("format personnalisé utilisé pour les graduations", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [{ values: [4] }],
            format: (n) => n + " u",
        });
        expect(yTickLabels(container)).toEqual(["0 u", "1 u", "2 u", "3 u", "4 u"]);
    });

    it("sans donnée, l'échelle reste finie (0..ticks, jamais NaN)", () => {
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels: [],
            series: [],
        });
        expect(handle.scale.max).toBe(4);
        expect(yTickLabels(container)).toEqual(["0", "1", "2", "3", "4"]);
    });
});

// ═══════════════════════════════════════════════════════════════════════════
describe("HolafCharts.stackedArea — aires empilées", () => {
    it("chaque série produit un chemin FERMÉ portant sa couleur", () => {
        const { container } = make(HolafCharts.stackedArea, {
            labels: ["a", "b", "c", "d"],
            series: [
                { name: "ok", tone: "ok", values: [1, 2, 3, 4] },
                { name: "warn", tone: "warn", values: [1, 1, 1, 1] },
            ],
        });
        const paths = Array.from(container.querySelectorAll("path"));
        expect(paths.length).toBe(2);
        paths.forEach((p) => {
            expect(p.getAttribute("d").trim().endsWith("Z")).toBe(true);
        });
        expect(paths[0].getAttribute("fill")).toContain("--hc-ok");
        expect(paths[1].getAttribute("fill")).toContain("--hc-warn");
    });

    it("l'arête SUPÉRIEURE du chemin est monotone en X", () => {
        const { container } = make(HolafCharts.stackedArea, {
            labels: ["a", "b", "c", "d"],
            series: [{ values: [1, 4, 2, 5] }],
        });
        const points = pathPoints(container.querySelector("path").getAttribute("d"));
        // Série unique : n sommets hauts puis n sommets bas (retour).
        expect(points.length).toBe(8);
        const haut = points.slice(0, 4);
        for (let i = 1; i < haut.length; i++) {
            expect(haut[i].x).toBeGreaterThan(haut[i - 1].x);
        }
        // L'arête basse (série unique, base 0) est à la ligne de base.
        const base = points.slice(4);
        expect(new Set(base.map((p) => p.y)).size).toBe(1);
    });

    it("un trou coupe l'aire en segments indépendants", () => {
        const { container } = make(HolafCharts.stackedArea, {
            labels: ["a", "b", "c", "d", "e"],
            series: [{ values: [1, 2, null, 3, 4] }],
        });
        const paths = Array.from(container.querySelectorAll("path"));
        expect(paths.length).toBe(2);
        paths.forEach((p) => expect(p.getAttribute("d").trim().endsWith("Z")).toBe(true));
    });

    it("1 à 2 séries : la seconde s'empile sur la première", () => {
        const { container } = make(HolafCharts.stackedArea, {
            labels: ["a", "b"],
            series: [
                { values: [2, 2] },
                { values: [3, 3] },
            ],
        });
        const [bas, haut] = Array.from(container.querySelectorAll("path"));
        const hautBase = pathPoints(haut.getAttribute("d")).slice(-2);
        const basTop = pathPoints(bas.getAttribute("d")).slice(0, 2);
        hautBase.forEach((point, i) => {
            expect(point.y).toBeCloseTo(basTop[i].y, 2);
        });
    });
});

// ═══════════════════════════════════════════════════════════════════════════
describe("HolafCharts.lines — courbes", () => {
    it("nombre de points du chemin = nombre de libellés", () => {
        const labels = ["a", "b", "c", "d", "e"];
        const { container } = make(HolafCharts.lines, {
            labels,
            series: [{ name: "l", values: [1, 2, 3, 4, 5] }],
        });
        const d = container.querySelector("path").getAttribute("d");
        expect(pathPoints(d).length).toBe(labels.length);
        expect((d.match(/M/g) || []).length).toBe(1);
        expect((d.match(/L/g) || []).length).toBe(labels.length - 1);
    });

    it("dashed posé seulement sur les séries qui le demandent", () => {
        const { container } = make(HolafCharts.lines, {
            labels: ["a", "b"],
            series: [
                { name: "plein", values: [1, 2] },
                { name: "pointillé", values: [2, 1], dashed: true },
            ],
        });
        const paths = Array.from(container.querySelectorAll("path"));
        expect(paths[0].getAttribute("stroke-dasharray")).toBe(null);
        expect(paths[1].getAttribute("stroke-dasharray")).toMatch(/\d/);
    });

    it("un trou coupe la courbe ; un point isolé reste visible (round-cap)", () => {
        const { container } = make(HolafCharts.lines, {
            labels: ["a", "b", "c"],
            series: [{ values: [1, null, 3] }],
        });
        const paths = Array.from(container.querySelectorAll("path"));
        expect(paths.length).toBe(2); // un chemin par segment
        paths.forEach((p) => {
            // Un point isolé = sous-commande de longueur NULLE : avec
            // stroke-linecap="round" elle rend quand même un point.
            expect(pathPoints(p.getAttribute("d")).length).toBe(2);
            expect(p.getAttribute("stroke-linecap")).toBe("round");
        });
    });

    it("axe dual EXPLICITE seulement : axes.right ajoute un second axe", () => {
        const simple = make(HolafCharts.lines, {
            labels: ["a", "b"],
            series: [
                { name: "l", values: [1, 2] },
                { name: "r", values: [100, 200] },
            ],
        });
        expect(simple.container.querySelectorAll(".holaf-chart__axis--y").length).toBe(1);
        expect(yTickLabels(simple.container).length).toBe(5);

        const dual = make(HolafCharts.lines, {
            labels: ["a", "b"],
            series: [
                { name: "l", values: [1, 2] },
                { name: "r", values: [100, 200] },
            ],
            axes: { left: "appels", right: "taux" },
        });
        expect(dual.container.querySelectorAll(".holaf-chart__axis--y").length).toBe(2);
        expect(yTickLabels(dual.container).length).toBe(10);
        const captions = Array.from(dual.container.querySelectorAll(".holaf-chart__caption"));
        expect(captions.map((c) => c.textContent)).toEqual(["appels", "taux"]);
    });
});

// ═══════════════════════════════════════════════════════════════════════════
describe("HolafCharts.hbars — barres horizontales", () => {
    it("largeur proportionnelle à valeur/max (max explicite)", () => {
        const { container, handle } = make(HolafCharts.hbars, {
            labels: ["dix", "vingt"],
            values: [10, 20],
            max: 40,
        });
        const plotW = handle.geometry.plotW;
        const [dix, vingt] = rects(container);
        expect(num(dix, "width")).toBeCloseTo(plotW * (10 / 40), 2);
        expect(num(vingt, "width")).toBeCloseTo(plotW * (20 / 40), 2);
        expect(num(vingt, "width") / num(dix, "width")).toBeCloseTo(2, 2);
        expect(handle.scale.max).toBe(40);
    });

    it("une rangée par libellé, dans l'ordre, de hauteur constante", () => {
        const { container } = make(HolafCharts.hbars, {
            labels: ["a", "b", "c"],
            values: [1, 2, 3],
        });
        const bars = rects(container);
        expect(bars.length).toBe(3);
        expect(bars[0].getAttribute("data-i")).toBe("0");
        expect(bars[2].getAttribute("data-i")).toBe("2");
        expect(num(bars[1], "y")).toBeGreaterThan(num(bars[0], "y"));
        expect(num(bars[2], "y")).toBeGreaterThan(num(bars[1], "y"));
        const height = num(bars[0], "height");
        bars.forEach((b) => expect(num(b, "height")).toBeCloseTo(height, 2));
    });

    it("les libellés de rang sont à droite du texte, valeur formatée en bout de barre", () => {
        const { container } = make(HolafCharts.hbars, {
            labels: ["a"],
            values: [7],
            format: (n) => n + "×",
        });
        const rowLabel = container.querySelector(".holaf-chart__label--row");
        expect(rowLabel.textContent).toBe("a");
        expect(rowLabel.getAttribute("text-anchor")).toBe("end");
        const value = container.querySelector(".holaf-chart__value");
        expect(value.textContent).toBe("7×");
        expect(num(value, "x")).toBeGreaterThan(num(rects(container)[0], "width"));
    });

    it("une valeur nulle (trou) : pas de barre colorée ni de libellé de valeur", () => {
        const { container } = make(HolafCharts.hbars, {
            labels: ["a", "b"],
            values: [5, null],
        });
        const bars = rects(container);
        expect(bars.length).toBe(2);
        expect(num(bars[1], "width")).toBe(0);
        expect(container.querySelectorAll(".holaf-chart__value").length).toBe(1);
    });
});

// ═══════════════════════════════════════════════════════════════════════════
describe("HolafCharts — cas limites", () => {
    it("série vide : aucune primitive, aria « aucune donnée »", () => {
        const { container, svg } = make(HolafCharts.barsStacked, { labels: [], series: [] });
        expect(rects(container).length).toBe(0);
        expect(svg.getAttribute("aria-label")).toContain("aucune donnée");
    });

    it("une seule valeur : une barre, aucune division par zéro", () => {
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels: ["seul"],
            series: [{ values: [5] }],
        });
        const bars = rects(container);
        expect(bars.length).toBe(1);
        expect(num(bars[0], "height")).toBeCloseTo(handle.geometry.plotH * (5 / 8), 2);
        expect(handle.geometry.band).toBeGreaterThan(0);
    });

    it("valeurs négatives ramenées à 0 et signalées par handle.invalid", () => {
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels: ["a", "b"],
            series: [{ values: [-5, 10] }],
        });
        const bars = rects(container);
        expect(handle.invalid).toBe(true);
        expect(handle.invalidCount).toBe(1);
        expect(num(bars[0], "height")).toBe(0);
        expect(num(bars[1], "height")).toBeGreaterThan(0);
    });

    it("valeurs non finies (NaN / Infinity / texte) traitées comme des trous", () => {
        const { container, handle } = make(HolafCharts.lines, {
            labels: ["a", "b", "c"],
            series: [{ values: [1, NaN, 3] }],
        });
        expect(handle.invalid).toBe(true);
        const paths = Array.from(container.querySelectorAll("path"));
        expect(paths.length).toBe(2); // NaN = trou → deux segments
        paths.forEach((p) => expect(p.getAttribute("d")).not.toContain("NaN"));
    });

    it("libellés absents : nombre de points déduit des données", () => {
        const { container, svg } = make(HolafCharts.barsStacked, {
            labels: [],
            series: [{ values: [3, 4, 5] }],
        });
        expect(rects(container).length).toBe(3);
        expect(svg.getAttribute("aria-label")).toContain("3 points");
        expect(xLabelNodes(container).map((n) => n.textContent)).toEqual(["1", "2", "3"]);
    });

    it("moins de valeurs que de libellés : pas de barre fantôme", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a", "b", "c"],
            series: [{ values: [1, 2] }],
        });
        expect(rects(container).length).toBe(2);
    });

    it("conteneur minuscule : aucun NaN, aucune dimension négative", () => {
        const container = document.createElement("div");
        container.style.width = "1px";
        container.style.height = "1px";
        document.body.appendChild(container);
        const handle = HolafCharts.lines(container, {
            labels: ["a", "b"],
            series: [{ values: [1, 2] }],
            height: 10, // sous le plancher : doit être relevé, pas casser
        });
        handles.push(handle);
        const attrs = allAttributes(container);
        expect(attrs.length).toBeGreaterThan(0);
        attrs.forEach(([tag, name, value]) => {
            expect(value, tag + "@" + name).not.toContain("NaN");
            expect(value, tag + "@" + name).not.toContain("Infinity");
        });
        rects(container).forEach((r) => expect(num(r, "height")).toBeGreaterThanOrEqual(0));
        expect(Number(handle.svg.getAttribute("viewBox").split(" ")[3])).toBeGreaterThan(0);
    });

    it("libellés longs : tronqués à l'écran et complets dans un <title>", () => {
        const long = "un libellé vraiment beaucoup trop long pour tenir";
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels: [long, "court"],
            series: [{ values: [1, 2] }],
        });
        const [first] = xLabelNodes(container);
        const visible = first.firstChild.textContent;
        expect(visible.length).toBeLessThan(long.length);
        expect(visible.endsWith("…")).toBe(true);
        const title = first.querySelector("title");
        expect(title).not.toBe(null);
        expect(title.textContent).toBe(long);
        expect(handle.xLabels[0].full).toBe(long);
        // Le libellé court, lui, n'est pas décoré d'un <title> inutile.
        expect(xLabelNodes(container)[1].querySelector("title")).toBe(null);
    });

    it("labelEvery explicite pilote l'échantillonnage des libellés X", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: HOURS(168),
            series: [{ values: Array.from({ length: 168 }, (_, i) => i % 5) }],
            labelEvery: 12,
        });
        expect(xLabelNodes(container).length).toBe(14); // 168 / 12
    });
});

// ═══════════════════════════════════════════════════════════════════════════
describe("HolafCharts — accessibilité", () => {
    it('role="img" + aria-label dérivé (total, min, max, point remarquable)', () => {
        const { svg } = make(HolafCharts.barsStacked, {
            labels: ["lun", "mar", "mer"],
            series: [{ name: "ok", tone: "ok", values: [10, 40, 20] }],
        });
        expect(svg.getAttribute("role")).toBe("img");
        expect(svg.getAttribute("focusable")).toBe("false");
        const aria = svg.getAttribute("aria-label");
        expect(aria.length).toBeGreaterThan(10);
        expect(aria).toContain("Barres empilées");
        expect(aria).toContain("3 points");
        expect(aria).toContain("total");
        expect(aria).toContain("10"); // min
        expect(aria).toContain("40"); // max
        expect(aria).toContain("mar"); // point remarquable
    });

    it("l'aria-label fourni par l'hôte prime sur celui dérivé", () => {
        const { svg } = make(HolafCharts.hbars, {
            labels: ["a"],
            values: [1],
            aria: "Répartition des appels par modèle",
        });
        expect(svg.getAttribute("aria-label")).toBe("Répartition des appels par modèle");
    });

    it("tous les éléments internes sont décoratifs", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a", "b"],
            series: [{ values: [1, 2] }],
        });
        const internals = Array.from(container.firstChild.children);
        expect(internals.length).toBeGreaterThan(0);
        internals.forEach((node) => {
            expect(node.getAttribute("aria-hidden")).toBe("true");
            expect(node.getAttribute("focusable")).toBe("false");
        });
    });
});

// ═══════════════════════════════════════════════════════════════════════════
describe("HolafCharts — couleurs et CSS", () => {
    it("les couleurs passent par --hc-<tone> AVEC repli hex obligatoire", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [
                { tone: "ok", values: [1] },
                { tone: "warn", values: [1] },
                { tone: "danger", values: [1] },
            ],
        });
        const fills = rects(container).map((r) => r.getAttribute("fill"));
        expect(fills[0]).toBe("var(--hc-ok, var(--holaf-ok, #34d399))");
        expect(fills[1]).toBe("var(--hc-warn, var(--holaf-warn, #fbbf24))");
        expect(fills[2]).toBe("var(--hc-danger, var(--holaf-danger, #f87171))");
        // Aucun fill en dur : sans le repli, les barres seraient invisibles.
        fills.forEach((f) => expect(f).toMatch(/^var\(--hc-.*#[0-9a-f]{6}\)\)$/));
    });

    it("getCss() : non vide, scopé .holaf-chart, sans @layer ni zoom ni scale", () => {
        const css = HolafCharts.getCss();
        expect(typeof css).toBe("string");
        expect(css.length).toBeGreaterThan(40);
        expect(css).toContain(".holaf-chart");
        expect(css).not.toContain("@layer");
        expect(css).not.toContain("zoom");
        expect(css).not.toContain("transform");
        expect(css).not.toContain("scale(");
        // v1 : aucune animation, aucune transition.
        expect(css).not.toContain("@keyframes");
        expect(css).not.toContain("animation");
        expect(css).not.toContain("transition");
    });

    it("injecte le <style> une seule fois, à l'identique de getCss()", () => {
        make(HolafCharts.barsStacked, { labels: ["a"], series: [{ values: [1] }] });
        const styles = document.querySelectorAll("#holaf-chart-style");
        expect(styles.length).toBe(1);
        expect(styles[0].textContent).toBe(HolafCharts.getCss());
        expect(styles[0].tagName.toLowerCase()).toBe("style");
        expect(styles[0].parentNode).toBe(document.head);
        // Un second graphique ne duplique pas le <style>.
        make(HolafCharts.hbars, { labels: ["a"], values: [1] });
        expect(document.querySelectorAll("#holaf-chart-style").length).toBe(1);
    });

    it("setStyleNonce / configure({nonce}) posent le nonce AVANT insertion", () => {
        HolafCharts.setStyleNonce("nonce-abc");
        make(HolafCharts.barsStacked, { labels: ["a"], series: [{ values: [1] }] });
        const style = document.getElementById("holaf-chart-style");
        expect(style.getAttribute("nonce")).toBe("nonce-abc");
    });

    it("injectStyles:false n'injecte rien (l'hôte sert getCss())", () => {
        make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [{ values: [1] }],
            injectStyles: false,
        });
        expect(document.getElementById("holaf-chart-style")).toBe(null);
    });
});

// ═══════════════════════════════════════════════════════════════════════════
describe("HolafCharts — cycle de vie", () => {
    it("update() re-rend SANS recréer le <svg>", () => {
        const { container, svg } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [{ values: [1] }],
        });
        const before = rects(container)[0];
        const handle = handles[handles.length - 1];
        handle.update({ labels: ["a", "b"], series: [{ values: [1, 9] }] });
        expect(container.firstChild).toBe(svg); // même nœud
        expect(rects(container).length).toBe(2);
        expect(rects(container)[1]).not.toBe(before);
    });

    it("update() est idempotent (même entrée → même DOM)", () => {
        const { container } = make(HolafCharts.lines, {
            labels: ["a", "b", "c"],
            series: [{ values: [1, 2, 3] }, { values: [3, 2, 1], dashed: true }],
        });
        const handle = handles[handles.length - 1];
        const before = container.innerHTML;
        handle.update();
        handle.update({});
        expect(container.innerHTML).toBe(before);
    });

    it("update() fusionne les options (les nouvelles priment)", () => {
        const { svg } = make(HolafCharts.hbars, {
            labels: ["a"],
            values: [10],
            max: 100,
            unit: "appels",
        });
        const handle = handles[handles.length - 1];
        handle.update({ values: [90] });
        expect(handle.spec.unit).toBe("appels"); // conservé
        expect(handle.scale.max).toBe(100); // conservé
        expect(handle.spec.values).toEqual([90]);
        expect(svg.getAttribute("aria-label")).toContain("appels");
    });

    it("destroy() retire le <svg>, vide le conteneur et libère le <style>", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [{ values: [1] }],
        });
        const handle = handles[handles.length - 1];
        expect(document.getElementById("holaf-chart-style")).not.toBe(null);
        handle.destroy();
        expect(container.innerHTML).toBe("");
        expect(document.getElementById("holaf-chart-style")).toBe(null);
        expect(() => handle.destroy()).not.toThrow(); // idempotent
    });

    it("update() après destroy() ne fait rien et ne recrée pas le <svg>", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [{ values: [1] }],
        });
        const handle = handles[handles.length - 1];
        handle.destroy();
        expect(() => handle.update({ labels: ["b"], series: [{ values: [2] }] })).not.toThrow();
        expect(container.innerHTML).toBe("");
    });
});

// ═══════════════════════════════════════════════════════════════════════════
describe("HolafCharts — densité 168 points (7 jours × 24 h)", () => {
    const labels = HOURS(168);
    const values = Array.from({ length: 168 }, (_, i) => (i * 7) % 23);

    it("168 barres empilées : largeur ≥ 1 unité viewBox, jamais NaN ni négative", () => {
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels,
            series: [
                { name: "ok", tone: "ok", values },
                { name: "warn", tone: "warn", values: values.map((v) => v / 2) },
            ],
        });
        const bars = rects(container);
        expect(bars.length).toBe(336); // 168 points × 2 séries
        const widths = bars.map((b) => num(b, "width"));
        widths.forEach((w) => {
            expect(Number.isNaN(w)).toBe(false);
            expect(w).toBeGreaterThanOrEqual(1); // reste une barre, pas un cheveu nul
        });
        // Gouttière : la barre reste strictement DANS sa bande.
        expect(Math.max(...widths)).toBeLessThanOrEqual(handle.geometry.band);
        const xs = bars.map((b) => num(b, "x"));
        xs.forEach((x) => {
            expect(Number.isNaN(x)).toBe(false);
            expect(x).toBeGreaterThanOrEqual(0);
        });
    });

    it("168 points : au plus 8 libellés X (labelEvery auto)", () => {
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels,
            series: [{ values }],
        });
        const nodes = xLabelNodes(container);
        expect(nodes.length).toBeLessThanOrEqual(8); // 168 / 21 → 8
        expect(nodes.length).toBeGreaterThanOrEqual(4);
        expect(handle.spec.every).toBe(21);
        // Les libellés sont bien répartis (premier au début, dernier vers la fin).
        expect(num(nodes[0], "x")).toBeLessThan(handle.geometry.x0 + handle.geometry.band * 2);
        expect(num(nodes[nodes.length - 1], "x")).toBeGreaterThan(handle.geometry.x1 - handle.geometry.band * 22);
    });

    it("168 points : aucun chevauchement d'étiquettes sur l'axe X", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: labels.map((l) => l + " — libellé long"),
            series: [{ values }],
        });
        const nodes = Array.from(container.querySelectorAll(".holaf-chart__label--x"));
        const boxes = nodes.map((node) => {
            const x = num(node, "x");
            const size = num(node, "font-size");
            const half = (node.firstChild.textContent.length * size * 0.62) / 2;
            return { left: x - half, right: x + half };
        });
        for (let i = 1; i < boxes.length; i++) {
            expect(boxes[i].left).toBeGreaterThan(boxes[i - 1].right);
        }
    });

    it("168 points : aires et courbes restent dans le viewBox", () => {
        const area = make(HolafCharts.stackedArea, {
            labels,
            series: [{ values }, { values: values.map((v) => v / 3) }],
        });
        const line = make(HolafCharts.lines, {
            labels,
            series: [{ values }],
        });
        [area, line].forEach(({ container, handle }) => {
            const geo = handle.geometry;
            Array.from(container.querySelectorAll("path")).forEach((p) => {
                const d = p.getAttribute("d");
                expect(d).not.toContain("NaN");
                pathPoints(d).forEach((point) => {
                    expect(point.x).toBeGreaterThanOrEqual(geo.x0);
                    expect(point.x).toBeLessThanOrEqual(geo.x1);
                    expect(point.y).toBeGreaterThanOrEqual(geo.y0);
                    expect(point.y).toBeLessThanOrEqual(geo.y1 + 0.01);
                });
            });
        });
        expect(xLabelNodes(area.container).length).toBeLessThanOrEqual(8);
        expect(xLabelNodes(line.container).length).toBeLessThanOrEqual(8);
    });

    it("168 points : le rendu reste raisonnable en taille de DOM (pas d'explosion)", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels,
            series: [{ values }],
        });
        // 168 rectangles + un axe Y (5 graduations × 2 nœuds) + 8 libellés X.
        expect(container.querySelectorAll("*").length).toBeLessThan(400);
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// TAILLE DE TEXTE EN PIXELS RÉELS (`fontSizePx`) + CONTRASTE DES LIBELLÉS
// ─────────────────────────────────────────────────────────────────────────────
// jsdom n'implémente pas ResizeObserver et ne calcule aucune mise en page : on
// fournit un faux observateur (qui enregistre sa cible et son callback) et une
// largeur de conteneur simulée, pour prouver la conversion px → unités, la
// contrainte « observe le conteneur, JAMAIS le <svg> » et l'absence de boucle.
const LABEL_INK = "var(--hc-text, var(--holaf-text, #8a9199))";

class FakeResizeObserver {
    constructor(callback) {
        this.callback = callback;
        this.targets = [];
        this.disconnected = false;
        this.fires = 0;
        FakeResizeObserver.instances.push(this);
    }
    observe(target) {
        this.targets.push(target);
    }
    unobserve(target) {
        this.targets = this.targets.filter((t) => t !== target);
    }
    disconnect() {
        this.disconnected = true;
        this.targets = [];
    }
    // Simule une notification de changement de taille.
    trigger() {
        this.fires++;
        this.callback([], this);
    }
}
FakeResizeObserver.instances = [];

// Largeur RENDUE simulée (px réels) : jsdom renvoie toujours 0.
function setWidth(container, width) {
    container.getBoundingClientRect = () => ({
        width,
        height: 200,
        top: 0,
        left: 0,
        right: width,
        bottom: 200,
        x: 0,
        y: 0,
        toJSON() {},
    });
}
const unitsFor = (px, width) => Math.round(((px * 1000) / width) * 100) / 100;

describe("HolafCharts — taille de texte en pixels réels (fontSizePx)", () => {
    it("convertit px → unités viewBox pour DEUX largeurs rendues", () => {
        const wide = box();
        setWidth(wide, 640);
        const a = HolafCharts.barsStacked(wide, {
            labels: ["lun", "mar", "mer"],
            series: [{ values: [10, 20, 30] }],
            fontSizePx: 11,
        });
        handles.push(a);
        const axisA = num(wide.querySelector(".holaf-chart__label--y"), "font-size");
        const axisAX = num(wide.querySelector(".holaf-chart__label--x"), "font-size");
        expect(axisA).toBe(unitsFor(11, 640)); // 17.19 unités
        expect(axisAX).toBe(unitsFor(11, 640));
        expect(a.spec.renderedWidth).toBe(640);
        // Rendu réel : unités × largeur / 1000 = 11 px (au centième d'unité près).
        expect((axisA * a.spec.renderedWidth) / 1000).toBeCloseTo(11, 2);

        const narrow = box();
        setWidth(narrow, 320);
        const b = HolafCharts.hbars(narrow, {
            labels: ["a", "b"],
            values: [5, 9],
            fontSizePx: 11,
        });
        handles.push(b);
        const axisB = num(narrow.querySelector(".holaf-chart__label--row"), "font-size");
        expect(axisB).toBe(unitsFor(11, 320)); // 34.38 unités
        expect((axisB * b.spec.renderedWidth) / 1000).toBeCloseTo(11, 2);
        expect(axisB).toBeCloseTo(axisA * 2, 2);
    });

    it("applique la même taille aux libellés, aux valeurs et aux sur-titres", () => {
        const container = box();
        setWidth(container, 500);
        const handle = HolafCharts.hbars(container, {
            labels: ["deepseek-v3", "qwen"],
            values: [1840, 960],
            unit: "appels",
            fontSizePx: 12,
        });
        handles.push(handle);
        const expected = unitsFor(12, 500); // 24 unités
        const sizes = Array.from(
            container.querySelectorAll(
                ".holaf-chart__label, .holaf-chart__value, .holaf-chart__caption"
            )
        ).map((n) => num(n, "font-size"));
        expect(sizes.length).toBeGreaterThan(3);
        sizes.forEach((s) => expect(s).toBe(expected));
        expect(handle.spec.fontPx).toBe(12);
    });

    it("borne les valeurs absurdes et retombe sur 1000 unités sans largeur mesurable", () => {
        // Largeur inconnue (jsdom sans setWidth) ⇒ repli implicite 1000 unités.
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels: ["a", "b"],
            series: [{ values: [1, 2] }],
            fontSizePx: 11,
        });
        expect(handle.spec.renderedWidth).toBe(1000);
        expect(num(container.querySelector(".holaf-chart__label--y"), "font-size")).toBe(11);

        // Bornes : 2 px serait illisible, 200 px déborderait.
        const tiny = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [{ values: [1] }],
            fontSizePx: 2,
        }).handle;
        expect(tiny.spec.fontPx).toBe(8);
        const huge = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [{ values: [1] }],
            fontSizePx: 200,
        }).handle;
        expect(huge.spec.fontPx).toBe(48);
    });

    it("SANS fontSizePx : comportement 0.1.0 inchangé, aucune mesure de layout", () => {
        const container = box();
        let measured = 0;
        container.getBoundingClientRect = () => {
            measured++;
            return { width: 640, height: 200, top: 0, left: 0, right: 640, bottom: 200 };
        };
        const bars = HolafCharts.barsStacked(container, {
            labels: ["lun", "mar"],
            series: [{ values: [3, 4] }],
        });
        handles.push(bars);
        // Unités HISTORIQUES : 10 (axe) / 9 (valeur).
        expect(num(container.querySelector(".holaf-chart__label--y"), "font-size")).toBe(10);
        expect(num(container.querySelector(".holaf-chart__label--x"), "font-size")).toBe(10);
        expect(bars.spec.fontPx).toBe(null);
        expect(bars.spec.renderedWidth).toBe(1000);
        expect(bars.observer).toBe(null);

        const hb = make(HolafCharts.hbars, { labels: ["x"], values: [7] });
        expect(num(hb.container.querySelector(".holaf-chart__value"), "font-size")).toBe(9);
        expect(hb.handle.observer).toBe(null);
        expect(measured).toBe(0); // aucun getBoundingClientRect sans l'option
    });
});

describe("HolafCharts — ResizeObserver (mode pixels uniquement)", () => {
    let savedRO;
    beforeEach(() => {
        savedRO = globalThis.ResizeObserver;
        FakeResizeObserver.instances = [];
        globalThis.ResizeObserver = FakeResizeObserver;
    });
    afterEach(() => {
        if (savedRO === undefined) delete globalThis.ResizeObserver;
        else globalThis.ResizeObserver = savedRO;
    });

    it("observe le CONTENEUR (jamais le <svg>) et disparaît sans fontSizePx", () => {
        const container = box();
        setWidth(container, 640);
        const withPx = HolafCharts.barsStacked(container, {
            labels: ["a", "b"],
            series: [{ values: [1, 2] }],
            fontSizePx: 11,
        });
        handles.push(withPx);
        expect(withPx.observer).toBe(FakeResizeObserver.instances[0]);
        expect(withPx.observer.targets).toEqual([container]);
        expect(withPx.observer.targets).not.toContain(withPx.svg);
        expect(FakeResizeObserver.instances.length).toBe(1);

        // Sans fontSizePx : AUCUN observateur créé.
        const plain = make(HolafCharts.barsStacked, {
            labels: ["a", "b"],
            series: [{ values: [1, 2] }],
        }).handle;
        expect(plain.observer).toBe(null);
        expect(FakeResizeObserver.instances.length).toBe(1);
    });

    it("destroy() débranche l'observateur (aucune notification après)", () => {
        const container = box();
        setWidth(container, 640);
        const handle = HolafCharts.barsStacked(container, {
            labels: ["a", "b"],
            series: [{ values: [1, 2] }],
            fontSizePx: 11,
        });
        const observer = handle.observer;
        const renders = handle.renderCount;
        handle.destroy();
        expect(observer.disconnected).toBe(true);
        expect(handle.observer).toBe(null);
        setWidth(container, 300);
        observer.trigger(); // ne doit rien faire : destroyed
        expect(handle.renderCount).toBe(renders);
        expect(observer.targets).toEqual([]);
    });

    it("pas de boucle : un cycle de re-rendu n'en déclenche pas un second", () => {
        const container = box();
        setWidth(container, 640);
        const handle = HolafCharts.barsStacked(container, {
            labels: ["a", "b"],
            series: [{ values: [1, 2] }],
            fontSizePx: 11,
        });
        handles.push(handle);
        const observer = handle.observer;
        expect(handle.renderCount).toBe(1);
        expect(num(container.querySelector(".holaf-chart__label--y"), "font-size")).toBe(
            unitsFor(11, 640)
        );

        // Même largeur ⇒ AUCUN re-rendu, même après plusieurs notifications.
        observer.trigger();
        observer.trigger();
        expect(handle.renderCount).toBe(1);

        // Largeur réellement changée ⇒ UN re-rendu, dans le MÊME <svg>.
        const svgBefore = handle.svg;
        setWidth(container, 900);
        observer.trigger();
        expect(handle.renderCount).toBe(2);
        expect(handle.svg).toBe(svgBefore);
        expect(num(container.querySelector(".holaf-chart__label--y"), "font-size")).toBe(
            unitsFor(11, 900)
        );

        // La notification suivante (conséquence du re-rendu) ne relance rien.
        observer.trigger();
        expect(handle.renderCount).toBe(2);
        expect(FakeResizeObserver.instances.length).toBe(1);
    });

    it("update() ajoute puis retire le mode pixels sans fuite d'observateur", () => {
        const container = box();
        setWidth(container, 640);
        const handle = HolafCharts.barsStacked(container, {
            labels: ["a", "b"],
            series: [{ values: [1, 2] }],
        });
        handles.push(handle);
        expect(handle.observer).toBe(null);

        handle.update({ fontSizePx: 14 });
        expect(handle.observer).toBe(FakeResizeObserver.instances[0]);
        // 14 px × 1000 / 640 = 21.875 → 21.88 unités (arrondi d'affichage).
        expect(num(container.querySelector(".holaf-chart__label--y"), "font-size")).toBe(
            unitsFor(14, 640)
        );

        const observer = handle.observer;
        handle.update({ fontSizePx: null });
        expect(observer.disconnected).toBe(true);
        expect(handle.observer).toBe(null);
        expect(num(container.querySelector(".holaf-chart__label--y"), "font-size")).toBe(10);
    });
});

describe("HolafCharts — 168 points + fontSizePx (densité lisible)", () => {
    const labels = HOURS(168);
    const values = Array.from({ length: 168 }, (_, i) => (i * 7) % 23);

    it("libellés ≤ 8, pas de chevauchement, pas de débordement du repère", () => {
        const container = box();
        setWidth(container, 640);
        const handle = HolafCharts.barsStacked(container, {
            labels: labels.map((l) => l + " — libellé long"),
            series: [{ values }],
            fontSizePx: 12,
        });
        handles.push(handle);
        const nodes = xLabelNodes(container);
        expect(nodes.length).toBeLessThanOrEqual(8);
        expect(nodes.length).toBeGreaterThanOrEqual(4);
        expect(handle.spec.every).toBeGreaterThanOrEqual(21);

        // Chevauchement : boîtes calculées depuis la taille de police RENDUE.
        const boxes = nodes.map((node) => {
            const x = num(node, "x");
            const size = num(node, "font-size");
            const half = (node.firstChild.textContent.length * size * 0.62) / 2;
            return { left: x - half, right: x + half };
        });
        for (let i = 1; i < boxes.length; i++) {
            expect(boxes[i].left).toBeGreaterThan(boxes[i - 1].right);
        }
        // Les libellés restent DANS le repère (0 → 1000 unités).
        boxes.forEach((b) => {
            expect(b.left).toBeGreaterThan(0);
            expect(b.right).toBeLessThan(1000);
        });
        // Lignes de base des libellés X dans le viewBox (pas de texte coupé).
        nodes.forEach((n) => expect(num(n, "y")).toBeLessThan(handle.spec.height));
    });

    it("labelEvery explicite reste prioritaire, même en mode pixels", () => {
        const container = box();
        setWidth(container, 640);
        const handle = HolafCharts.barsStacked(container, {
            labels,
            series: [{ values }],
            labelEvery: 24,
            fontSizePx: 12,
        });
        handles.push(handle);
        expect(handle.spec.every).toBe(24);
        expect(xLabelNodes(container).length).toBe(7); // 168 / 24
    });
});

describe("HolafCharts — contraste des libellés", () => {
    it("les libellés passent par la variable de texte avec REPLI hex (jamais une constante sombre)", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["lun", "mar", "mer"],
            series: [{ values: [10, 20, 30] }],
            unit: "appels",
        });
        const nodes = Array.from(container.querySelectorAll(".holaf-chart__label, .holaf-chart__caption"));
        expect(nodes.length).toBeGreaterThan(4);
        nodes.forEach((n) => {
            const fill = n.getAttribute("fill");
            expect(fill).toBe(LABEL_INK);
            expect(fill).toMatch(/^var\(--hc-.*#[0-9a-f]{6}\)\)$/); // repli hex obligatoire
            expect(fill).not.toContain("#9aa0a6"); // ancien gris des libellés
        });

        const hb = make(HolafCharts.hbars, { labels: ["a"], values: [4] });
        Array.from(
            hb.container.querySelectorAll(".holaf-chart__label--row, .holaf-chart__value")
        ).forEach((n) => expect(n.getAttribute("fill")).toBe(LABEL_INK));
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// 0.2.0 — couleur par barre (`colors`), légende, camembert / anneau
// ═══════════════════════════════════════════════════════════════════════════
const ACCENT = "var(--hc-accent, var(--holaf-accent, #f29a2d))";
const toneChain = (tone) => HolafCharts.toneColor(tone);

function legendEl(container) {
    return container.querySelector(".holaf-chart__legend");
}
function legendItems(container) {
    return Array.from(container.querySelectorAll(".holaf-chart__legend-item"));
}
function legendLabels(container) {
    return Array.from(container.querySelectorAll(".holaf-chart__legend-label")).map(
        (n) => n.textContent
    );
}
function legendSwatches(container) {
    return Array.from(container.querySelectorAll(".holaf-chart__legend-swatch")).map(
        (n) => n.style.background || n.style.backgroundColor
    );
}
function slices(container) {
    return Array.from(container.querySelectorAll(".holaf-chart__slice"));
}
function shares(container) {
    return slices(container).map((p) => Number(p.getAttribute("data-share")));
}
function percents(container) {
    return Array.from(container.querySelectorAll(".holaf-chart__pie-percent")).map(
        (n) => n.textContent
    );
}
// Point de départ "M x y" d'un chemin.
function startPoint(d) {
    const m = String(d).match(/M\s*(-?[\d.]+)\s+(-?[\d.]+)/);
    return { x: Number(m[1]), y: Number(m[2]) };
}
function noNaN(root) {
    allAttributes(root).forEach(([tag, name, value]) => {
        expect(String(value), tag + "@" + name).not.toContain("NaN");
        expect(String(value), tag + "@" + name).not.toContain("Infinity");
    });
    expect(root.textContent).not.toContain("NaN");
}

describe("HolafCharts.hbars — couleur par barre (colors)", () => {
    it("un nom de ton par barre passe par var(--hc-…, …) avec repli hex", () => {
        const { container } = make(HolafCharts.hbars, {
            labels: ["a", "b", "c"],
            values: [1, 2, 3],
            colors: ["ok", "warn", "danger"],
        });
        const fills = rects(container).map((r) => r.getAttribute("fill"));
        expect(fills).toEqual([toneChain("ok"), toneChain("warn"), toneChain("danger")]);
        fills.forEach((f) => expect(f).toMatch(/^var\(--hc-.*#[0-9a-f]{6}\)\)$/));
    });

    it("une couleur CSS brute passe TELLE QUELLE dans fill (sans var)", () => {
        const { container } = make(HolafCharts.hbars, {
            labels: ["a", "b"],
            values: [1, 2],
            colors: ["#123456", "oklch(0.7 0.15 250)"],
        });
        const fills = rects(container).map((r) => r.getAttribute("fill"));
        expect(fills[0]).toBe("#123456");
        expect(fills[1]).toBe("oklch(0.7 0.15 250)");
        expect(fills[0]).not.toContain("var(");
    });

    it("mélange ton + couleur brute : chaque barre garde sa règle", () => {
        const { container } = make(HolafCharts.hbars, {
            labels: ["a", "b"],
            values: [1, 2],
            colors: ["#0f0", "accent"],
        });
        const fills = rects(container).map((r) => r.getAttribute("fill"));
        expect(fills).toEqual(["#0f0", toneChain("accent")]);
    });

    it("tableau plus COURT que les valeurs : les dernières retombent sur accent", () => {
        const { container } = make(HolafCharts.hbars, {
            labels: ["a", "b", "c", "d"],
            values: [1, 2, 3, 4],
            colors: ["ok", "danger"],
        });
        const fills = rects(container).map((r) => r.getAttribute("fill"));
        expect(fills).toEqual([toneChain("ok"), toneChain("danger"), ACCENT, ACCENT]);
    });

    it("tableau plus LONG que les valeurs : les entrées en trop sont ignorées", () => {
        const { container } = make(HolafCharts.hbars, {
            labels: ["a", "b"],
            values: [1, 2],
            colors: ["ok", "warn", "danger", "#abcdef", "accent"],
        });
        const fills = rects(container).map((r) => r.getAttribute("fill"));
        expect(fills.length).toBe(2);
        expect(fills).toEqual([toneChain("ok"), toneChain("warn")]);
        expect(container.innerHTML).not.toContain("#abcdef");
    });

    it("UNE seule entrée s'applique à toutes les barres", () => {
        const { container } = make(HolafCharts.hbars, {
            labels: ["a", "b", "c"],
            values: [1, 2, 3],
            colors: ["danger"],
        });
        rects(container).forEach((r) => expect(r.getAttribute("fill")).toBe(toneChain("danger")));
    });

    it("SANS colors : rendu strictement identique à 0.1.1 (tout en accent)", () => {
        const before = make(HolafCharts.hbars, {
            labels: ["a", "b", "c"],
            values: [3, 2, 1],
        });
        rects(before.container).forEach((r) => expect(r.getAttribute("fill")).toBe(ACCENT));
        // Un tableau vide ou null ne change RIEN non plus.
        const empty = make(HolafCharts.hbars, {
            labels: ["a", "b", "c"],
            values: [3, 2, 1],
            colors: [],
        });
        expect(empty.container.innerHTML).toBe(before.container.innerHTML);
        const nulled = make(HolafCharts.hbars, {
            labels: ["a", "b", "c"],
            values: [3, 2, 1],
            colors: null,
        });
        expect(nulled.container.innerHTML).toBe(before.container.innerHTML);
    });

    it("une valeur nulle garde le gris de grille (colors ne s'y applique pas)", () => {
        const { container } = make(HolafCharts.hbars, {
            labels: ["a", "b"],
            values: [5, null],
            colors: ["ok", "danger"],
        });
        const bars = rects(container);
        expect(num(bars[1], "width")).toBe(0);
        expect(bars[1].getAttribute("fill")).not.toBe(toneChain("danger"));
        expect(bars[0].getAttribute("fill")).toBe(toneChain("ok"));
    });

    it("update() remplace les couleurs sans recréer le <svg>", () => {
        const { container, svg } = make(HolafCharts.hbars, {
            labels: ["a", "b"],
            values: [1, 2],
            colors: ["ok", "warn"],
        });
        const handle = handles[handles.length - 1];
        handle.update({ colors: ["#111111", "#222222"] });
        expect(handle.svg).toBe(svg);
        expect(rects(container).map((r) => r.getAttribute("fill"))).toEqual(["#111111", "#222222"]);
        // Retrait de l'option : retour au ton accent partout (0.1.1).
        handle.update({ colors: null });
        rects(container).forEach((r) => expect(r.getAttribute("fill")).toBe(ACCENT));
    });
});

describe("HolafCharts — légende de séries", () => {
    const SERIES = [
        { name: "succès", tone: "ok", values: [3, 4] },
        { name: "erreurs", tone: "danger", values: [1, 2] },
    ];

    it("ABSENTE par défaut : aucun élément de légende, conteneur = 1 enfant", () => {
        const { container } = make(HolafCharts.barsStacked, { labels: ["a", "b"], series: SERIES });
        expect(legendEl(container)).toBe(null);
        expect(container.children.length).toBe(1);
        expect(container.firstChild.tagName.toLowerCase()).toBe("svg");
    });

    it("legend:true ⇒ HTML du CONTENEUR, jamais dans le <svg>", () => {
        const { container, svg } = make(HolafCharts.barsStacked, {
            labels: ["a", "b"],
            series: SERIES,
            legend: true,
        });
        const legend = legendEl(container);
        expect(legend).not.toBe(null);
        // Assertions explicites : hors du SVG, et le SVG ne contient rien de tel.
        expect(legend.parentNode).toBe(container);
        expect(svg.contains(legend)).toBe(false);
        expect(legend.closest("svg")).toBe(null);
        expect(container.querySelectorAll("svg .holaf-chart__legend").length).toBe(0);
        expect(svg.querySelector("[class*='legend']")).toBe(null);
        // Le <svg> reste le premier enfant (position par défaut : bottom).
        expect(container.firstChild).toBe(svg);
        expect(container.lastChild).toBe(legend);
    });

    it("un item par SÉRIE : libellé = nom, pastille = couleur de la série", () => {
        const { container } = make(HolafCharts.lines, {
            labels: ["a", "b"],
            series: SERIES,
            legend: true,
        });
        const items = legendItems(container);
        expect(items.length).toBe(SERIES.length);
        expect(legendLabels(container)).toEqual(["succès", "erreurs"]);
        expect(legendSwatches(container)).toEqual([toneChain("ok"), toneChain("danger")]);
        // Pastille ≠ libellé : deux éléments distincts dans chaque item.
        expect(items[0].querySelector(".holaf-chart__legend-swatch")).not.toBe(null);
        expect(items[0].querySelector(".holaf-chart__legend-label").textContent).toBe("succès");
    });

    it("les 4 constructeurs cartésiens acceptent la légende", () => {
        [
            [HolafCharts.barsStacked, { labels: ["a"], series: SERIES }],
            [HolafCharts.stackedArea, { labels: ["a"], series: SERIES }],
            [HolafCharts.lines, { labels: ["a"], series: SERIES }],
            [HolafCharts.hbars, { labels: ["a", "b"], values: [1, 2] }],
        ].forEach(([fn, opts]) => {
            const { container } = make(fn, Object.assign({}, opts, { legend: true }));
            expect(legendEl(container), fn.name).not.toBe(null);
            expect(legendItems(container).length).toBeGreaterThan(0);
        });
    });

    it("position : \"top\" place la légende AVANT le <svg>, \"bottom\" après", () => {
        const top = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: SERIES,
            legend: { position: "top" },
        });
        expect(top.container.firstChild).toBe(legendEl(top.container));
        expect(top.container.lastChild).toBe(top.svg);
        expect(legendEl(top.container).classList.contains("holaf-chart__legend--top")).toBe(true);
        expect(legendEl(top.container).getAttribute("data-position")).toBe("top");

        const bottom = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: SERIES,
            legend: { position: "bottom" },
        });
        expect(bottom.container.firstChild).toBe(bottom.svg);
        expect(bottom.container.lastChild).toBe(legendEl(bottom.container));
        // Position inconnue ⇒ bottom (repli documenté).
        const fallback = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: SERIES,
            legend: { position: "gauche" },
        });
        expect(legendEl(fallback.container).getAttribute("data-position")).toBe("bottom");
    });

    it("update() met la légende à jour SANS recréer le <svg> ni l'élément de légende", () => {
        const { container, svg } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: SERIES,
            legend: true,
        });
        const handle = handles[handles.length - 1];
        const legend = legendEl(container);
        handle.update({
            series: [{ name: "unique", tone: "warn", values: [1] }],
        });
        expect(handle.svg).toBe(svg);
        expect(legendEl(container)).toBe(legend); // même nœud, contenu réconcilié
        expect(legendLabels(container)).toEqual(["unique"]);
        expect(legendSwatches(container)).toEqual([toneChain("warn")]);
        expect(container.children.length).toBe(2);
    });

    it("update({legend:false}) retire la légende, le <svg> reste", () => {
        const { container, svg } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: SERIES,
            legend: true,
        });
        const handle = handles[handles.length - 1];
        handle.update({ legend: false });
        expect(legendEl(container)).toBe(null);
        expect(container.children.length).toBe(1);
        expect(container.firstChild).toBe(svg);
        expect(handle.legend).toBe(null);
    });

    it("destroy() retire la légende du conteneur", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: SERIES,
            legend: true,
        });
        const handle = handles[handles.length - 1];
        expect(container.children.length).toBe(2);
        handle.destroy();
        expect(container.innerHTML).toBe("");
        expect(handle.legend).toBe(null);
    });

    it("hbars : une entrée par RANGÉE, pastille = couleur réellement peinte", () => {
        const { container } = make(HolafCharts.hbars, {
            labels: ["deepseek", "qwen", "llama"],
            values: [30, 20, 10],
            colors: ["ok", "warn", "danger"],
            legend: true,
        });
        expect(legendItems(container).length).toBe(3);
        expect(legendLabels(container)).toEqual(["deepseek", "qwen", "llama"]);
        const swatches = legendSwatches(container);
        const fills = rects(container).map((r) => r.getAttribute("fill"));
        expect(swatches[0]).toBe(fills[0]);
        expect(swatches[2]).toBe(fills[2]);
        expect(swatches[1]).toBe(fills[1]);
    });

    it("pie : une entrée par PART (libellé + couleur)", () => {
        const { container } = make(HolafCharts.pie, {
            labels: ["ok", "warn", "danger"],
            values: [5, 3, 2],
            colors: ["ok", "warn", "danger"],
            legend: true,
        });
        expect(legendItems(container).length).toBe(slices(container).length);
        expect(legendLabels(container)).toEqual(["ok", "warn", "danger"]);
        expect(legendSwatches(container)).toEqual(
            slices(container).map((p) => p.getAttribute("fill"))
        );
    });

    it("aucune entrée (données vides) ⇒ aucun bloc de légende vide", () => {
        const { container } = make(HolafCharts.pie, {
            labels: ["vide"],
            values: [0],
            legend: true,
        });
        expect(legendEl(container)).toBe(null);
        expect(container.children.length).toBe(1);
        // Et elle réapparaît dès que des données arrivent (update()).
        const handle = handles[handles.length - 1];
        handle.update({ values: [7] });
        expect(legendItems(container).length).toBe(1);
    });

    it("n'est PAS cliquable : aucun curseur main, aucun rôle interactif, aucun écouteur", () => {
        const css = HolafCharts.getCss();
        expect(css).toContain(".holaf-chart__legend");
        expect(css).not.toContain("cursor: pointer");
        expect(css).toMatch(/cursor:\s*default/);
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: SERIES,
            legend: true,
        });
        const legend = legendEl(container);
        expect(legend.getAttribute("role")).toBe(null);
        expect(legend.getAttribute("tabindex")).toBe(null);
        legendItems(container).forEach((item) => {
            expect(item.getAttribute("onclick")).toBe(null);
            expect(item.getAttribute("role")).toBe(null);
            expect(item.getAttribute("tabindex")).toBe(null);
            expect(item.tagName.toLowerCase()).toBe("span");
        });
        // Aucun élément cliquable dans la légende (pas de <a>, <button>, <input>).
        expect(legend.querySelector("a, button, input, select")).toBe(null);
    });

    it("le CSS de la légende est dans getCss(), sans @layer ni zoom ni transform", () => {
        const css = HolafCharts.getCss();
        ["holaf-chart__legend", "holaf-chart__legend-item", "holaf-chart__legend-swatch"].forEach(
            (cls) => expect(css).toContain("." + cls)
        );
        expect(css).toContain(".holaf-chart__legend--top");
        expect(css).not.toContain("@layer");
        expect(css).not.toContain("zoom");
        expect(css).not.toContain("transform");
        expect(css).not.toContain("animation");
        expect(css).not.toContain("transition");
        // Le <style> injecté porte EXACTEMENT getCss(), légende comprise.
        make(HolafCharts.barsStacked, { labels: ["a"], series: SERIES, legend: true });
        expect(document.getElementById("holaf-chart-style").textContent).toBe(css);
    });

    it("en mode fontSizePx, la légende suit la taille demandée en PIXELS RÉELS", () => {
        const { container } = make(HolafCharts.pie, {
            labels: ["a", "b"],
            values: [1, 1],
            legend: true,
            fontSizePx: 13,
        });
        expect(legendEl(container).style.fontSize).toBe("13px");
        // Sans fontSizePx : aucune taille imposée en ligne (le CSS s'applique).
        const plain = make(HolafCharts.pie, { labels: ["a"], values: [1], legend: true });
        expect(legendEl(plain.container).style.fontSize).toBe("");
    });
});

describe("HolafCharts.pie — camembert", () => {
    const PARTS = { labels: ["a", "b", "c", "d"], values: [40, 30, 20, 10] };

    it("un <path> par part, part proportionnelle (somme des angles = 2π)", () => {
        const { container, handle } = make(HolafCharts.pie, PARTS);
        const paths = slices(container);
        expect(paths.length).toBe(4);
        // data-share = pourcentage exact (tolérance d'arrondi 0,01).
        expect(shares(container)).toEqual([40, 30, 20, 10]);
        expect(shares(container).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 6);
        // Chaque part est un secteur FERMÉ avec une commande d'arc "A".
        paths.forEach((p) => {
            expect(p.getAttribute("d")).toMatch(/A\s/);
            expect(p.getAttribute("d").trim().endsWith("Z")).toBe(true);
            expect(p.getAttribute("aria-hidden")).toBe("true");
            expect(p.getAttribute("focusable")).toBe("false");
        });
        // Somme des angles (data-share × 2π/100) ≈ 2π.
        const totalAngle = shares(container).reduce((a, b) => a + (b / 100) * 2 * Math.PI, 0);
        expect(totalAngle).toBeCloseTo(2 * Math.PI, 6);
        expect(handle.geometry.inner).toBe(0); // camembert plein
        noNaN(container);
    });

    it("carré préservé : rayon = min(largeur, hauteur)/2 − marge, disque centré", () => {
        const small = make(HolafCharts.pie, Object.assign({}, PARTS, { height: 200 }));
        expect(small.handle.geometry.r).toBeCloseTo(200 / 2 - 10, 2);
        expect(small.handle.geometry.cx).toBe(500);
        expect(small.handle.geometry.cy).toBeCloseTo(100, 2);
        // Le disque tient ENTIÈREMENT dans le repère (aucun débordement) :
        // le premier point du secteur est le SOMMET du cercle (cx, cy − r).
        expect(small.handle.geometry.cy - small.handle.geometry.r).toBeCloseTo(10, 2);
        expect(small.handle.geometry.r * 2).toBeLessThanOrEqual(200);
        // Le chemin part du CENTRE (camembert) puis rejoint le sommet du cercle.
        const firstSlice = slices(small.container)[0].getAttribute("d");
        expect(startPoint(firstSlice)).toEqual({ x: 500, y: 100 });
        expect(firstSlice).toMatch(/L\s*500\s*10(\s|$)/);

        const big = make(HolafCharts.pie, Object.assign({}, PARTS, { height: 800 }));
        expect(big.handle.geometry.r).toBeCloseTo(800 / 2 - 10, 2);
        // Rayon contraint par la PLUS PETITE dimension : 1000 de large.
        const wide = make(HolafCharts.pie, Object.assign({}, PARTS, { height: 2000 }));
        expect(wide.handle.geometry.r).toBeCloseTo(1000 / 2 - 10, 2);
        // La largeur du conteneur n'influence JAMAIS la géométrie (unités viewBox).
        expect(wide.handle.geometry.r).toBe(500 - 10);
    });

    it("hauteur de repère : 320 par défaut, `height` explicite respecté", () => {
        const dflt = make(HolafCharts.pie, PARTS);
        expect(dflt.svg.getAttribute("viewBox")).toBe("0 0 1000 320");
        const tall = make(HolafCharts.pie, Object.assign({}, PARTS, { height: 460 }));
        expect(tall.svg.getAttribute("viewBox")).toBe("0 0 1000 460");
        expect(tall.handle.geometry.r).toBeCloseTo(460 / 2 - 10, 2);
    });

    it("une seule part ⇒ CERCLE PLEIN (deux demi-arcs, pas d'arc dégénéré)", () => {
        const { container, handle } = make(HolafCharts.pie, {
            labels: ["tout"],
            values: [42],
        });
        const paths = slices(container);
        expect(paths.length).toBe(1);
        const d = paths[0].getAttribute("d");
        // Deux arcs de 180° (drapeau large-arc = 1) : jamais un seul arc de 2π.
        expect(d.match(/A\s/gim).length).toBe(2);
        expect(d).toMatch(/A\s[\d.]+\s[\d.]+\s0\s1\s1/);
        expect(shares(container)).toEqual([100]);
        expect(percents(container)).toEqual(["100 %"]);
        expect(handle.geometry.inner).toBe(0);
        noNaN(container);
    });

    it("somme NULLE ⇒ état vide, aucune division par zéro, aucun NaN", () => {
        const { container } = make(HolafCharts.pie, { labels: ["a", "b"], values: [0, 0] });
        expect(slices(container).length).toBe(0);
        expect(percents(container).length).toBe(0);
        const svg = container.querySelector("svg");
        expect(svg.getAttribute("aria-label")).toContain("aucune donnée");
        expect(svg.getAttribute("role")).toBe("img");
        noNaN(container);
        // Tableau vide : même état vide, pas d'exception.
        const empty = make(HolafCharts.pie, { labels: [], values: [] });
        expect(slices(empty.container).length).toBe(0);
        noNaN(empty.container);
    });

    it("état vide : un libellé centré « aucune donnée », décoratif, aucun arc", () => {
        const { container } = make(HolafCharts.pie, { labels: ["a"], values: [0] });
        expect(slices(container).length).toBe(0);
        const label = container.querySelector(".holaf-chart__empty-label");
        expect(label.textContent).toBe("aucune donnée");
        expect(Number(label.getAttribute("x"))).toBe(500);
        expect(label.parentNode.getAttribute("aria-hidden")).toBe("true");
        noNaN(container);
    });

    it("valeurs NÉGATIVES : ramenées à 0 (aucune part) et signalées `invalid`", () => {
        const { container, handle } = make(HolafCharts.pie, {
            labels: ["dette", "ok"],
            values: [-5, 10],
        });
        expect(handle.invalid).toBe(true);
        expect(handle.invalidCount).toBe(1);
        expect(handle.spec.counter.reasons.negative).toBe(true);
        expect(slices(container).length).toBe(1);
        expect(shares(container)).toEqual([100]);
        noNaN(container);
    });

    it("null / NaN ignorés (aucune part, mais l'indice des parts est conservé)", () => {
        const { container, handle } = make(HolafCharts.pie, {
            labels: ["a", "b", "c", "d"],
            values: [10, null, NaN, 30],
        });
        const paths = slices(container);
        expect(paths.length).toBe(2);
        expect(paths.map((p) => p.getAttribute("data-i"))).toEqual(["0", "3"]);
        expect(shares(container)).toEqual([25, 75]);
        expect(handle.invalidCount).toBe(1); // NaN signalé, null = trou (non signalé)
        noNaN(container);
    });

    it("donut ⇒ TROU CENTRAL (rayon intérieur > 0) et total au centre via format", () => {
        const { container, handle } = make(HolafCharts.pie, {
            labels: ["a", "b"],
            values: [60, 40],
            donut: true,
            format: (n) => n + " appels",
        });
        const geo = handle.geometry;
        expect(geo.inner).toBeGreaterThan(0);
        expect(geo.inner).toBeLessThan(geo.r);
        expect(geo.inner).toBeCloseTo(geo.r * (1 - 0.42), 2);
        const total = container.querySelector(".holaf-chart__total");
        expect(total).not.toBe(null);
        expect(total.textContent).toBe("100 appels");
        expect(Number(total.getAttribute("x"))).toBe(500);
        expect(Number(total.getAttribute("y"))).toBeCloseTo(geo.cy, 2);
        // Chaque part est un ANNEAU : arc extérieur + arc intérieur (2 "A").
        slices(container).forEach((p) => {
            expect(p.getAttribute("d").match(/A\s/gim).length).toBe(2);
        });
        // Un camembert (donut: false) n'a AUCUN total au centre.
        const flat = make(HolafCharts.pie, { labels: ["a"], values: [1], donut: false });
        expect(flat.container.querySelector(".holaf-chart__total")).toBe(null);
        expect(flat.handle.geometry.inner).toBe(0);
    });

    it("donut numérique = épaisseur RELATIVE, bornée à 5…95 %", () => {
        const thin = make(HolafCharts.pie, { labels: ["a"], values: [1], donut: 0.2 });
        expect(thin.handle.geometry.inner).toBeCloseTo(thin.handle.geometry.r * 0.8, 1);
        expect(thin.handle.spec.donut).toBe(0.2);
        // Borne haute : 0,95 ⇒ trou de 5 % du rayon (jamais un rayon intérieur nul/negatif).
        const thick = make(HolafCharts.pie, { labels: ["a"], values: [1], donut: 4 });
        expect(thick.handle.spec.donut).toBe(0.95);
        expect(thick.handle.geometry.inner).toBeCloseTo(thick.handle.geometry.r * 0.05, 1);
        noNaN(thick.container);
    });

    it("showPercent:false ⇒ aucun pourcentage affiché (les arcs restent)", () => {
        const { container } = make(HolafCharts.pie, Object.assign({}, PARTS, { showPercent: false }));
        expect(slices(container).length).toBe(4);
        expect(percents(container).length).toBe(0);
        expect(container.querySelector(".holaf-chart__pie-percent")).toBe(null);
    });

    it("part trop petite (< 5 %) ⇒ pourcentage MASQUÉ, part toujours dessinée", () => {
        const { container } = make(HolafCharts.pie, {
            labels: ["gros", "minuscule"],
            values: [99.5, 0.5],
        });
        expect(slices(container).length).toBe(2); // la part existe…
        expect(percents(container)).toEqual(["100 %"]); // …mais seul le gros % est écrit
        expect(container.querySelectorAll(".holaf-chart__pie-percent").length).toBe(1);
        // Exactement au seuil (5 %) : affiché.
        const edge = make(HolafCharts.pie, { labels: ["a", "b"], values: [95, 5] });
        expect(percents(edge.container).length).toBe(2);
        expect(percents(edge.container)).toEqual(["95 %", "5 %"]);
    });

    it("12 parts ⇒ 12 arcs et 12 pourcentages, aucun NaN", () => {
        const labels = Array.from({ length: 12 }, (_, i) => "m" + i);
        // Parts ÉGALES (8,33 % chacune) : toutes au-dessus du seuil de 5 %.
        const values = Array.from({ length: 12 }, () => 5);
        const { container } = make(HolafCharts.pie, { labels, values, donut: true });
        expect(slices(container).length).toBe(12);
        expect(percents(container).length).toBe(12);
        // Parts DÉCROISSANTES : les plus petites retombent sous le seuil.
        const sk = make(HolafCharts.pie, {
            labels,
            values: Array.from({ length: 12 }, (_, i) => i + 1),
        });
        expect(slices(sk.container).length).toBe(12);
        expect(percents(sk.container).length).toBeLessThan(12);
        const sum = shares(container).reduce((a, b) => a + b, 0);
        expect(sum).toBeGreaterThan(99.5);
        expect(sum).toBeLessThan(100.5);
        noNaN(container);
    });

    it("accessibilité : role=img + aria-label DÉRIVÉ (total, part dominante)", () => {
        const { container } = make(HolafCharts.pie, {
            labels: ["succès", "erreurs"],
            values: [80, 20],
            unit: "appels",
        });
        const svg = container.querySelector("svg");
        const label = svg.getAttribute("aria-label");
        expect(svg.getAttribute("role")).toBe("img");
        expect(label).toContain("Camembert");
        expect(label).toContain("total 100");
        expect(label).toContain("part dominante");
        expect(label).toContain("succès");
        expect(label).toContain("80 %");
        expect(label).toContain("appels");
        // Anneau : la description le dit.
        const donut = make(HolafCharts.pie, { labels: ["a"], values: [1], donut: 0.3 });
        expect(donut.svg.getAttribute("aria-label")).toContain("Anneau");
        // `aria` fourni par l'hôte prime.
        const custom = make(HolafCharts.pie, { labels: ["a"], values: [1], aria: "Répartition" });
        expect(custom.svg.getAttribute("aria-label")).toBe("Répartition");
    });

    it("`colors` par part : ton ⇒ var(--hc-…), couleur brute ⇒ telle quelle", () => {
        const { container } = make(HolafCharts.pie, {
            labels: ["a", "b", "c"],
            values: [1, 1, 1],
            colors: ["ok", "#ff00aa", "warn"],
        });
        const fills = slices(container).map((p) => p.getAttribute("fill"));
        expect(fills).toEqual([toneChain("ok"), "#ff00aa", toneChain("warn")]);
        // Sans colors : ton accent partout (0.1.1 pour les hôtes existants).
        const plain = make(HolafCharts.pie, { labels: ["a", "b"], values: [1, 1] });
        slices(plain.container).forEach((p) => expect(p.getAttribute("fill")).toBe(ACCENT));
    });

    it("fontSizePx : pourcentages et total en PIXELS RÉELS (unités = px sans mesure)", () => {
        const { container, handle } = make(HolafCharts.pie, {
            labels: ["a", "b"],
            values: [1, 1],
            donut: true,
            fontSizePx: 11,
        });
        const pct = container.querySelector(".holaf-chart__pie-percent");
        expect(Number(pct.getAttribute("font-size"))).toBe(11);
        const total = container.querySelector(".holaf-chart__total");
        expect(Number(total.getAttribute("font-size"))).toBeCloseTo(11 * 1.6, 2);
        expect(handle.spec.fontPx).toBe(11);
        // Sans l'option : tailles historiques en unités viewBox (9).
        const plain = make(HolafCharts.pie, { labels: ["a", "b"], values: [1, 1] });
        expect(
            Number(plain.container.querySelector(".holaf-chart__pie-percent").getAttribute("font-size"))
        ).toBe(9);
    });

    it("pourcentages : encre blanche + HALO sombre (lisibles sur un ton clair comme foncé)", () => {
        const { container } = make(HolafCharts.pie, { labels: ["a", "b"], values: [1, 1] });
        const node = container.querySelector(".holaf-chart__pie-percent");
        expect(node.getAttribute("fill")).toBe("var(--hc-pie-text, #ffffff)");
        expect(node.getAttribute("stroke")).toMatch(/^var\(--hc-pie-halo, rgba\(/);
        expect(node.getAttribute("paint-order")).toBe("stroke");
        expect(Number(node.getAttribute("stroke-width"))).toBeGreaterThan(0);
        // Le halo suit la taille de police demandée.
        const big = make(HolafCharts.pie, { labels: ["a"], values: [1], fontSizePx: 22 });
        expect(
            Number(big.container.querySelector(".holaf-chart__pie-percent").getAttribute("stroke-width"))
        ).toBeCloseTo(22 * 0.26, 2);
    });

    it("total central : taille PLAFONNÉE pour tenir dans le trou (aucune mesure de texte)", () => {
        const { container, handle } = make(HolafCharts.pie, {
            labels: ["a"],
            values: [1],
            donut: true,
            format: () => "un libellé de total vraiment très très long",
        });
        const size = Number(container.querySelector(".holaf-chart__total").getAttribute("font-size"));
        expect(size).toBeGreaterThan(0);
        expect(size).toBeLessThan(9 * 1.6); // plafonné sous la taille nominale
        // Estimation de largeur (0,62 × police × caractères) ≤ diamètre du trou.
        const textW = size * 0.62 * 44;
        expect(textW).toBeLessThanOrEqual(2 * handle.geometry.inner + 0.01);
        // Un total court garde la taille nominale (×1,6).
        const short = make(HolafCharts.pie, { labels: ["a"], values: [1000], donut: true });
        expect(Number(short.container.querySelector(".holaf-chart__total").getAttribute("font-size"))).toBeCloseTo(9 * 1.6, 2);
    });

    it("cycle de vie : update() change les parts sans recréer le <svg>, destroy() nettoie", () => {
        const { container, svg } = make(HolafCharts.pie, { labels: ["a", "b"], values: [1, 1] });
        const handle = handles[handles.length - 1];
        expect(slices(container).length).toBe(2);
        handle.update({ values: [1, 1, 1], labels: ["a", "b", "c"] });
        expect(handle.svg).toBe(svg);
        expect(slices(container).length).toBe(3);
        handle.destroy();
        expect(container.innerHTML).toBe("");
    });

    it("refuse un conteneur invalide (comme les autres constructeurs)", () => {
        expect(() => HolafCharts.pie(null, { labels: [], values: [] })).toThrow();
        expect(() => HolafCharts.pie({}, { labels: [], values: [] })).toThrow();
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// 0.3.0 — infobulle au survol (`tooltip`), opt-in, HTML, accessible au clavier
// ═══════════════════════════════════════════════════════════════════════════
function tt(container) {
    return container.querySelector(".holaf-chart__tooltip");
}
function live(container) {
    return container.querySelector(".holaf-chart__live");
}
// Cible de survol d'un index (bande transparente de la couche de survol).
function hit(container, index) {
    return (
        container.querySelector('.holaf-chart__hit[data-i="' + index + '"]') ||
        container.querySelector('[data-i="' + index + '"]')
    );
}
function hover(container, index, coords) {
    const target = hit(container, index);
    const ev = new MouseEvent(
        "pointermove",
        Object.assign({ bubbles: true, clientX: 40, clientY: 60 }, coords || {})
    );
    target.dispatchEvent(ev);
    return target;
}
function leave(container) {
    container.dispatchEvent(new MouseEvent("pointerleave", { bubbles: false }));
}
function pressKey(container, key) {
    container.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
}
const NUM = (n) => String(Math.round(n));

describe("HolafCharts — infobulle : défaut SANS rien (comportement 0.2.0)", () => {
    it("sans `tooltip` : aucun nœud, AUCUN écouteur, aucun tabindex", () => {
        const container = box();
        const calls = [];
        const realAdd = container.addEventListener.bind(container);
        container.addEventListener = function (type, fn, opts) {
            calls.push(type);
            return realAdd(type, fn, opts);
        };
        const handle = HolafCharts.barsStacked(container, {
            labels: ["a", "b"],
            series: [{ name: "s", values: [1, 2] }],
        });
        handles.push(handle);
        expect(tt(container)).toBe(null);
        expect(live(container)).toBe(null);
        expect(container.querySelector(".holaf-chart__hit")).toBe(null);
        expect(calls).toEqual([]);
        expect(container.hasAttribute("tabindex")).toBe(false);
        expect(container.classList.contains("holaf-chart-host--tooltip")).toBe(false);
        // Un pointermove simulé ne déclenche RIEN (pas même une création).
        hover(container, 0);
        expect(tt(container)).toBe(null);
        expect(container.childNodes.length).toBe(1); // le <svg> seul
    });

    it("les 5 constructeurs restent inchangés (aucun nœud hors du <svg>)", () => {
        const cases = [
            [HolafCharts.barsStacked, { labels: ["a"], series: [{ values: [1] }] }],
            [HolafCharts.stackedArea, { labels: ["a"], series: [{ values: [1] }] }],
            [HolafCharts.lines, { labels: ["a"], series: [{ values: [1] }] }],
            [HolafCharts.hbars, { labels: ["a"], values: [1] }],
            [HolafCharts.pie, { labels: ["a"], values: [1] }],
        ];
        cases.forEach(([fn, opts]) => {
            const { container, svg } = make(fn, opts);
            expect(container.childNodes.length).toBe(1);
            expect(container.firstChild).toBe(svg);
            expect(container.querySelector(".holaf-chart__tooltip")).toBe(null);
        });
    });
});

describe("HolafCharts — infobulle : rendu, contenu, positionnement", () => {
    it("`tooltip: true` : panneau HTML du CONTENEUR, hors <svg>, inerte, caché au repos", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["jeu 14h"],
            series: [{ name: "succès", values: [1234] }],
            tooltip: true,
        });
        const node = tt(container);
        expect(node).not.toBe(null);
        expect(node.parentNode).toBe(container);
        expect(node.closest("svg")).toBe(null); // JAMAIS dans le viewBox
        expect(node.hidden).toBe(true); // caché au repos
        expect(getComputedStyle(node).pointerEvents).toBe("none");
        expect(getComputedStyle(node).position).toBe("absolute");
        expect(container.classList.contains("holaf-chart-host--tooltip")).toBe(true);
        expect(getComputedStyle(container).position).toBe("relative");
        expect(container.getAttribute("tabindex")).toBe("0");
        expect(live(container)).not.toBe(null);
        expect(live(container).getAttribute("aria-live")).toBe("polite");
    });

    it("survol d'une cible : visible, contenu EXACT (libellé + série + valeur + unité)", () => {
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels: ["jeu 14h", "jeu 15h"],
            series: [{ name: "succès", values: [1234, 999] }],
            unit: "appels",
            format: NUM,
            tooltip: true,
        });
        expect(tt(container).hidden).toBe(true);
        hover(container, 1);
        const node = tt(container);
        expect(node.hidden).toBe(false);
        expect(node.getAttribute("data-index")).toBe("1");
        expect(node.querySelector(".holaf-chart__tooltip-label").textContent).toBe("jeu 15h");
        expect(node.querySelector(".holaf-chart__tooltip-name").textContent).toBe("succès");
        expect(node.querySelector(".holaf-chart__tooltip-value").textContent).toBe("999 appels");
        expect(node.querySelector(".holaf-chart__tooltip-swatch").style.background).toContain("--hc-accent");
        expect(handle.tooltipText).toBe("jeu 15h — succès : 999 appels");
        expect(live(container).textContent).toBe("jeu 15h — succès : 999 appels");
        expect(handle.tooltip).toBe(node);
    });

    it("multi-séries : une ligne par série FINIE de l'index (les trous sont absents)", () => {
        const { container, handle } = make(HolafCharts.lines, {
            labels: ["a", "b"],
            series: [
                { name: "ok", values: [10, null] },
                { name: "err", values: [2, 5] },
            ],
            format: NUM,
            tooltip: true,
        });
        hover(container, 1);
        let rows = Array.from(container.querySelectorAll(".holaf-chart__tooltip-row"));
        expect(rows.length).toBe(1);
        expect(rows[0].querySelector(".holaf-chart__tooltip-name").textContent).toBe("err");
        expect(handle.tooltipText).toBe("b — err : 5");
        // Index où les DEUX séries sont finies : deux lignes.
        hover(container, 0);
        rows = Array.from(container.querySelectorAll(".holaf-chart__tooltip-row"));
        expect(rows.length).toBe(2);
        expect(rows.map((r) => r.querySelector(".holaf-chart__tooltip-name").textContent)).toEqual([
            "ok",
            "err",
        ]);
    });

    it("`format` de l'infobulle reçoit (valeur, nom de série, libellé) et prime", () => {
        const seen = [];
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["14h"],
            series: [{ name: "succès", values: [7] }],
            unit: "appels",
            format: () => "graphique",
            tooltip: {
                format: (value, seriesName, label) => {
                    seen.push([value, seriesName, label]);
                    return "T" + value;
                },
            },
        });
        hover(container, 0);
        expect(seen).toEqual([[7, "succès", "14h"]]);
        expect(container.querySelector(".holaf-chart__tooltip-value").textContent).toBe("T7 appels");
    });

    it("`mode: \"nearest\"` : une seule ligne, la série la plus proche du curseur", () => {
        const { container, svg } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [
                { name: "petit", values: [10] },
                { name: "grand", values: [100] },
            ],
            format: NUM,
            tooltip: { mode: "nearest" },
        });
        // Géométrie RÉELLE simulée (jsdom ne fait aucun layout) : le repère
        // fait 220 unités pour 220 px, donc 1 px = 1 unité.
        svg.getBoundingClientRect = () => ({ top: 0, height: 220, left: 0, width: 640 });
        // Curseur à ~100 sur l'axe des valeurs (échelle 0…200, y1 = 190).
        hover(container, 0, { clientX: 40, clientY: 103 });
        const rows = Array.from(container.querySelectorAll(".holaf-chart__tooltip-row"));
        expect(rows.length).toBe(1);
        expect(rows[0].querySelector(".holaf-chart__tooltip-name").textContent).toBe("grand");
    });

    it("`pointerleave` referme l'infobulle", () => {
        const { container, handle } = make(HolafCharts.hbars, {
            labels: ["a"],
            values: [3],
            tooltip: true,
        });
        hover(container, 0);
        expect(tt(container).hidden).toBe(false);
        leave(container);
        expect(tt(container).hidden).toBe(true);
        expect(tt(container).hasAttribute("data-index")).toBe(false);
        expect(handle.tooltipText).toBe(null);
    });

    it("survol à côté des cibles (fond du <svg>) : infobulle fermée", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [{ values: [1] }],
            tooltip: true,
        });
        hover(container, 0);
        expect(tt(container).hidden).toBe(false);
        container.querySelector("svg").dispatchEvent(
            new MouseEvent("pointermove", { bubbles: true, clientX: 5, clientY: 5 })
        );
        expect(tt(container).hidden).toBe(true);
    });

    it("le panneau ne force PAS `position` sur un conteneur déjà positionné", () => {
        const container = box();
        container.style.position = "absolute";
        container.style.top = "0px";
        const handle = HolafCharts.barsStacked(container, {
            labels: ["a"],
            series: [{ values: [1] }],
            tooltip: true,
        });
        handles.push(handle);
        expect(container.classList.contains("holaf-chart-host--tooltip")).toBe(false);
        expect(getComputedStyle(container).position).toBe("absolute");
        expect(tt(container)).not.toBe(null);
    });

    it("`fontSizePx` s'applique en PIXELS RÉELS au panneau (hors viewBox)", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a"],
            series: [{ values: [1] }],
            tooltip: true,
            fontSizePx: 13,
        });
        expect(tt(container).style.fontSize).toBe("13px");
        const handle = handles[handles.length - 1];
        handle.update({ fontSizePx: undefined, tooltip: true });
        expect(tt(container).style.fontSize).toBe("");
    });
});

describe("HolafCharts — infobulle : positionnement SOUS ZOOM de l'hôte (0.4.0)", () => {
    // jsdom ne fait AUCUN layout : on simule à la main un conteneur mesuré.
    // `local` = dimensions LOCALES (offsetWidth/offsetHeight) ; `zoom` = facteur
    // appliqué par l'hôte (`zoom` CSS ou `transform: scale()`), donc le rect
    // ÉCRAN renvoyé par getBoundingClientRect() vaut zoom × local.
    function measure(container, local, zoom, origin) {
        const left = origin && origin.left ? origin.left : 0;
        const top = origin && origin.top ? origin.top : 0;
        const w = local.width * zoom;
        const h = local.height * zoom;
        Object.defineProperty(container, "offsetWidth", { value: local.width, configurable: true });
        Object.defineProperty(container, "offsetHeight", { value: local.height, configurable: true });
        container.getBoundingClientRect = () => ({
            left,
            top,
            right: left + w,
            bottom: top + h,
            width: w,
            height: h,
            x: left,
            y: top,
        });
    }
    // Taille du panneau : ses offsetWidth/offsetHeight sont déjà en px LOCAUX.
    function sizePanel(node, width, height) {
        Object.defineProperty(node, "offsetWidth", { value: width, configurable: true });
        Object.defineProperty(node, "offsetHeight", { value: height, configurable: true });
    }
    function zoomedChart(zoom, local, panel, origin) {
        const made = make(HolafCharts.barsStacked, {
            labels: ["a", "b", "c"],
            series: [{ name: "succès", values: [10, 20, 30] }],
            format: NUM,
            tooltip: true,
        });
        measure(made.container, local, zoom, origin);
        sizePanel(tt(made.container), panel.width, panel.height);
        return made;
    }
    const px = (value) => parseFloat(value);

    it("zoom simulé 2 : clientX = rect.left + 2 × 200 ⇒ panneau à 200 px LOCAUX (pas 400)", () => {
        const { container } = zoomedChart(
            2,
            { width: 600, height: 300 },
            { width: 80, height: 40 },
            { left: 100, top: 50 }
        );
        // Curseur à 200 px locaux du coin haut-gauche, soit 400 px ÉCRAN.
        hover(container, 1, { clientX: 100 + 2 * 200, clientY: 50 + 2 * 100 });
        const node = tt(container);
        expect(px(node.style.left)).toBe(200 + 12);
        expect(px(node.style.top)).toBe(100 + 12);
        // L'ancienne formule (px écran écrits tels quels) donnait 412 / 212.
        expect(px(node.style.left)).not.toBe(2 * 200 + 12);
        // Décalage curseur ↔ panneau NUL après mise à l'échelle : 12 px locaux.
        expect(px(node.style.left) - 200).toBe(12);
        expect(px(node.style.top) - 100).toBe(12);
    });

    it("zoom réel mesuré chez l'hôte (1.33333) : décalage de 12 px LOCAUX", () => {
        const zoom = 1.33333;
        const { container } = zoomedChart(
            zoom,
            { width: 600, height: 300 },
            { width: 80, height: 40 },
            { left: 100, top: 50 }
        );
        hover(container, 1, { clientX: 100 + zoom * 200, clientY: 50 + zoom * 100 });
        const node = tt(container);
        expect(px(node.style.left)).toBeCloseTo(212, 3);
        expect(px(node.style.top)).toBeCloseTo(112, 3);
    });

    it("zoom 1 : résultat RIGOUREUSEMENT identique à la 0.3.0 (12 px à droite / en bas)", () => {
        const { container } = zoomedChart(1, { width: 600, height: 300 }, { width: 80, height: 40 });
        hover(container, 1, { clientX: 140, clientY: 90 });
        const node = tt(container);
        expect(px(node.style.left)).toBe(152);
        expect(px(node.style.top)).toBe(102);
    });

    it("sans mesure du tout (offsetWidth = 0, jsdom) : repli à l'identique, 12 px", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: ["a", "b", "c"],
            series: [{ name: "succès", values: [10, 20, 30] }],
            format: NUM,
            tooltip: true,
        });
        hover(container, 1, { clientX: 140, clientY: 90 });
        const node = tt(container);
        expect(px(node.style.left)).toBe(152);
        expect(px(node.style.top)).toBe(102);
    });

    it("bascule à GAUCHE sous zoom : le panneau ne sort pas de `offsetWidth` (clamp local)", () => {
        const { container } = zoomedChart(2, { width: 600, height: 300 }, { width: 80, height: 40 });
        // Curseur à 580 px locaux : à droite il déborderait du conteneur.
        hover(container, 2, { clientX: 2 * 580, clientY: 2 * 40 });
        const node = tt(container);
        // bascule : 580 − 12 − 80 = 488 (borne droite du clamp : 600 − 80 − 4).
        expect(px(node.style.left)).toBe(488);
        expect(px(node.style.left) + 80).toBeLessThanOrEqual(600 - 4);
        expect(px(node.style.top)).toBe(40 + 12);
    });

    it("clamp LOCAL qui MORD sous zoom (panneau plus large que l'espace restant)", () => {
        const { container } = zoomedChart(2, { width: 600, height: 300 }, { width: 560, height: 40 });
        hover(container, 1, { clientX: 2 * 300, clientY: 2 * 100 });
        const node = tt(container);
        // bascule à gauche : 300 − 12 − 560 = −272 ⇒ clamp à la marge de 4 px.
        expect(px(node.style.left)).toBe(4);
        expect(px(node.style.left) + 560).toBeLessThanOrEqual(600 - 4);
    });

    it("bascule EN HAUT et clamp vertical en px LOCAUX sous zoom", () => {
        const { container } = zoomedChart(2, { width: 600, height: 300 }, { width: 80, height: 60 });
        hover(container, 1, { clientX: 2 * 100, clientY: 2 * 280 });
        const node = tt(container);
        // bascule : 280 − 12 − 60 = 208 (borne basse du clamp : 300 − 60 − 4).
        expect(px(node.style.top)).toBe(208);
        expect(px(node.style.top) + 60).toBeLessThanOrEqual(300 - 4);
    });

    it("update() sous zoom repositionne dans le MÊME espace local (aucune dérive)", () => {
        const { container, handle, svg } = zoomedChart(2, { width: 600, height: 300 }, { width: 80, height: 40 });
        hover(container, 1, { clientX: 2 * 200, clientY: 2 * 100 });
        const node = tt(container);
        const before = node.style.left;
        handle.update({ series: [{ name: "succès", values: [10, 77, 30] }] });
        expect(handle.svg).toBe(svg);
        expect(tt(container)).toBe(node);
        expect(node.style.left).toBe(before);
        expect(px(node.style.left)).toBe(212);
    });
});

describe("HolafCharts — infobulle : clavier, aria-live, destroy()", () => {
    function keyboardChart() {
        return make(HolafCharts.barsStacked, {
            labels: ["a", "b", "c"],
            series: [{ name: "succès", values: [10, 20, 30] }],
            unit: "appels",
            format: NUM,
            tooltip: true,
        });
    }

    it("focus ⇒ affiche le point courant ; flèches ⇒ valeur ET aria-live changent", () => {
        const { container, handle } = keyboardChart();
        container.dispatchEvent(new FocusEvent("focus", { bubbles: false }));
        expect(tt(container).hidden).toBe(false);
        expect(handle.tooltipText).toBe("a — succès : 10 appels");
        expect(live(container).textContent).toBe("a — succès : 10 appels");
        pressKey(container, "ArrowRight");
        expect(handle.tooltipText).toBe("b — succès : 20 appels");
        expect(live(container).textContent).toBe("b — succès : 20 appels");
        expect(tt(container).getAttribute("data-index")).toBe("1");
        pressKey(container, "ArrowRight");
        pressKey(container, "ArrowRight"); // butée : reste sur le dernier
        expect(handle.tooltipText).toBe("c — succès : 30 appels");
        pressKey(container, "ArrowLeft");
        expect(handle.tooltipText).toBe("b — succès : 20 appels");
        pressKey(container, "Home");
        expect(handle.tooltipText).toBe("a — succès : 10 appels");
        pressKey(container, "End");
        expect(handle.tooltipText).toBe("c — succès : 30 appels");
    });

    it("ÉCHAP ferme l'infobulle (le nœud reste, la région d'annonce est vidée)", () => {
        const { container, handle } = keyboardChart();
        container.dispatchEvent(new FocusEvent("focus", { bubbles: false }));
        pressKey(container, "ArrowRight");
        expect(tt(container).hidden).toBe(false);
        pressKey(container, "Escape");
        expect(tt(container).hidden).toBe(true);
        expect(live(container).textContent).toBe("");
        expect(handle.tooltipText).toBe(null);
    });

    it("blur ferme l'infobulle", () => {
        const { container } = keyboardChart();
        container.dispatchEvent(new FocusEvent("focus", { bubbles: false }));
        expect(tt(container).hidden).toBe(false);
        container.dispatchEvent(new FocusEvent("blur", { bubbles: false }));
        expect(tt(container).hidden).toBe(true);
    });

    it("destroy() : tout est retiré, un pointermove ensuite ne fait RIEN", () => {
        const { container, svg, handle } = keyboardChart();
        const node = tt(container);
        hover(container, 1);
        expect(node.hidden).toBe(false);
        handle.destroy();
        handles = handles.filter((h) => h !== handle);
        expect(container.innerHTML).toBe("");
        expect(tt(container)).toBe(null);
        expect(live(container)).toBe(null);
        expect(container.hasAttribute("tabindex")).toBe(false);
        expect(container.classList.contains("holaf-chart-host--tooltip")).toBe(false);
        // Écouteurs retirés : aucun nœud ne réapparaît, rien n'est créé.
        svg.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 10, clientY: 10 }));
        container.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 10, clientY: 10 }));
        container.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        expect(container.innerHTML).toBe("");
        expect(container.childNodes.length).toBe(0);
        // Le reste de l'état est propre aussi.
        expect(handle.observer).toBe(null);
    });

    it("destroy() sur un conteneur qui avait DÉJÀ un tabindex : valeur rendue", () => {
        const container = box();
        container.setAttribute("tabindex", "-1");
        const handle = HolafCharts.barsStacked(container, {
            labels: ["a"],
            series: [{ values: [1] }],
            tooltip: true,
        });
        expect(container.getAttribute("tabindex")).toBe("-1"); // jamais écrasé
        handle.destroy();
        expect(container.getAttribute("tabindex")).toBe("-1");
    });

    it("update() rafraîchit les DONNÉES sans recréer le nœud d'infobulle", () => {
        const { container, svg, handle } = keyboardChart();
        const node = tt(container);
        hover(container, 1);
        expect(handle.tooltipText).toBe("b — succès : 20 appels");
        handle.update({
            labels: ["a", "b", "c"],
            series: [{ name: "succès", values: [10, 77, 30] }],
            tooltip: true,
        });
        expect(handle.svg).toBe(svg);
        expect(tt(container)).toBe(node); // même nœud
        expect(node.querySelector(".holaf-chart__tooltip-value").textContent).toBe("77 appels");
        // Un index qui n'existe plus : l'infobulle se ferme proprement.
        handle.update({ labels: ["a"], series: [{ name: "succès", values: [10] }] });
        expect(tt(container)).toBe(node);
        expect(node.hidden).toBe(true);
        expect(handle.tooltipText).toBe(null);
    });

    it("update({ tooltip: false }) retire le nœud, les écouteurs et le tabindex", () => {
        const { container, handle } = keyboardChart();
        expect(tt(container)).not.toBe(null);
        handle.update({ tooltip: false });
        expect(tt(container)).toBe(null);
        expect(live(container)).toBe(null);
        expect(container.hasAttribute("tabindex")).toBe(false);
        expect(container.classList.contains("holaf-chart-host--tooltip")).toBe(false);
        hover(container, 0);
        expect(tt(container)).toBe(null);
    });

    it("réactiver `tooltip` après l'avoir retiré repose les nœuds", () => {
        const { container, handle } = keyboardChart();
        handle.update({ tooltip: false });
        handle.update({ tooltip: true });
        expect(tt(container)).not.toBe(null);
        expect(live(container).getAttribute("aria-live")).toBe("polite");
        expect(container.getAttribute("tabindex")).toBe("0");
        hover(container, 0);
        expect(tt(container).hidden).toBe(false);
    });
});

describe("HolafCharts — infobulle : camembert, cas limites, densité", () => {
    it("`pie` : libellé de la part, valeur ET pourcentage", () => {
        const { container, handle } = make(HolafCharts.pie, {
            labels: ["succès", "erreurs"],
            values: [750, 250],
            unit: "appels",
            format: NUM,
            tooltip: true,
        });
        hover(container, 0); // les parts portent déjà data-i
        const value = container.querySelector(".holaf-chart__tooltip-value").textContent;
        expect(container.querySelector(".holaf-chart__tooltip-label").textContent).toBe("succès");
        expect(value).toBe("750 appels · 75 %");
        expect(handle.tooltipText).toBe("succès — 750 appels · 75 %");
        hover(container, 1);
        expect(container.querySelector(".holaf-chart__tooltip-value").textContent).toBe(
            "250 appels · 25 %"
        );
    });

    it("`pie` : aucune couche de survol ajoutée (les parts sont les cibles)", () => {
        const { container } = make(HolafCharts.pie, {
            labels: ["a"],
            values: [1],
            tooltip: true,
        });
        expect(container.querySelector(".holaf-chart__hits")).toBe(null);
        expect(container.querySelector(".holaf-chart__slice").getAttribute("data-i")).toBe("0");
    });

    it("valeurs `null` : aucune fausse valeur (0 ou « — ») n'est affichée", () => {
        const { container, handle } = make(HolafCharts.stackedArea, {
            labels: ["a", "b"],
            series: [
                { name: "ok", values: [null, 5] },
                { name: "err", values: [null, null] },
            ],
            unit: "u",
            format: NUM,
            tooltip: true,
        });
        hover(container, 0); // tout est trou : l'infobulle reste fermée
        expect(tt(container).hidden).toBe(true);
        expect(handle.tooltipText).toBe(null);
        hover(container, 1); // une seule série finie : une ligne, aucune autre
        expect(container.querySelectorAll(".holaf-chart__tooltip-row").length).toBe(1);
        expect(handle.tooltipText).toBe("b — ok : 5 u");
    });

    it("série vide / graphique vide : aucun nœud n'est rempli de bruit", () => {
        const { container } = make(HolafCharts.barsStacked, {
            labels: [],
            series: [],
            tooltip: true,
        });
        const node = tt(container);
        expect(node).not.toBe(null);
        expect(node.hidden).toBe(true);
        hover(container, 0);
        expect(node.hidden).toBe(true);
    });

    it("168 points : la cible de survol est la BANDE ENTIÈRE (survol utilisable)", () => {
        const labels = HOURS(168);
        const values = labels.map((_, i) => i % 37);
        const { container, handle } = make(HolafCharts.barsStacked, {
            labels,
            series: [{ name: "appels", values }],
            unit: "appels",
            format: NUM,
            tooltip: true,
        });
        const hits = Array.from(container.querySelectorAll(".holaf-chart__hit"));
        expect(hits.length).toBe(168);
        // Chaque cible couvre TOUTE la hauteur du tracé et la bande entière,
        // large (≈ 5,2 unités) et non la barre (large de 1,4 unité).
        const geo = handle.geometry;
        expect(Number(hits[0].getAttribute("height"))).toBeCloseTo(geo.plotH, 1);
        expect(Number(hits[0].getAttribute("width"))).toBeCloseTo(geo.band, 1);
        expect(Number(hits[167].getAttribute("width"))).toBeCloseTo(geo.band, 1);
        const bar = container.querySelector('.holaf-chart__bar[data-i="0"]');
        expect(Number(bar.getAttribute("width"))).toBeLessThan(Number(hits[0].getAttribute("width")));
        // Et le survol d'une bande dense donne la bonne valeur.
        hover(container, 100);
        expect(handle.tooltipText).toBe(labels[100] + " — appels : " + values[100] + " appels");
    });

    it("168 points + `fontSizePx` : le panneau reste lisible (px réels)", () => {
        const { container } = make(HolafCharts.lines, {
            labels: HOURS(168),
            series: [{ name: "appels", values: HOURS(168).map((_, i) => i % 11) }],
            fontSizePx: 11,
            tooltip: true,
        });
        hover(container, 42);
        expect(tt(container).style.fontSize).toBe("11px");
        expect(tt(container).hidden).toBe(false);
    });
});

describe("HolafCharts — infobulle : CSS exposé", () => {
    it("getCss() porte les classes d'infobulle, sans @layer ni zoom ni mouvement", () => {
        const css = HolafCharts.getCss();
        [
            ".holaf-chart-host--tooltip",
            ".holaf-chart__tooltip",
            ".holaf-chart__tooltip-label",
            ".holaf-chart__tooltip-row",
            ".holaf-chart__tooltip-swatch",
            ".holaf-chart__tooltip-name",
            ".holaf-chart__tooltip-value",
            ".holaf-chart__live",
            ".holaf-chart__hit",
        ].forEach((cls) => expect(css).toContain(cls));
        // Variables surchargeables AVEC repli hex.
        expect(css).toContain("var(--hc-tooltip-bg, var(--holaf-surface-raised, #313233))");
        expect(css).toContain("var(--hc-tooltip-border, var(--holaf-border, #494a4d))");
        expect(css).toContain("var(--hc-tooltip-text, var(--holaf-text, #eff2f6))");
        expect(css).toContain("var(--hc-tooltip-shadow,");
        expect(css).toMatch(/\.holaf-chart__tooltip[\s\S]*pointer-events: none/);
        // Contraintes fermes de la brique.
        expect(css).not.toContain("@layer");
        expect(css).not.toContain("zoom");
        expect(css).not.toContain("transform");
        expect(css).not.toContain("scale(");
        expect(css).not.toContain("@keyframes");
        expect(css).not.toContain("animation");
        expect(css).not.toContain("transition");
        // Aucun positionnement en dur dans le CSS (il est calculé en px réels).
        expect(css).not.toContain("!important");
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// 0.5.0 — LÉGENDE LATÉRALE (left / right) : conteneur FLEX HORIZONTAL
// ═══════════════════════════════════════════════════════════════════════════
const SIDE_HOST_CLASS = "holaf-chart-host--legend-side";

function rectOf(width, height) {
    return {
        width,
        height: height === undefined ? 220 : height,
        top: 0,
        left: 0,
        right: width,
        bottom: height === undefined ? 220 : height,
        x: 0,
        y: 0,
        toJSON() {},
    };
}
// Le <svg> d'une brique est le seul <svg> du conteneur : on simule sa largeur
// RENDUE (jsdom n'en calcule aucune) sans toucher au reste du DOM.
function withSvgWidth(widths, run) {
    const proto = Element.prototype;
    const original = proto.getBoundingClientRect;
    let calls = 0;
    proto.getBoundingClientRect = function () {
        if (this.tagName && String(this.tagName).toLowerCase() === "svg") {
            const w = widths[Math.min(calls, widths.length - 1)];
            calls++;
            return rectOf(w);
        }
        return original.call(this);
    };
    try {
        return run(() => calls);
    } finally {
        proto.getBoundingClientRect = original;
    }
}

describe("HolafCharts — légende latérale left / right (0.5.0)", () => {
    const SERIES = [
        { name: "succès", tone: "ok", values: [3, 4] },
        { name: "erreurs", tone: "danger", values: [1, 2] },
    ];
    function side(position, extra) {
        return make(
            HolafCharts.lines,
            Object.assign(
                { labels: ["a", "b"], series: SERIES, legend: { position } },
                extra || {}
            )
        );
    }

    it("\"right\" : conteneur flex horizontal, légende APRÈS le <svg>, hors du <svg>", () => {
        const { container, svg } = side("right");
        expect(container.classList.contains(SIDE_HOST_CLASS)).toBe(true);
        const legend = legendEl(container);
        expect(legend).not.toBe(null);
        // Hors du <svg> (sinon mise à l'échelle du viewBox).
        expect(legend.parentNode).toBe(container);
        expect(svg.contains(legend)).toBe(false);
        expect(legend.closest("svg")).toBe(null);
        expect(container.querySelectorAll("svg .holaf-chart__legend").length).toBe(0);
        // Ordre DOM : <svg> puis la colonne.
        expect(container.firstChild).toBe(svg);
        expect(container.lastChild).toBe(legend);
        expect(container.children.length).toBe(2);
        expect(legend.classList.contains("holaf-chart__legend--right")).toBe(true);
        expect(legend.classList.contains("holaf-chart__legend--side")).toBe(true);
        expect(legend.getAttribute("data-position")).toBe("right");
        expect(legendItems(container).length).toBe(SERIES.length);
    });

    it("\"left\" : la colonne est AVANT le <svg>", () => {
        const { container, svg } = side("left");
        expect(container.classList.contains(SIDE_HOST_CLASS)).toBe(true);
        const legend = legendEl(container);
        expect(container.firstChild).toBe(legend);
        expect(container.lastChild).toBe(svg);
        expect(container.children.length).toBe(2);
        expect(legend.classList.contains("holaf-chart__legend--left")).toBe(true);
        expect(legend.classList.contains("holaf-chart__legend--side")).toBe(true);
        expect(legend.getAttribute("data-position")).toBe("left");
        expect(svg.contains(legend)).toBe(false);
    });

    it("\"top\" / \"bottom\" INCHANGÉS : conteneur en bloc, aucune classe de mise en page", () => {
        const top = side("top");
        expect(top.container.classList.contains(SIDE_HOST_CLASS)).toBe(false);
        expect(top.container.firstChild).toBe(legendEl(top.container));
        expect(top.container.lastChild).toBe(top.svg);
        expect(legendEl(top.container).getAttribute("class")).toBe(
            "holaf-chart__legend holaf-chart__legend--top"
        );

        const bottom = side("bottom");
        expect(bottom.container.classList.contains(SIDE_HOST_CLASS)).toBe(false);
        expect(bottom.container.firstChild).toBe(bottom.svg);
        expect(bottom.container.lastChild).toBe(legendEl(bottom.container));
        expect(legendEl(bottom.container).getAttribute("class")).toBe(
            "holaf-chart__legend holaf-chart__legend--bottom"
        );

        // `legend: true` reste « en bas » : aucun flex, aucun style en ligne
        // autre que la taille de police (comportement 0.2.0).
        const shorthand = make(HolafCharts.pie, {
            labels: ["a", "b"],
            values: [1, 1],
            legend: true,
            fontSizePx: 13,
        });
        const legend = legendEl(shorthand.container);
        expect(shorthand.container.classList.contains(SIDE_HOST_CLASS)).toBe(false);
        expect(legend.getAttribute("class")).toBe(
            "holaf-chart__legend holaf-chart__legend--bottom"
        );
        expect(legend.getAttribute("style")).toBe("font-size: 13px;");
    });

    it("update() bascule colonne ⇄ bas et RETIRE la mise en page flex", () => {
        const { container, handle } = side("right");
        expect(container.classList.contains(SIDE_HOST_CLASS)).toBe(true);

        handle.update({ legend: { position: "bottom" } });
        expect(container.classList.contains(SIDE_HOST_CLASS)).toBe(false);
        expect(container.firstChild).toBe(handle.svg);
        expect(legendEl(container).getAttribute("class")).toBe(
            "holaf-chart__legend holaf-chart__legend--bottom"
        );

        handle.update({ legend: { position: "left" } });
        expect(container.classList.contains(SIDE_HOST_CLASS)).toBe(true);
        expect(container.firstChild).toBe(legendEl(container));

        // Légende retirée ⇒ la mise en page part avec elle.
        handle.update({ legend: false });
        expect(legendEl(container)).toBe(null);
        expect(container.classList.contains(SIDE_HOST_CLASS)).toBe(false);
        expect(container.children.length).toBe(1);
    });

    it("destroy() retire la colonne ET la classe de mise en page du conteneur", () => {
        const { container, handle } = side("right");
        expect(container.classList.contains(SIDE_HOST_CLASS)).toBe(true);
        handle.destroy();
        expect(container.children.length).toBe(0);
        expect(container.classList.contains(SIDE_HOST_CLASS)).toBe(false);
    });

    // PIÈGE N°1 du lot : la colonne naît AVEC le rendu, le <svg> rétrécit APRÈS
    // la mesure ⇒ si la conversion de police utilisait la largeur du CONTENEUR,
    // le texte serait trop petit. La brique mesure le <svg>.
    it("fontSizePx + colonne : la conversion utilise la largeur du <svg>, PAS celle du conteneur", () => {
        const container = box();
        setWidth(container, 800); // conteneur élargi par la colonne
        withSvgWidth([500], () => {
            const handle = HolafCharts.lines(container, {
                labels: ["a", "b"],
                series: SERIES,
                legend: { position: "right" },
                fontSizePx: 11,
            });
            handles.push(handle);
            expect(handle.spec.renderedWidth).toBe(500);
            const axis = num(container.querySelector(".holaf-chart__label--y"), "font-size");
            expect(axis).toBe(unitsFor(11, 500)); // 22 unités
            expect(axis).not.toBe(unitsFor(11, 800)); // 13,75 : la valeur FAUSSE
            // Rendu réel : unités × largeur du <svg> / 1000 = 11 px.
            expect((axis * 500) / 1000).toBeCloseTo(11, 2);
            // La légende, elle, vit hors du <svg> : sa police est déjà en px.
            expect(legendEl(container).style.fontSize).toBe("11px");
            // Une seule passe : la largeur du <svg> est stable.
            expect(handle.renderCount).toBe(1);
        });
    });

    it("rattrapage : si le <svg> rétrécit APRÈS la mesure, un rendu est refait", () => {
        const container = box();
        setWidth(container, 800);
        // 1re mesure (dans le rendu) : 800 (pas encore de colonne) ; le <svg> a
        // ensuite rétréci à 500.
        withSvgWidth([800, 500], () => {
            const handle = HolafCharts.lines(container, {
                labels: ["a", "b"],
                series: SERIES,
                legend: { position: "right" },
                fontSizePx: 11,
            });
            handles.push(handle);
            expect(handle.renderCount).toBe(2); // un SEUL rattrapage, puis stable
            expect(handle.spec.renderedWidth).toBe(500);
            expect(num(container.querySelector(".holaf-chart__label--y"), "font-size")).toBe(
                unitsFor(11, 500)
            );
        });
    });

    it("CSS exposé : colonne bornée, graphique avec plancher, défilement de la COLONNE", () => {
        const css = HolafCharts.getCss();
        expect(css).toContain("." + SIDE_HOST_CLASS);
        expect(css).toContain(".holaf-chart__legend--side");
        // Conteneur en flex HORIZONTAL…
        expect(css).toMatch(/\.holaf-chart-host--legend-side\s*\{[^}]*display:\s*flex/);
        expect(css).toMatch(/\.holaf-chart-host--legend-side\s*\{[^}]*flex-direction:\s*row/);
        // …le <svg> garde width:100% et un PLANCHER…
        expect(css).toMatch(/\.holaf-chart\s*\{[^}]*width:\s*100%/);
        expect(css).toMatch(/\.holaf-chart-host--legend-side > \.holaf-chart\s*\{[^}]*min-width:\s*55%/);
        // …la colonne a une largeur BORNÉE et défile VERTICALEMENT…
        expect(css).toMatch(/\.holaf-chart-host--legend-side > \.holaf-chart__legend\s*\{[^}]*max-width:\s*40%/);
        expect(css).toMatch(/\.holaf-chart-host--legend-side > \.holaf-chart__legend\s*\{[^}]*overflow-y:\s*auto/);
        expect(css).toMatch(/\.holaf-chart-host--legend-side > \.holaf-chart__legend\s*\{[^}]*overflow-x:\s*hidden/);
        // La gouttière de barre de défilement est RÉSERVÉE : sans elle, la barre
        // élargit la colonne de ~15 px quand elle apparaît, donc rétrécit le
        // <svg> après la mesure de police (largeur instable, police fausse).
        expect(css).toMatch(/\.holaf-chart-host--legend-side > \.holaf-chart__legend\s*\{[^}]*scrollbar-gutter:\s*stable/);
        // …et JAMAIS le conteneur : aucun overflow sur la classe hôte.
        expect(css).not.toMatch(/\.holaf-chart-host--legend-side\s*\{[^}]*overflow/);
        // Contraintes fermes de la brique, colonne comprise.
        expect(css).not.toContain("@layer");
        expect(css).not.toContain("zoom");
        expect(css).not.toContain("transform");
        expect(css).not.toContain("scale(");
        expect(css).not.toContain("@keyframes");
        expect(css).not.toContain("animation");
        expect(css).not.toContain("transition");
        expect(css).not.toContain("!important");
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// 0.5.0 — LIGNES : aire sous la courbe, marqueurs de points, lissage
// ═══════════════════════════════════════════════════════════════════════════
function areaPaths(container) {
    return Array.from(container.querySelectorAll(".holaf-chart__line-area"));
}
function linePaths(container) {
    return Array.from(container.querySelectorAll(".holaf-chart__line"));
}
function pointNodes(container) {
    return Array.from(container.querySelectorAll(".holaf-chart__point"));
}
function pathVerbs(d) {
    return String(d).match(/[A-Za-z]/g) || [];
}
function labelsOf(n) {
    return Array.from({ length: n }, (_, i) => "p" + i);
}

describe("HolafCharts.lines — aire, marqueurs, lissage (0.5.0)", () => {
    it("area:true ⇒ un chemin de remplissage SOUS la ligne, opacité 0,15", () => {
        const { container, handle } = make(HolafCharts.lines, {
            labels: ["a", "b", "c"],
            series: [{ name: "l", values: [1, 3, 2] }],
            area: true,
        });
        const areas = areaPaths(container);
        expect(areas.length).toBe(1);
        expect(Number(areas[0].getAttribute("fill-opacity"))).toBeCloseTo(0.15, 5);
        expect(areas[0].getAttribute("fill")).toBe(toneChain("accent"));
        expect(areas[0].getAttribute("stroke")).toBe("none");
        // Ordre DOM : l'aire est AVANT la courbe (donc SOUS elle au rendu).
        const all = Array.from(container.querySelectorAll("path"));
        const line = linePaths(container)[0];
        expect(all.indexOf(areas[0])).toBeLessThan(all.indexOf(line));
        // Fermée sur la ligne de base du tracé, jamais hors du cadre.
        const geo = handle.geometry;
        const d = areas[0].getAttribute("d");
        expect(d.trim().endsWith("Z")).toBe(true);
        pathPoints(d).forEach((p) => {
            expect(p.x).toBeGreaterThanOrEqual(geo.x0 - 0.01);
            expect(p.x).toBeLessThanOrEqual(geo.x1 + 0.01);
            expect(p.y).toBeGreaterThanOrEqual(geo.y0 - 0.01);
            expect(p.y).toBeLessThanOrEqual(geo.y1 + 0.01);
        });
        // Les deux derniers sommets sont sur la base (bord bas du tracé).
        const pts = pathPoints(d);
        expect(pts[pts.length - 1].y).toBeCloseTo(geo.y1, 2);
        expect(pts[pts.length - 2].y).toBeCloseTo(geo.y1, 2);
    });

    it("area: nombre ⇒ cette opacité (bornée 0…1), 0 / false / absent ⇒ AUCUN chemin", () => {
        const base = { labels: ["a", "b", "c"], series: [{ values: [1, 3, 2] }] };
        const custom = make(HolafCharts.lines, Object.assign({}, base, { area: 0.4 }));
        expect(Number(areaPaths(custom.container)[0].getAttribute("fill-opacity"))).toBe(0.4);
        expect(custom.handle.spec.areaOpacity).toBe(0.4);

        const high = make(HolafCharts.lines, Object.assign({}, base, { area: 3 }));
        expect(Number(areaPaths(high.container)[0].getAttribute("fill-opacity"))).toBe(1);

        // Comportement historique (0.4.0) : aucun chemin d'aire.
        const off = make(HolafCharts.lines, Object.assign({}, base, { area: false }));
        expect(areaPaths(off.container).length).toBe(0);
        const absent = make(HolafCharts.lines, base);
        expect(areaPaths(absent.container).length).toBe(0);
        expect(absent.container.querySelectorAll("path").length).toBe(1);
        const zero = make(HolafCharts.lines, Object.assign({}, base, { area: 0 }));
        expect(areaPaths(zero.container).length).toBe(0);
    });

    it("points:true ⇒ un marqueur PAR POINT, rayon 3, sur les points réels", () => {
        const { container } = make(HolafCharts.lines, {
            labels: labelsOf(5),
            series: [{ values: [1, 4, 2, 5, 3] }],
            points: true,
        });
        const circles = pointNodes(container);
        expect(circles.length).toBe(5);
        circles.forEach((c) => expect(Number(c.getAttribute("r"))).toBe(3));
        expect(circles.map((c) => Number(c.getAttribute("data-i")))).toEqual([0, 1, 2, 3, 4]);
        // Le marqueur est sur le point RÉEL du tracé (même ordonnée que le M).
        const first = pathPoints(linePaths(container)[0].getAttribute("d"))[0];
        expect(Number(circles[0].getAttribute("cx"))).toBeCloseTo(first.x, 2);
        expect(Number(circles[0].getAttribute("cy"))).toBeCloseTo(first.y, 2);
    });

    it("points: nombre ⇒ ce rayon, borné 0…10 ; 0 / absent ⇒ aucun marqueur", () => {
        const base = { labels: labelsOf(4), series: [{ values: [1, 2, 3, 4] }] };
        const custom = make(HolafCharts.lines, Object.assign({}, base, { points: 5 }));
        expect(Number(pointNodes(custom.container)[0].getAttribute("r"))).toBe(5);
        const high = make(HolafCharts.lines, Object.assign({}, base, { points: 50 }));
        expect(Number(pointNodes(high.container)[0].getAttribute("r"))).toBe(10);
        const absent = make(HolafCharts.lines, base);
        expect(pointNodes(absent.container).length).toBe(0);
        const zero = make(HolafCharts.lines, Object.assign({}, base, { points: 0 }));
        expect(pointNodes(zero.container).length).toBe(0);
    });

    it("ESPACEMENT automatique au-delà de 60 points : un point sur ceil(n / 60)", () => {
        expect(HolafCharts.lines(box(), { labels: labelsOf(1), series: [{ values: [1] }] }).spec
            .pointSpacingThreshold).toBe(60);
        // Seuil ATTEINT (60) : tous les marqueurs.
        const n60 = make(HolafCharts.lines, {
            labels: labelsOf(60),
            series: [{ values: labelsOf(60).map((_, i) => i % 9) }],
            points: true,
        });
        expect(pointNodes(n60.container).length).toBe(60);
        // 61 points ⇒ pas de 2 ⇒ 31 marqueurs.
        const n61 = make(HolafCharts.lines, {
            labels: labelsOf(61),
            series: [{ values: labelsOf(61).map((_, i) => i % 9) }],
            points: true,
        });
        expect(pointNodes(n61.container).length).toBe(31);
        // 168 points (7 j × 24 h) ⇒ pas de 3 ⇒ 56 marqueurs (et non 168).
        const n168 = make(HolafCharts.lines, {
            labels: labelsOf(168),
            series: [{ values: labelsOf(168).map((_, i) => i % 11) }],
            points: true,
        });
        const marks = pointNodes(n168.container);
        expect(marks.length).toBe(56);
        expect(marks.map((c) => Number(c.getAttribute("data-i"))).slice(0, 3)).toEqual([0, 3, 6]);
    });

    it("un trou (null) : NI aire NI marqueur — le trou reste un trou", () => {
        const hole = make(HolafCharts.lines, {
            labels: ["a", "b", "c"],
            series: [{ values: [1, null, 3] }],
            area: true,
            points: true,
        });
        // Deux segments d'UN point : aucun marqueur sur le trou (i = 1)…
        expect(pointNodes(hole.container).map((c) => Number(c.getAttribute("data-i")))).toEqual([
            0, 2,
        ]);
        // …et aucune aire (un point isolé n'a rien à remplir).
        expect(areaPaths(hole.container).length).toBe(0);

        const mixed = make(HolafCharts.lines, {
            labels: labelsOf(5),
            series: [{ values: [1, 2, null, 4, 5] }],
            area: true,
            points: true,
        });
        expect(pointNodes(mixed.container).map((c) => Number(c.getAttribute("data-i")))).toEqual([
            0, 1, 3, 4,
        ]);
        // Une aire PAR segment plein (2 points chacun) : la courbe est coupée.
        expect(areaPaths(mixed.container).length).toBe(2);
        linePaths(mixed.container).forEach((p) => {
            expect(pathPoints(p.getAttribute("d")).length).toBe(2);
        });
    });

    it("smooth ABSENT ⇒ segments DROITS (commandes L seules, comportement 0.4.0)", () => {
        const { container, handle } = make(HolafCharts.lines, {
            labels: ["a", "b", "c"],
            series: [{ values: [1, 3, 2] }],
        });
        const d = linePaths(container)[0].getAttribute("d");
        expect(pathVerbs(d)).toEqual(["M", "L", "L"]);
        expect(d).not.toContain("C");
        expect(d).not.toContain("Q");
        expect(handle.spec.smooth).toBe(0);
        // smooth: 0 ⇒ IDENTIQUE à l'absence de l'option.
        const zero = make(HolafCharts.lines, {
            labels: ["a", "b", "c"],
            series: [{ values: [1, 3, 2] }],
            smooth: 0,
        });
        expect(linePaths(zero.container)[0].getAttribute("d")).toBe(d);
    });

    it("smooth:true ⇒ cubiques C, mêmes extrémités ; nombre borné 0…1", () => {
        const straight = make(HolafCharts.lines, {
            labels: ["a", "b", "c"],
            series: [{ values: [1, 3, 2] }],
        });
        const curved = make(HolafCharts.lines, {
            labels: ["a", "b", "c"],
            series: [{ values: [1, 3, 2] }],
            smooth: true,
        });
        const d = linePaths(curved.container)[0].getAttribute("d");
        expect(pathVerbs(d)).toEqual(["M", "C", "C"]);
        expect(curved.handle.spec.smooth).toBeCloseTo(0.4, 5); // lissage modéré
        // Le chemin part et arrive sur les MÊMES points réels.
        const s = pathPoints(linePaths(straight.container)[0].getAttribute("d"));
        const c = pathPoints(d);
        expect(c[0].x).toBeCloseTo(s[0].x, 2);
        expect(c[0].y).toBeCloseTo(s[0].y, 2);
        const lastC = c[c.length - 1];
        const lastS = s[s.length - 1];
        expect(lastC.x).toBeCloseTo(lastS.x, 2);
        expect(lastC.y).toBeCloseTo(lastS.y, 2);
        // Tension 1 = maximum ; au-delà, bornée à 1.
        expect(
            make(HolafCharts.lines, {
                labels: ["a", "b", "c"],
                series: [{ values: [1, 3, 2] }],
                smooth: 1,
            }).handle.spec.smooth
        ).toBe(1);
        expect(
            make(HolafCharts.lines, {
                labels: ["a", "b", "c"],
                series: [{ values: [1, 3, 2] }],
                smooth: 5,
            }).handle.spec.smooth
        ).toBe(1);
    });

    it("tension 1 écarte davantage le point de contrôle que la tension modérée", () => {
        const opts = { labels: ["a", "b", "c"], series: [{ values: [1, 3, 2] }] };
        const soft = make(HolafCharts.lines, Object.assign({}, opts, { smooth: 1 }));
        const hard = make(HolafCharts.lines, Object.assign({}, opts, { smooth: 1 }));
        // (même valeur : la tension est un simple facteur des décalages)
        expect(soft.handle.spec.smooth).toBe(hard.handle.spec.smooth);
        const moderate = make(HolafCharts.lines, Object.assign({}, opts, { smooth: 0.4 }));
        const mid = (handle) => pathPoints(linePaths(handle.container)[0].getAttribute("d"))[1];
        const ctrlModerate = mid(moderate);
        const ctrlMax = mid(soft);
        const p0 = pathPoints(linePaths(soft.container)[0].getAttribute("d"))[0];
        expect(Math.abs(ctrlMax.x - p0.x)).toBeGreaterThan(Math.abs(ctrlModerate.x - p0.x));
    });

    it("le lissage ne SORT PAS du cadre (points de contrôle clampés)", () => {
        // Plateau au sommet : sans clamp, le contrôle sortirait au-dessus du
        // cadre (c1y = y0 + (y0 − y1) / 6 < y0). L'échelle vaut exactement
        // 0…100, donc la valeur 100 touche le bord HAUT du tracé.
        const { container, handle } = make(HolafCharts.lines, {
            labels: labelsOf(4),
            series: [{ values: [0, 100, 100, 0] }],
            smooth: 1,
            area: true,
            points: true,
        });
        const geo = handle.geometry;
        expect(geo.y0 + (geo.y0 - geo.y1) / 6).toBeLessThan(geo.y0);
        const nodes = Array.from(
            container.querySelectorAll(".holaf-chart__line, .holaf-chart__line-area")
        );
        expect(nodes.length).toBeGreaterThan(0);
        nodes.forEach((node) => {
            pathPoints(node.getAttribute("d")).forEach((p) => {
                expect(p.x).toBeGreaterThanOrEqual(geo.x0 - 0.01);
                expect(p.x).toBeLessThanOrEqual(geo.x1 + 0.01);
                expect(p.y).toBeGreaterThanOrEqual(geo.y0 - 0.01);
                expect(p.y).toBeLessThanOrEqual(geo.y1 + 0.01);
            });
        });
        // Les marqueurs restent sur les points RÉELS, jamais sur la courbe.
        const realY = new Set(
            pathPoints(linePaths(container)[0].getAttribute("d"))
                .slice(0, 4)
                .map((p) => p.y)
        );
        pointNodes(container).forEach((c) => {
            expect(Math.min(...Array.from(realY).map((y) => Math.abs(y - Number(c.getAttribute("cy"))))))
                .toBeLessThan(0.02);
        });
    });

    it("l'aire de la série 1 ne masque pas la série 2 (aires AVANT toutes les courbes)", () => {
        const { container } = make(HolafCharts.lines, {
            labels: labelsOf(4),
            series: [
                { name: "a", tone: "ok", values: [4, 5, 4, 5] },
                { name: "b", tone: "danger", values: [1, 2, 1, 2] },
            ],
            area: true,
        });
        const all = Array.from(container.querySelectorAll("path"));
        const areas = areaPaths(container);
        const lines = linePaths(container);
        expect(areas.length).toBe(2);
        expect(lines.length).toBe(2);
        // Toutes les aires précèdent TOUTES les courbes.
        areas.forEach((a) => lines.forEach((l) => expect(all.indexOf(a)).toBeLessThan(all.indexOf(l))));
        // Chaque aire porte la couleur de SA série.
        expect(areas.map((a) => a.getAttribute("fill"))).toEqual([
            toneChain("ok"),
            toneChain("danger"),
        ]);
        expect(areas.map((a) => Number(a.getAttribute("data-s")))).toEqual([0, 1]);
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// 0.6.0 — BARRES GROUPÉES (`barsGrouped`) : plusieurs séries côte à côte,
// `null` = aucune barre, plafond d'échelle (`yCap`) ⇒ troncature en dents de
// scie + valeur réelle + entrée de légende.
// ═══════════════════════════════════════════════════════════════════════════
describe("HolafCharts.barsGrouped — barres groupées (0.6.0)", () => {
    const HEURES = ["08h", "09h", "10h", "11h"];
    const barNodes = (container) =>
        Array.from(container.querySelectorAll(".holaf-chart__bar")).filter(
            (node) => node.tagName.toLowerCase() === "rect"
        );
    const clippedNodes = (container) =>
        Array.from(container.querySelectorAll(".holaf-chart__bar--clipped"));
    const clippedLabels = (container) =>
        Array.from(container.querySelectorAll(".holaf-chart__value--clipped"));

    it("dessine une barre par série ET par catégorie, côte à côte dans la bande", () => {
        const { container, handle } = make(HolafCharts.barsGrouped, {
            labels: HEURES,
            series: [
                { name: "moyenne", tone: "ok", values: [10, 20, 10, 20] },
                { name: "maximum", tone: "warn", values: [20, 40, 20, 40] },
            ],
        });
        const bars = barNodes(container);
        expect(bars.length).toBe(8); // 4 catégories × 2 séries
        const geo = handle.geometry;
        for (let i = 0; i < 4; i++) {
            const pair = bars.filter((b) => Number(b.getAttribute("data-i")) === i);
            expect(pair.length).toBe(2);
            const [gauche, droite] = pair;
            expect(Number(gauche.getAttribute("data-s"))).toBe(0);
            expect(Number(droite.getAttribute("data-s"))).toBe(1);
            // Série 0 à GAUCHE, série 1 à DROITE, même largeur, dans la bande.
            expect(num(gauche, "x")).toBeLessThan(num(droite, "x"));
            expect(num(gauche, "width")).toBeCloseTo(num(droite, "width"), 3);
            const bandX0 = geo.x0 + geo.band * i;
            expect(num(gauche, "x")).toBeGreaterThanOrEqual(bandX0 - 0.01);
            expect(num(droite, "x") + num(droite, "width")).toBeLessThanOrEqual(
                bandX0 + geo.band + 0.01
            );
            // Le groupe est CENTRÉ dans sa bande.
            const gaucheEdge = num(gauche, "x");
            const droiteEdge = num(droite, "x") + num(droite, "width");
            expect(Math.abs((gaucheEdge + droiteEdge) / 2 - (bandX0 + geo.band / 2))).toBeLessThan(0.05);
        }
        // Hauteurs proportionnelles à value / scale.max, et même ligne de base.
        const scaleMax = handle.scale.max;
        for (const b of bars) {
            const i = Number(b.getAttribute("data-i"));
            const s = Number(b.getAttribute("data-s"));
            const v = s === 0 ? [10, 20, 10, 20][i] : [20, 40, 20, 40][i];
            expect(num(b, "height")).toBeCloseTo((v / scaleMax) * geo.plotH, 1);
            expect(num(b, "y") + num(b, "height")).toBeCloseTo(geo.y1, 1);
        }
        // Couleur = ton de CHAQUE série.
        expect(bars.filter((b) => b.getAttribute("data-s") === "0")[0].getAttribute("fill")).toBe(
            toneChain("ok")
        );
        expect(bars.filter((b) => b.getAttribute("data-s") === "1")[0].getAttribute("fill")).toBe(
            toneChain("warn")
        );
    });

    it("`null` = TROU : aucune barre dessinée (jamais une barre de 0)", () => {
        const { container } = make(HolafCharts.barsGrouped, {
            labels: HEURES,
            series: [
                { name: "moyenne", tone: "ok", values: [10, null, 10, null] },
                { name: "maximum", tone: "warn", values: [20, null, 20, null] },
            ],
        });
        const bars = barNodes(container);
        expect(bars.length).toBe(4); // seulement les 2 catégories pleines
        const indices = bars.map((b) => Number(b.getAttribute("data-i"))).sort();
        expect(indices).toEqual([0, 0, 2, 2]);
        // Aucun rectangle de hauteur NÉGLIGEABLE ne vient masquer un trou.
        bars.forEach((b) => expect(num(b, "height")).toBeGreaterThan(0));
        expect(clippedNodes(container).length).toBe(0);
    });

    it("`yCap` plafonne l'échelle : graduations régulières jusqu'au plafond", () => {
        const { container, handle } = make(HolafCharts.barsGrouped, {
            labels: HEURES,
            series: [{ name: "max", tone: "warn", values: [1000, 30, 1000, 1000] }],
            yCap: 60000,
            ticks: 6,
            format: (v) => String(v / 1000) + " s",
        });
        expect(handle.scale.max).toBe(60000);
        expect(handle.scale.step).toBe(10000);
        expect(handle.scale.intervals).toBe(6);
        expect(yTickLabels(container)).toEqual(["0 s", "10 s", "20 s", "30 s", "40 s", "50 s", "60 s"]);
        // Une valeur SOUS le plafond reste une barre normale, à sa hauteur.
        const bars = barNodes(container);
        expect(bars.length).toBe(4);
        expect(clippedNodes(container).length).toBe(0);
        const bas = bars.find((b) => Number(b.getAttribute("data-i")) === 1);
        expect(num(bas, "height")).toBeCloseTo((30 / 60000) * handle.geometry.plotH, 1);
    });

    it("plafond dépassé : barre TRONQUÉE (dents de scie) + valeur réelle « ↑ » au-dessus", () => {
        const { container, handle } = make(HolafCharts.barsGrouped, {
            labels: ["06h", "07h"],
            series: [
                { name: "moyenne", tone: "ok", values: [6100, 1000] },
                { name: "maximum", tone: "warn", values: [400000, 2000] },
            ],
            yCap: 60000,
            format: (v) => (v >= 1000 ? v / 1000 + " s" : String(v)),
            legend: true,
        });
        // La valeur hors plafond n'est PAS un rectangle : c'est un polygone.
        const bars = barNodes(container);
        expect(bars.length).toBe(3); // 3 barres normales sur 4 données
        const clipped = clippedNodes(container);
        expect(clipped.length).toBe(1);
        expect(clipped[0].tagName.toLowerCase()).toBe("polygon");
        expect(clipped[0].getAttribute("data-clipped")).toBe("true");
        expect(clipped[0].getAttribute("data-i")).toBe("0");
        expect(clipped[0].getAttribute("data-s")).toBe("1");
        expect(clipped[0].getAttribute("fill")).toBe(toneChain("warn"));
        // Sept sommets : montants, dents de scie, base (jamais hors du cadre).
        const pts = clipped[0].getAttribute("points").trim().split(/\s+/).map((p) => p.split(",").map(Number));
        expect(pts.length).toBe(7);
        const geo = handle.geometry;
        for (const [x, y] of pts) {
            expect(x).toBeGreaterThanOrEqual(geo.x0 - 0.01);
            expect(x).toBeLessThanOrEqual(geo.x1 + 0.01);
            expect(y).toBeGreaterThanOrEqual(geo.y0 - 0.01);
            expect(y).toBeLessThanOrEqual(geo.y1 + 0.01);
        }
        // Sommets en dents de scie : le 4ᵉ point (milieu) est plus HAUT que ses voisins.
        expect(pts[3][1]).toBeLessThan(pts[2][1]);
        expect(pts[3][1]).toBeLessThan(pts[4][1]);
        // Étiquette de la valeur RÉELLE (pas du plafond), avec la flèche.
        const labels = clippedLabels(container);
        expect(labels.length).toBe(1);
        expect(labels[0].textContent).toBe("400 s ↑");
        expect(labels[0].getAttribute("fill")).toBe(toneChain("warn"));
        expect(num(labels[0], "y")).toBeLessThanOrEqual(geo.y0 + spec0CutGap(handle));
        // La légende DIT que l'échelle est plafonnée.
        const legend = Array.from(container.querySelectorAll(".holaf-chart__legend-label")).map(
            (n) => n.textContent
        );
        expect(legend.length).toBe(3); // 2 séries + la note de plafond
        expect(legend[2]).toContain("échelle plafonnée à");
        expect(legend[2]).toContain("coupée");
        // aria-label : type + plafond annoncés.
        expect(handle.svg.getAttribute("aria-label")).toContain("Barres groupées");
        expect(handle.svg.getAttribute("aria-label")).toContain("échelle plafonnée à");
    });
    // Le sommet des dents de scie tombe sous le haut du tracé (place de l'étiquette).
    function spec0CutGap(handle) {
        return handle.spec.font.value * 2;
    }

    it("sans `yCap` : aucune troncature, échelle ronde habituelle, légende = séries seules", () => {
        const { container, handle } = make(HolafCharts.barsGrouped, {
            labels: ["a", "b"],
            series: [{ name: "s", tone: "ok", values: [10, 400] }],
            legend: true,
        });
        expect(clippedNodes(container).length).toBe(0);
        expect(clippedLabels(container).length).toBe(0);
        expect(handle.scale.max).toBeGreaterThanOrEqual(400);
        const legend = Array.from(container.querySelectorAll(".holaf-chart__legend-label")).map(
            (n) => n.textContent
        );
        expect(legend).toEqual(["s"]);
        // Toutes les valeurs sont des rectangles.
        expect(barNodes(container).length).toBe(2);
    });

    it("deux étiquettes de troncature ne se chevauchent jamais", () => {
        // 40 catégories : la bande (≈ 23 unités) est plus étroite que
        // l'étiquette (« 400 s ↑ » ≈ 39 unités) — trois barres coupées de suite.
        const many = Array.from({ length: 40 }, (_, i) => "h" + i);
        const { container } = make(HolafCharts.barsGrouped, {
            labels: many,
            series: [
                { name: "max", tone: "warn", values: many.map((_, i) => (i < 3 ? 400000 : 10)) },
            ],
            yCap: 60000,
            format: (v) => "400 s",
        });
        expect(clippedNodes(container).length).toBe(3);
        const labels = clippedLabels(container);
        // Les catégories sont voisines : une seule étiquette trouve sa place.
        expect(labels.length).toBe(1);
        // Aucune étiquette hors du cadre.
        const geo = { x0: 54, x1: 984 };
        labels.forEach((n) => {
            const x = num(n, "x");
            expect(x).toBeGreaterThanOrEqual(geo.x0);
            expect(x).toBeLessThanOrEqual(geo.x1);
        });
    });

    it("options habituelles : légende, infobulle (trous absents), fontSizePx, update sans recréer le <svg>", () => {
        const { container, handle, svg } = make(HolafCharts.barsGrouped, {
            labels: HEURES,
            series: [
                { name: "moyenne", tone: "ok", values: [10, null, 30, 40] },
                { name: "maximum", tone: "warn", values: [20, null, 60, 80] },
            ],
            unit: "ms",
            legend: true,
            tooltip: true,
            fontSizePx: 11,
        });
        const legend = Array.from(container.querySelectorAll(".holaf-chart__legend-label")).map(
            (n) => n.textContent
        );
        expect(legend).toEqual(["moyenne", "maximum"]);
        // Infobulle : une ligne par série FINIE à l'index ; un trou = aucune ligne.
        const contenu = handle.spec.tooltip;
        expect(contenu).not.toBe(null);
        const full = tooltipOf(handle, 0);
        expect(full).toContain("moyenne");
        expect(full).toContain("maximum");
        const trou = tooltipOf(handle, 1);
        expect(trou).toBe("");
        // fontSizePx : les libellés sont convertis en unités viewBox.
        expect(num(container.querySelector(".holaf-chart__label--y"), "font-size")).toBe(11);
        // update() : MÊME <svg>, contenu remplacé.
        const before = handle.renderCount;
        handle.update({ series: [{ name: "moyenne", tone: "ok", values: [5, 5, 5, 5] }] });
        expect(handle.renderCount).toBeGreaterThan(before);
        expect(container.querySelector("svg")).toBe(svg);
        expect(container.querySelectorAll("svg").length).toBe(1);
        // Une seule série, un seul créneau : les barres occupent toute la bande.
        expect(barNodes(container).length).toBe(4);
    });

    it("axe double de `lines` : libellés et sur-titres COLORÉS par série (0.6.0)", () => {
        const { container } = make(HolafCharts.lines, {
            labels: ["a", "b"],
            series: [
                { name: "moyenne", tone: "ok", values: [1, 2] },
                { name: "maximum", tone: "warn", values: [100, 200] },
            ],
            axes: { left: "moyenne · ms", right: "maximum · ms" },
        });
        const axes = Array.from(container.querySelectorAll(".holaf-chart__axis--y"));
        expect(axes.length).toBe(2);
        const labelsOfAxis = (g) =>
            Array.from(g.querySelectorAll(".holaf-chart__label--y")).map((n) => n.getAttribute("fill"));
        // Axe gauche = ton de series[0], axe droit = ton de series[1].
        expect(new Set(labelsOfAxis(axes[0]))).toEqual(new Set([toneChain("ok")]));
        expect(new Set(labelsOfAxis(axes[1]))).toEqual(new Set([toneChain("warn")]));
        const captions = Array.from(container.querySelectorAll(".holaf-chart__caption"));
        expect(captions.map((c) => c.textContent)).toEqual(["moyenne · ms", "maximum · ms"]);
        expect(captions.map((c) => c.getAttribute("fill"))).toEqual([
            toneChain("ok"),
            toneChain("warn"),
        ]);
        // Sans axe droit : encre habituelle (aucun changement pour les hôtes).
        const simple = make(HolafCharts.lines, {
            labels: ["a", "b"],
            series: [{ name: "s", tone: "ok", values: [1, 2] }],
        });
        const fill = simple.container.querySelector(".holaf-chart__label--y").getAttribute("fill");
        expect(fill).not.toBe(toneChain("ok"));
    });
});

/** Texte d'infobulle de l'index `i` (chaîne vide si rien à montrer). */
function tooltipOf(handle, i) {
    const spec = handle.spec;
    if (!spec || !spec.tooltip) return "";
    const rows = [];
    for (const serie of spec.series) {
        const v = serie.clean[i];
        if (typeof v !== "number") continue;
        rows.push(serie.name + " : " + spec.format(v));
    }
    return rows.length ? spec.labelAt(i) + " — " + rows.join(" — ") : "";
}
