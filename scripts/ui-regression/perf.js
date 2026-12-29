// Czas otwierania okien i ekranow. Zawsze jeden proces naraz i bez innych obciazen: rownolegla praca zawyza wynik.
//   node scripts/ui-regression/perf.js --out=<katalog> [--url=] [--runs=10] [--limit=50] [--only=] [--shard=i/n] [--delay=ms] [--no-motion]
// Liczy od zdarzenia klikniecia do klatki z narysowanym, nieprzezroczystym oknem, w ktorym mozna juz uzyc pierwszego pola albo dzialania ("okno"), oraz do konca zapytan i zmian ("dane").
// Okno, ktore pokazuje „Ładuję…”, liczy sie od tego stanu i ma dopisek "czeka na dane"; czas do pierwszego pola jest w kolumnie "pole".
// Pierwsze otwarcie jest osobno. Kod wyjscia 1: mediana albo 9 z 10 otwarc powyzej progu, albo okno sie nie otwiera.
// --delay: sztuczne opoznienie glownego watku po kliknieciu, do sprawdzenia, ze test wykrywa wolne okno.
// --no-motion: bez animacji CSS; pokazuje, ile zajmuje samo rysowanie okna.
const fs = require("fs"), os = require("os"), path = require("path");
const { flag, records, session, settle, click, enter, open, close, pick, shardName, save, cpuLoad, buildInfo } = require("./lib");
const { screens, windows } = require("./windows");

const RUNS = Number(flag("runs", 10)), LIMIT = Number(flag("limit", 50)), DELAY = Number(flag("delay", 0));
const LOCK = path.join(os.tmpdir(), "ps-ui-perf.lock");
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
if (fs.existsSync(LOCK) && alive(Number(fs.readFileSync(LOCK, "utf8")))) { console.error("Inny pomiar czasu juz trwa; dwa naraz zawyzaja wynik."); process.exit(2); }
fs.writeFileSync(LOCK, String(process.pid));
process.on("exit", () => fs.rmSync(LOCK, { force: true }));

/** n-ty co do wielkosci z posortowanych: 9 z 10 otwarc miesci sie w tej wartosci. */
const quantile = (list, q) => { const s = [...list].sort((a, b) => a - b); return s[Math.max(0, Math.ceil(s.length * q) - 1)]; };
const round = (x) => (x == null ? null : Math.round(x * 10) / 10);

const HOME = screens[0];
/** Ekran jako "okno": klikniecie pozycji menu (albo podstawionego odnosnika, gdy ekranu nie ma w menu), cel = znak rozpoznawczy ekranu. */
async function menuLinks(page) {
    const links = new Map();
    for (const name of ["Kontrakty", "Oferty", "Faktury", "Kontakty", "Biuro"]) {
        const menu = { in: "nav", role: "button", name };
        await click(page, menu);
        for (const hash of await page.evaluate(() => [...document.querySelectorAll('nav a[href*="#/"]')].filter(window.__ui.visible).map((a) => a.hash))) if (!links.has(hash)) links.set(hash, menu);
        await page.keyboard.press("Escape");
    }
    return links;
}
function asWindow(screen, links) {
    const hash = screen.hash.replace(/\{(\w+)\}/g, (_, key) => records()[key]), menu = links.get(hash);
    return { id: screen.id, screen: HOME.id, kind: "screen", hash, inMenu: !!menu, each: menu ? [menu] : [], open: { css: `a[href$="${hash}"]` }, shows: screen.mark };
}

/** Kolejne okna tego samego ekranu mierzymy bez ponownego wczytywania strony. Po bledzie i przy zakladkach zawsze od nowa: otwarta zakladka zostawia ekran w innym stanie i spowalnia nastepne. */
let ready = null;
async function prepare(page, item) {
    const place = JSON.stringify([item.screen, item.steps]);
    if (ready === place) { ready = null; return place; }
    ready = null;
    await enter(page, item);
    if (DELAY) await page.evaluate((ms) => document.addEventListener("click", () => { const end = performance.now() + ms; while (performance.now() < end); }, true), DELAY);
    if (flag("no-motion")) await page.addStyleTag({ content: "*,*::before,*::after{animation:none!important;transition:none!important}" });
    return place;
}

