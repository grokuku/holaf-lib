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
        expect(handle.version).toBe("0.1.0");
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
