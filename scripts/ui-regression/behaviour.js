// Zachowanie okien i menu z klawiatury oraz komunikaty konsoli.
//   node scripts/ui-regression/behaviour.js --out=<katalog> [--url=] [--only=] [--jobs=4] [--baseline=<katalog z wynikiem "przed">] [--strict] [--break-escape]
// Kod wyjscia 1: okno sie nie otwiera; z --baseline takze to, co bylo dobrze i przestalo byc, oraz nowy komunikat konsoli; z --strict kazda usterka.
const { flag, session, sleep, settle, find, click, enter, open, close, until, dialogCount, CLOSE, pick, shardName, fanOut, save, loadAll, buildInfo } = require("./lib");
const { screens, windows } = require("./windows");

const inside = (page) => page.evaluate(() => window.__ui.opened?.contains(document.activeElement));
/** Tab z brzegu okna. Przystanek na pasku przegladarki (body) jest dozwolony; element strony pod spodem nie. */
async function stays(page) {
    await page.keyboard.press("Tab"); await sleep(50);
    if (await page.evaluate(() => document.activeElement === document.body)) { await page.keyboard.press("Tab"); await sleep(50); }
    return inside(page);
}
const gone = () => !window.__ui.visible(window.__ui.opened);
/** Gdzie jest fokus wzgledem elementu, ktory otworzyl okno. */
const focusBack = (page, trigger) => trigger.evaluate((el) => {
    const a = document.activeElement;
    return el.isConnected && (a === el || el.contains(a) || (a !== document.body && a.contains(el)));
});
const activeOption = (page) => page.evaluate(() => {
    const a = document.activeElement;
    return a.getAttribute("aria-activedescendant") || [...document.querySelectorAll("a,button,[role]")].indexOf(a);
});

const checks = {
    async dialog(page, item, r, trigger) {
        r.focusInside = await until(page, () => window.__ui.opened.contains(document.activeElement), 600);
        r.named = await page.evaluate(() => !!(window.__ui.opened.getAttribute("aria-label") || document.getElementById(window.__ui.opened.getAttribute("aria-labelledby"))));
        const y = await page.evaluate(() => scrollY);
        await page.mouse.move(4, 450); await page.mouse.wheel({ deltaY: 400 }); await sleep(150);
        r.pageStill = (await page.evaluate(() => scrollY)) === y;
        const edge = (last) => page.evaluate((last) => { const f = window.__ui.focusables(window.__ui.opened); (last ? f.at(-1) : f[0])?.focus(); return f.length; }, last);
        if (await edge(true)) {
            r.tabStays = await stays(page);
            await edge(false);
            await page.keyboard.down("Shift");
            r.shiftTabStays = await stays(page);
            await page.keyboard.up("Shift");
        }
        const parents = (await dialogCount(page)) - 1;
        await page.evaluate(() => window.__ui.focusables(window.__ui.opened)[0]?.focus());
        await page.keyboard.press("Escape");
        r.escape = await until(page, gone);
        if (r.escape) {
            await sleep(100);
            if (parents) r.parentStays = (await dialogCount(page)) === parents;
            // Okno otwarte z pozycji menu: pozycja juz nie istnieje, wiec sprawdzamy tylko, czy fokus nie zginal.
            r.focusBack = item.each ? await page.evaluate(() => document.activeElement !== document.body) : await focusBack(page, trigger);
            // Usterka: Escape zamknal takze okno pod spodem. Dalej sprawdzamy juz na swiezym ekranie.
            if (r.parentStays === false) await enter(page, item);
            r.opensAgain = !(await open(page, item)).error;
        }
        const x = await find(page, CLOSE, 1000).catch(() => null);
        r.closeButton = !!x && (await x.click(), await until(page, gone, 2500));
    },
    async menu(page, item, r, trigger) {
        await page.keyboard.press("ArrowDown"); await sleep(60);
        const first = await activeOption(page);
        r.arrowEnters = (await inside(page)) || typeof first === "string";
        await page.keyboard.press("ArrowDown"); await sleep(60);
        const many = await page.evaluate(() => window.__ui.focusables(window.__ui.opened).length > 1);
        if (many) r.arrowMoves = (await activeOption(page)) !== first;
        await page.keyboard.press("Escape");
        r.escape = await until(page, gone);
        r.focusBack = await focusBack(page, trigger);
        if (!r.escape) return;
        await open(page, item);
        await page.mouse.click(3, 700);
        r.clickOutside = await until(page, gone);
    },
    async combo(page, item, r) {
        const parents = await dialogCount(page);
        await page.keyboard.press("ArrowDown"); await sleep(60);
        const first = await activeOption(page);
        await page.keyboard.press("ArrowDown"); await sleep(60);
        r.arrowMoves = typeof first === "string" && (await activeOption(page)) !== first;
        await page.keyboard.press("Escape");
        r.escape = await until(page, gone);
        r.parentStays = (await dialogCount(page)) === parents;
    },
    async tab(page, item, r, trigger) {
        await page.keyboard.press("ArrowRight"); await sleep(100);
        r.arrowMoves = await trigger.evaluate((el) => document.activeElement !== el && document.activeElement.getAttribute("role") === "tab");
        await close(page, item);
        r.back = await page.evaluate((q) => window.__ui.find(q)?.getAttribute("aria-selected") === "true", item.back);
    },
    async panel(page, item, r) {
        await close(page, item);
        r.back = await until(page, (q) => !window.__ui.find(q), 2500, item.shows);
    },
    async tip(page, item, r, trigger) {
        // Strzalka wskazuje element, ktorego dymek dotyczy; w szerokim elemencie jego srodek.
        r.placed = await trigger.evaluate((el) => {
            const tip = window.__ui.opened, arrow = tip.querySelector('[class*="arrow"]').getBoundingClientRect(), box = el.getBoundingClientRect();
            const side = /^(left|right)/.test(tip.getAttribute("data-popper-placement") || "") ? ["top", "height"] : ["left", "width"];
            const middle = (b) => b[side[0]] + b[side[1]] / 2;
            return Math.abs(middle(arrow) - middle(box)) <= 3;
        });
        await page.keyboard.press("Escape");
        r.escape = await until(page, gone);
    },
};