async function measure(page, item) {
    const place = await prepare(page, item), list = [];
    for (let i = 0; i <= RUNS; i++) {
        if (item.kind === "screen" && !item.inMenu) await page.evaluate((hash) => {
            const a = document.getElementById("ui-test-link") || document.body.appendChild(Object.assign(document.createElement("a"), { id: "ui-test-link", textContent: "test" }));
            a.href = hash; a.style.cssText = "position:fixed;left:0;top:200px;z-index:9999";
        }, item.hash);
        const r = await open(page, item);
        if (r.error) throw new Error(r.error);
        list.push(r);
        if (item.kind === "screen") { await page.evaluate(() => { location.hash = "#/"; }); await settle(page, 200, 20000).catch(() => {}); }
        else await close(page, item);
    }
    ready = ["tab", "panel"].includes(item.kind) ? null : place;
    const [first, ...rest] = list, opens = rest.map((r) => r.open), data = rest.map((r) => r.data).filter((x) => x != null);
    const fields = rest.map((r) => r.field).filter((x) => x != null);
    return { first: round(first.open), median: round(quantile(opens, 0.5)), p90: round(quantile(opens, 0.9)), waits: list.some((r) => r.waits), firstField: round(first.field), field: round(quantile(fields, 0.5)), firstData: round(first.data), data: round(quantile(data, 0.5)), all: opens.map(round) };
}

(async () => {
    // Bez --disable-gpu przegladarka bez okna co kilka zmian adresu wstrzymuje rysowanie na 400-490 ms (strona w tym czasie nic nie robi).
    const { browser, page } = await session(1280, "--disable-gpu"), rows = [];
    await enter(page, HOME);
    const links = await menuLinks(page);
    cpuLoad();
    for (const item of [...pick(windows).filter((w) => w.perf !== false), ...pick(screens).filter((s) => s !== HOME).map((s) => asWindow(s, links))]) {
        let row;
        try { row = await measure(page, item); } catch (e) { row = { error: String(e.message || e).split("\n")[0] }; }
        row = { id: item.id, kind: item.kind, ...row, cpu: cpuLoad() };
        rows.push(row);
        console.log(row.error ? `! ${row.id}  ${row.error}` : `${row.median > LIMIT || row.p90 > LIMIT ? "!" : " "} ${row.id}  ${row.median} / ${row.p90} ms, pierwsze ${row.first}, pole ${row.field ?? "-"}, dane ${row.data}, procesor ${row.cpu} %${row.waits ? ", czeka na dane" : ""}`);
    }
    await browser.close();
    rows.sort((a, b) => (b.p90 ?? Infinity) - (a.p90 ?? Infinity));
    save(`perf.${shardName()}.json`, { ...(await buildInfo()), runs: RUNS, limit: LIMIT, delay: DELAY, rows });
    const slow = rows.filter((r) => r.error || r.median > LIMIT || r.p90 > LIMIT), cell = (x, n = 9) => String(x ?? "-").padStart(n);
    console.log(`\n${"od najwolniejszych".padEnd(48)}  mediana    9 z 10 pierwsze     pole     dane`);
    for (const r of rows) console.log(r.error ? `${r.id.padEnd(48)}  ${r.error}` : r.id.padEnd(48) + cell(r.median) + cell(r.p90) + cell(r.first) + cell(r.field) + cell(r.data) + (r.waits ? "  czeka na dane" : ""));
    console.log(`\n${rows.length} pozycji, ${slow.length} powyzej ${LIMIT} ms (mediana albo 9 z 10)`);
    console.log(`pierwsze otwarcie powyzej ${LIMIT} ms: ${rows.filter((r) => r.first > LIMIT).length} pozycji (informacyjnie)`);
    if (slow.length) process.exitCode = 1;
})().catch((e) => { console.error(e); process.exit(2); });
