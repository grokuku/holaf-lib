// Tests — brique HolafDiscussions (index de discussions pur + liste DOM jsdom).
import { describe, it, expect, vi } from "vitest";
import HolafDiscussionsDefault, {
    VERSION,
    makeId,
    deriveTitle,
    createIndex,
    deserialize,
    serialize,
    addDiscussion,
    removeDiscussion,
    renameDiscussion,
    touchDiscussion,
    setActive,
    getActive,
    sortIndex,
    enforceLimits,
    migrateLegacy,
    createDiscussionList,
} from "../js/chat/holaf-discussions.js";

function mkItem(index, title, now, msgs) {
    const r = addDiscussion(index, { title: title, now: now, msgs: msgs || [] });
    return r.item;
}

describe("HolafDiscussions — exposition", () => {
    it("version + global", () => {
        expect(VERSION).toBe("0.1.0");
        expect(typeof window.HolafDiscussions).toBe("object");
        expect(HolafDiscussionsDefault).toBe(window.HolafDiscussions);
    });
});

describe("HolafDiscussions — cœur pur", () => {
    it("deriveTitle : normalise, tronque, vide si vide", () => {
        expect(deriveTitle("  bonjour   le monde ")).toBe("bonjour le monde");
        expect(deriveTitle("")).toBe("");
        expect(deriveTitle(null)).toBe("");
        expect(deriveTitle("<p>coucou</p>")).toBe("coucou");
        const long = deriveTitle("alpha beta gamma delta epsilon zeta", 15);
        expect(long.length).toBeLessThanOrEqual(15);
        expect(long.endsWith("…")).toBe(true);
    });

    it("makeId : unique", () => {
        const seen = new Set();
        for (let i = 0; i < 200; i += 1) seen.add(makeId(1000 + i));
        expect(seen.size).toBe(200);
    });

    it("add/remove/rename/touch/setActive/getActive", () => {
        let idx = createIndex();
        const a = mkItem(idx, "Alpha", 100);
        const b = mkItem(idx, "Beta", 200);
        expect(idx.items.length).toBe(2);
        expect(setActive(idx, b.id)).toBe(true);
        expect(setActive(idx, "inconnu")).toBe(false);
        expect(getActive(idx).id).toBe(b.id);
        expect(touchDiscussion(idx, b.id, { now: 999, messageCount: 3 }).updatedAt).toBe(999);
        // doublon refusé
        const dup = renameDiscussion(idx, b.id, "alpha");
        expect(dup.ok).toBe(false);
        expect(dup.error).toBe("duplicate");
        expect(renameDiscussion(idx, b.id, "Beta bis").ok).toBe(true);
        expect(renameDiscussion(idx, b.id, "").error).toBe("empty");
        removeDiscussion(idx, b.id);
        expect(idx.items.length).toBe(1);
        expect(getActive(idx)).toBe(null);
    });

    it("sortIndex : épinglées d'abord puis updatedAt DESC", () => {
        let idx = createIndex();
        const a = mkItem(idx, "A", 100);
        const b = mkItem(idx, "B", 200);
        const c = mkItem(idx, "C", 300);
        b.pinned = true;
        const ordered = sortIndex(idx);
        expect(ordered.map((x) => x.id)).toEqual([b.id, c.id, a.id]);
        // l'index n'est pas réordonné sur disque
        expect(idx.items.map((x) => x.id)).toEqual([a.id, b.id, c.id]);
    });

    it("enforceLimits : messages bornés + éviction (active protégée, vieilles d'abord)", () => {
        let idx = createIndex();
        const msgs = [];
        for (let i = 0; i < 60; i += 1) msgs.push({ role: "user", text: "m" + i });
        const a = mkItem(idx, "A", 100, msgs);
        setActive(idx, a.id);
        mkItem(idx, "Vieille", 50);
        mkItem(idx, "Jeune", 400);
        const res = enforceLimits(idx, { maxDiscussions: 2, maxMessages: 50 });
        expect(idx.items.length).toBe(2);
        expect(getActive(idx).msgs.length).toBe(50); // cap par discussion appliqué
        expect(getActive(idx).msgs[0].text).toBe("m10"); // les DERNIERS sont gardés
        expect(res.evicted.length).toBe(1);
        // l'active n'est jamais évictée
        expect(idx.items.some((it) => it.id === a.id)).toBe(true);
    });

    it("serialize/deserialize : aller-retour + aveuglement", () => {
        let idx = createIndex();
        const a = mkItem(idx, "Alpha", 100, [{ role: "user", text: "x" }]);
        setActive(idx, a.id);
        const back = deserialize(serialize(idx));
        expect(back.activeId).toBe(a.id);
        expect(back.items[0].title).toBe("Alpha");
        expect(deserialize(null).items.length).toBe(0);
        expect(deserialize({ items: "oops", activeId: 42 }).items.length).toBe(0);
        expect(deserialize({ activeId: a.id }).activeId).toBe(null); // id inconnu
    });

    it("migrateLegacy : migration ou index vide", () => {
        const legacy = [{ role: "user", text: "Salut Blobby" }, { role: "blobby", text: "Salut !" }];
        const mig = migrateLegacy({}, {
            readMessages: () => legacy,
            title: deriveTitle(legacy[0].text),
            now: 500,
        });
        expect(mig.migrated).toBe(true);
        expect(mig.index.items.length).toBe(1);
        expect(mig.index.items[0].title).toBe("Salut Blobby");
        expect(getActive(mig.index).msgs.length).toBe(2);
        const empty = migrateLegacy({}, { readMessages: () => [] });
        expect(empty.migrated).toBe(false);
        expect(empty.index.items.length).toBe(0);
        // readMessages qui explose → index vide sain
        const boom = migrateLegacy({}, { readMessages: () => { throw new Error("x"); } });
        expect(boom.migrated).toBe(false);
    });
});