/** Ten sam komunikat z innym numerem, adresem albo sciezka stosu to ten sam komunikat. */
const normal = ({ kind, text }) => `${kind}: ${text.split(/ at \w+ \(| in \w+ \(/)[0].replace(/https?:\/\/\S+/g, "<adres>").replace(/\d+/g, "#").slice(0, 200)}`;

async function run() {
    const { browser, page } = await session(1280), rows = [];
    for (const item of [...pick(screens), ...pick(windows)]) {
        const r = {}; let error;
        try {
            page.takeLog();
            await enter(page, item);
            // Proba samego testu: strona nie dostaje klawisza Escape, wiec wynik musi byc zly.
            if (flag("break-escape")) await page.evaluate(() => window.addEventListener("keydown", (e) => e.key === "Escape" && e.stopImmediatePropagation(), true));
            if (item.open) {
                const result = await open(page, item);
                r.opens = !result.error;
                if (r.opens) await checks[item.kind](page, item, r, result.trigger);
            } else r.opens = await page.evaluate(() => document.querySelector("#root").innerText.length > 60);
        } catch (e) { error = String(e.message || e).split("\n")[0]; r.opens ??= false; }
        rows.push({ id: item.id, kind: item.kind || "screen", checks: r, error, console: [...new Set(page.takeLog().map(normal))] });
        const bad = Object.keys(r).filter((k) => r[k] === false);
        console.log(`${bad.length || error ? "!" : " "} ${item.id}${bad.length ? "  zle: " + bad.join(", ") : ""}${error ? "  " + error : ""}`);
    }
    await browser.close();
    save(`behaviour.${shardName()}.json`, { ...(await buildInfo()), rows });
    const baseline = flag("baseline") && new Map(loadAll(flag("baseline"), "behaviour").map((x) => [x.id, x]));
    const problems = rows.flatMap((x) => {
        const old = baseline && baseline.get(x.id), list = [];
        if (!x.checks.opens) list.push("nie otwiera sie");
        for (const [k, v] of Object.entries(x.checks)) if (v === false && k !== "opens" && (flag("strict") || (old && (old.checks[k] ?? true)))) list.push(k);
        if (old) list.push(...x.console.filter((c) => !old.console.includes(c)).map((c) => "nowy komunikat: " + c));
        return list.length ? [`${x.id}: ${list.join("; ")}`] : [];
    });
    console.log(`\n${rows.length} pozycji, ${problems.length} z problemem${baseline ? " wzgledem stanu przed" : ""}\n${problems.join("\n")}`);
    if (problems.length) process.exitCode = 1;
}
fanOut(__filename).then((sent) => sent || run()).catch((e) => { console.error(e); process.exit(2); });