describe("HolafDiscussions — liste DOM", () => {
    function mount() {
        const container = document.createElement("div");
        document.body.appendChild(container);
        const handlers = { onSelect: vi.fn(), onNew: vi.fn(), onRename: vi.fn(), onPin: vi.fn(), onDelete: vi.fn(), onDeleteAll: vi.fn() };
        const list = createDiscussionList({ container: container, labels: {}, ...handlers });
        return { container, list, handlers };
    }

    it("rend l'état vide puis la liste ; clic = onSelect ; menu = pin/delete", () => {
        const { container, list, handlers } = mount();
        list.render(createIndex());
        expect(container.querySelector(".holaf-discussions-empty")).toBeTruthy();

        let idx = createIndex();
        const a = mkItem(idx, "Alpha", 100);
        const b = mkItem(idx, "Beta", 200);
        b.pinned = true;
        setActive(idx, a.id);
        list.render(idx);
        const rows = container.querySelectorAll(".holaf-discussions-row");
        expect(rows.length).toBe(2);
        // épinglée d'abord
        expect(rows[0].querySelector(".holaf-discussions-name").textContent).toBe("Beta");
        expect(rows[1].classList.contains("is-active")).toBe(true);

        rows[1].click();
        expect(handlers.onSelect).toHaveBeenCalledWith(a.id);

        // menu contextuel sur la ligne épinglée : Dépingler
        const menuBtn = rows[0].querySelector(".holaf-discussions-menu-btn");
        menuBtn.click();
        const menu = container.querySelector(".holaf-discussions-menu");
        expect(menu).toBeTruthy();
        const items = Array.from(menu.querySelectorAll("button")).map((b2) => b2.textContent);
        expect(items).toContain("Unpin");
        items.forEach((t2, i2) => { if (t2 === "Unpin") menu.querySelectorAll("button")[i2].click(); });
        expect(handlers.onPin).toHaveBeenCalledWith(b.id);
        expect(container.querySelector(".holaf-discussions-menu")).toBe(null);

        container.querySelector(".holaf-discussions-new").click();
        expect(handlers.onNew).toHaveBeenCalled();
        container.querySelector(".holaf-discussions-removeall").click();
        expect(handlers.onDeleteAll).toHaveBeenCalled();
        list.destroy();
        expect(container.children.length).toBe(0);
    });
});