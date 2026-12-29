// Wspolne dla testow: przegladarka, straznik ruchu, logowanie, funkcje strony (role ARIA i nazwy, bez klas CSS), podzial na czesci.
const fs = require("fs"), os = require("os"), path = require("path"), { spawn } = require("child_process");
const puppeteer = require("puppeteer");
const { screens } = require("./windows");

const args = process.argv.slice(2);
const flag = (name, fallback) => {
    const hit = args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
    return hit === undefined ? fallback : hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
};

const SERVED = flag("url", "http://localhost:9010/docs/");
// Front wybiera API po slowie "localhost" w adresie strony; pod kazdym innym hostem laczy sie z PRODUKCJA.
if (!/^http:\/\/localhost:\d+\//.test(SERVED)) throw new Error("--url musi zaczynac sie od http://localhost:<port>/");
// API przyjmuje strone tylko z portow 9000 i 9010. Paczke z innego portu przegladarka testowa widzi pod adresem :9000.
const PORT = new URL(SERVED).port, BASE = ["9000", "9010"].includes(PORT) ? SERVED : SERVED.replace(/:\d+/, ":9000");
const API = "http://localhost:3000";
const OUT = path.resolve(String(flag("out", process.env.PS_UI_OUT || "")));
const REPO = path.resolve(__dirname, "../..");
function needOut() {
    if (!flag("out", process.env.PS_UI_OUT)) throw new Error("Podaj --out=<katalog poza repo>: zrzuty zawieraja dane klientow");
    if ((OUT + path.sep).toLowerCase().startsWith(REPO.toLowerCase() + path.sep)) throw new Error("--out nie moze lezec w repo");
    fs.mkdirSync(OUT, { recursive: true });
    return OUT;
}

/** Numery rekordow z pliku poza repo (README, "Dane testowe"). */
function records() {
    const file = flag("records", process.env.PS_UI_RECORDS);
    if (!file) throw new Error("Podaj --records=<plik json poza repo> z numerami rekordow testowych");
    return JSON.parse(fs.readFileSync(file, "utf8"));
}

// Jedyne POST-y, ktore wolno wyslac: serwer pod nimi tylko czyta (PS-nodeJS, agentRouteTable.ts, oznaczenie 'odczyt'). Kazdy inny POST, PUT, PATCH i DELETE jest przerywany.
const READ_POSTS = new RegExp("^/(" + [
    "admin/(absenceTypes|cars|softwareLicenses|staffMembers)", "bank-transfers", "cases", "caseListSheetFolder", "caseTypes", "cities", "contractMeetingNotes",
    "contractRanges", "contractTypes", "contracts", "contractsLetters", "contractsSettlementData", "contractsWithChildren", "correspondence/status",
    "correspondenceFeed", "correspondenceMessages", "cost-invoices", "documentTemplates", "entities", "getEmailDetails", "invoice/nextNumber", "invoiceItems",
    "invoiceSeries/preview", "invoices", "letters/incoming-number-check", "letters/signatureSummary", "mailDispatches", "mailInvitations", "mailsToCheck",
    "meetingArrangements", "meetings", "milestone-consolidations/(history-resolution|work-targets)", "milestoneDates", "milestoneTemplates", "milestoneTypes",
    "milestones", "offerBonds", "offers", "offersLetters", "persons", "projects", "roles", "scrumboard/contractStatuses", "securities", "tasks", "v2/access-overview/preview",
    "v2/persons/\\d+/(profile/(educations|experiences|skills)|experience-updates)/search", "v2/skills/search",
].join("|") + ")/?$");

// Szum samego testu (zablokowany internet, zegar) i stale komunikaty bibliotek; nie sa wada ekranu.
const NOISE = /ERR_BLOCKED_BY_CLIENT|apple-mobile-web-app-capable|React Router Future Flag|raportu błędu klienta|Download the React DevTools/;
// Przyciski, ktore cos wykonuja. Test ich nie klika, nawet gdyby ktos dopisal je do spisu. Wyjatek: spis podaje w `asksFirst`
// dokladna nazwe przycisku, ktory tylko otwiera okno z pytaniem (zapis i tak przerywa straznik ruchu).
const ACTIONS = /^(zatwierdź|zapisz|usuń|wyślij|synchronizuj|potwierdź|ustaw jako|generuj|kopiuj|przejrzane|zmień hasło|importuj$|tak\b|ok$|icon:(trash|file-pdf))/i;

const NOW = "2026-12-28T10:00:00+01:00";
const VIEWPORTS = { 1280: { width: 1280, height: 900 }, 390: { width: 390, height: 844 } };

async function launch(...more) {
    return puppeteer.launch({ headless: true, protocolTimeout: 60000, args: ["--no-sandbox", "--force-color-profile=srgb", "--font-render-hinting=none",
        ...(BASE === SERVED ? [] : [`--host-resolver-rules=MAP localhost:9000 127.0.0.1:${PORT}`]), ...more] });
}

/** Karta ze straznikiem. page.log zbiera bledy konsoli i zablokowane zapisy od ostatniego page.takeLog(). */
async function newPage(browser, width = 1280) {
    const page = await browser.newPage();
    await page.setViewport(VIEWPORTS[width]);
    await page.emulateTimezone("Europe/Warsaw");
    const cdp = await page.createCDPSession();
    await cdp.send("Network.enable");
    await cdp.send("Network.setBypassServiceWorker", { bypass: true });
    await page.evaluateOnNewDocument(pageFunctions, NOW);
    page.log = [];
    page.takeLog = () => page.log.splice(0);
    const note = (kind, text) => NOISE.test(text) || page.log.push({ kind, text: text.replace(/\s+/g, " ").slice(0, 400) });
    page.on("console", (m) => {
        if (["error", "warn", "warning"].includes(m.type())) note(m.type() === "error" ? "error" : "warning", m.text());
    });
    page.on("pageerror", (e) => note("pageerror", String(e.message || e)));
    page.on("dialog", (d) => { note("native-dialog", d.type()); d[d.type() === "beforeunload" ? "accept" : "dismiss"]().catch(() => {}); });
    await page.setRequestInterception(true);
    page.on("request", (req) => {
        const url = req.url(), method = req.method();
        if (/^(data|blob|about):/.test(url)) return req.continue();
        const u = new URL(url), api = u.origin === API, page0 = u.origin === new URL(BASE).origin;
        if (page.loggingIn && api && method === "POST" && u.pathname === "/login") {
            const body = { ...JSON.parse(req.postData() || "{}"), mock_person_id: page.loggingIn };
            return req.continue({ postData: JSON.stringify(body), headers: { ...req.headers(), "content-type": "application/json" } });
        }
        if (page.loggingIn && api && method === "POST" && u.pathname === "/v2/privacy/system/acknowledgements") return req.continue();
        const reads = ["GET", "HEAD", "OPTIONS"].includes(method) || (method === "POST" && READ_POSTS.test(u.pathname));
        if ((api && reads) || (page0 && method === "GET")) return req.continue();
        // Zapis do API i kazdy adres poza tym komputerem.
        if (api) note("blocked-write", `${method} ${u.pathname}`);
        return req.abort("blockedbyclient");
    });
    return page;
}

/** Logowanie testowe serwera (ENABLE_DEV_LOGIN) jako osoba z pliku rekordow. Ciasteczko obowiazuje w calej przegladarce. */
async function login(page, personId) {
    page.loggingIn = personId;
    await page.goto(BASE, { waitUntil: "networkidle0", timeout: 90000 });
    const inside = () => !!document.querySelector("nav") && !document.querySelector("#privacy-acknowledgement");
    if (!(await page.evaluate(inside))) {
        await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Mock Login"))?.click());
        await page.waitForFunction(() => document.querySelector("nav") || document.querySelector("#privacy-acknowledgement"), { timeout: 60000 });
        if (await page.$("#privacy-acknowledgement")) {
            await page.click("#privacy-acknowledgement");
            await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Przejdź dalej")).click());
        }
        await page.waitForFunction(inside, { timeout: 60000 });
    }
    await page.waitForNetworkIdle({ idleTime: 600, timeout: 60000 }).catch(() => {});
    page.loggingIn = 0;
    page.takeLog();
}

/** Nowa, zalogowana przegladarka z jedna karta. */
async function session(width, ...browserArgs) {
    const browser = await launch(...browserArgs), page = await newPage(browser, width);
    await login(page, records().personId);
    return { browser, page };
}

/** Funkcje dzialajace w stronie jako window.__ui. Zadnych klas CSS: role, nazwy dostepne, tekst, atrybuty aria. */
function pageFunctions(now) {
    // Zegar rusza od stalej chwili, zeby "dzis" i domyslne zakresy dat byly takie same przed i po.
    const Real = Date, start = Real.now(), base = Real.parse(now), at = () => base + (Real.now() - start);
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(at()); } static now() { return at(); } };
    // Pod adresem localhost front wlacza StrictMode (podwojne rysowanie i podwojne efekty), ktorego uzytkownicy nie maja.
    // Test ma mierzyc to, co widza oni, wiec StrictMode dziala tu jak zwykly Fragment.
    const symbolFor = Symbol.for;
    Symbol.for = (key) => symbolFor(key === "react.strict_mode" ? "react.fragment" : key);
    // Filtry i zaznaczenia z poprzedniego ekranu nie moga wplywac na nastepny.
    try { for (const key of Object.keys(sessionStorage)) if (key !== "Current User") sessionStorage.removeItem(key); } catch { /* about:blank nie ma pamieci */ }
    // Stale "losowe" wartosci (porady, kolejnosc kart), zeby dwa przebiegi daly ten sam obraz.
    let seed = 1;
    Math.random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
    // Licznik trwajacych zapytan: "pelne dane" = brak zapytan i spokojny DOM.
    const net = { pending: 0, last: 0 };
    const nativeFetch = window.fetch;
    window.fetch = function (...a) {
        net.pending++;
        const done = () => { net.pending--; net.last = performance.now(); };
        const p = nativeFetch.apply(this, a);
        p.then(done, done);
        return p;
    };
    const clean = (t) => (t || "").replace(/\s+/g, " ").trim();
    const visible = (el) => {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && el.checkVisibility({ visibilityProperty: true });
    };
    const name = (el) => {
        const by = el.getAttribute("aria-labelledby");
        const label = el.getAttribute("aria-label") || (by && by.split(/\s+/).map((id) => document.getElementById(id)?.textContent).join(" "));
        const icon = el.querySelector?.("svg[data-icon]")?.getAttribute("data-icon");
        return clean(label) || clean(el.innerText) || clean(el.getAttribute("title")) || (icon ? `icon:${icon}` : "");
    };
    const opacity = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
    const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"]),summary';
    const focusables = (root) => [...root.querySelectorAll(FOCUSABLE)].filter(visible);
    const dialogs = () => [...document.querySelectorAll('[role="dialog"],[role="alertdialog"],dialog[open]')].filter(visible);
    /** Panel menu przypiety do przycisku: aria-controls, aria-labelledby albo rola menu/listbox obok przycisku. */
    const menuOf = (button) => {
        if (!button?.isConnected) return null;
        const controls = button.getAttribute("aria-controls");
        const all = [controls && document.getElementById(controls), button.id && document.querySelector(`[aria-labelledby="${CSS.escape(button.id)}"]`),
            button.parentElement?.querySelector('[role="menu"],[role="listbox"]'), ...document.querySelectorAll('[role="menu"],[role="listbox"]')];
        return all.find((el) => el && el !== button && visible(el)) || null;
    };
    const animated = (el) => document.getAnimations().some((a) => {
        const t = a.effect?.target, timing = a.effect?.getComputedTiming?.();
        return a.playState === "running" && t && timing?.iterations !== Infinity && (t.contains(el) || el.contains(t));
    });
    /** Okno jest uzywalne: pelna nieprzezroczystosc, bez animacji, a jego element przyjmuje klikniecie. */
    const usable = (el, among) => {
        if (el.getAttribute("role") === "tooltip") return !animated(el); // dymek jest tylko do czytania i bywa polprzezroczysty
        const target = (among ?? focusables(el)).find((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight && r.left >= 0 && r.left < innerWidth; }) || (among ? null : el);
        if (!target) return false; // zadnego z oczekiwanych pol nie widac
        // Sam przycisk moze byc z zalozenia przygaszony (krzyzyk zamykania), wiec liczy sie to, w czym lezy.
        if (opacity(target === el ? el : target.parentElement) < 0.999 || animated(el)) return false;
        const r = target.getBoundingClientRect();
        const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
        return !!hit && (el.contains(hit) || hit.contains(target));
    };
    /** Pole albo dzialanie, dla ktorego otwarto okno. Zamkniecie sie nie liczy, a w formularzu przyciski stopki sa przed polami, wiec liczy sie dopiero pole. */
    const CLOSING = /^(Close|Zamknij|Anuluj|Zamknij okno|Zamknij panel)$/;
    const purpose = (el) => {
        const all = focusables(el).filter((x) => !x.closest("[aria-hidden=true]") && !CLOSING.test(name(x))), fields = all.filter((x) => x.matches("input,select,textarea"));
        return fields.length || el.querySelector("form") ? fields : all;
    };
    /** Okno czeka na serwer: mowi o tym tekstem albo krecacym sie kolkiem (animacja bez konca). */
    const LOADING = /Ładuję|Ładowanie|Wczytuję|Wczytywanie|Pobieranie|Sprawdzam|Przygotowuję/;
    const waiting = (el) => LOADING.test(el.innerText) || [...el.querySelectorAll("[aria-label]")].some((x) => LOADING.test(x.getAttribute("aria-label")) && visible(x))
        || document.getAnimations().some((a) => a.effect?.getComputedTiming?.().iterations === Infinity && el.contains(a.effect.target) && visible(a.effect.target));
    const settled = (ms) => net.pending === 0 && performance.now() - Math.max(net.last, ui.mutated || 0) > ms;
    const ui = window.__ui = { net, clean, visible, name, opacity, focusables, dialogs, menuOf, usable, settled, mutated: 0 };
    // Dymek "Dobra rada" pojawia sie losowo i co 50 ms zmienia DOM: test go chowa i nie liczy.
    let tip = null;
    new MutationObserver((list) => {
        if (!tip?.isConnected) {
            tip = [...document.body?.children || []].find((el) => el.id !== "root" && !el.matches('[role="dialog"]') && el.textContent.startsWith("Dobra rada"));
            if (tip) tip.style.display = "none";
        }
        if (list.some((m) => !tip?.contains(m.target))) ui.mutated = performance.now();
    }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    const topDialog = () => dialogs().at(-1) || null;
    ui.topDialog = topDialog;
    /** Korzenie wierszy listy i naglowkow sekcji: po wlasciwosciach komponentu (dataObject + onRowClick, sectionNode + isEditing), bo nie maja roli. */
    const rendered = (match) => [...document.querySelectorAll("#root *")].filter((el) => {
        const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
        for (let f = el[key]?.return; f && typeof f.type !== "string"; f = f.return) if (f.memoizedProps && match(f.memoizedProps)) return true;
        return false;
    });
    /** Element z wlasna obsluga klikniecia, ktory otacza ikone (stare ikony to span bez roli wewnatrz klikalnego naglowka). */
    const clickable = (el) => {
        for (let e = el; e; e = e.parentElement) if (e.matches("button,a") || e[Object.keys(e).find((k) => k.startsWith("__reactProps$"))]?.onClick) return e;
        return el.parentElement;
    };
    ui.rows = () => rendered((p) => p.dataObject && p.onRowClick);
    ui.sections = (level) => rendered((p) => p.sectionNode?.level === level && "isEditing" in p);
    /**
     * Szuka widocznego elementu: {role?, name?, icon?, css?, in?, nth?} albo {row: n, has?: tekst w wierszu} / {section: poziom, nth?}.
     * name: tekst rowny albo "/wzorzec/"; icon: nazwa ikony Font Awesome, zwraca klikalny element, ktory ja otacza.
     */
    ui.find = (q) => {
        if (q.row !== undefined) return ui.rows().filter((el) => visible(el) && (!q.has || el.innerText.includes(q.has))).at(q.row) || null;
        if (q.section !== undefined) return ui.sections(q.section).filter(visible).at(q.nth || 0) || null;
        const same = (value, want) => (want.startsWith("/") ? new RegExp(want.slice(1, want.lastIndexOf("/")), want.slice(want.lastIndexOf("/") + 1)).test(value) : value === want);
        const roles = { button: 'button,[role="button"],a,summary', tab: '[role="tab"]', link: "a", input: "input,textarea,select", checkbox: 'input[type="checkbox"],[role="switch"]', option: '[role="option"]', menuitem: '[role="menuitem"],a,button', heading: "h1,h2,h3,h4,h5,h6" };
        let scope = document;
        if (q.in === "dialog") scope = topDialog();
        else if (q.in === "nav") scope = document.querySelector("nav");
        else if (q.in) scope = ui.find(q.in);
        if (!scope) return null;
        if (q.icon) {
            const icons = [...scope.querySelectorAll(`svg[data-icon="${q.icon}"]`)].filter(visible).map(clickable);
            return icons.at(q.nth || 0) || null;
        }
        const hits = [...scope.querySelectorAll(q.css || roles[q.role || "button"])].filter((el) => visible(el)
            && (q.name === undefined || same(name(el), q.name) || same(clean(el.innerText), q.name) || same(clean(el.getAttribute("title")), q.name)));
        return hits.at(q.nth || 0) || null;
    };
    /** Panel obok listy spis rozpoznaje po jego przycisku zamykania; liczy sie cala jego tresc. */
    const scopeOf = (el) => (CLOSING.test(name(el)) && el.closest('[aria-labelledby],aside,section')) || el;
    /** Co ma sie pojawic po kliknieciu: okno, menu, podpowiedzi, dymek, zawartosc zakladki albo element `shows`. */
    const targetOf = (kind, trigger, shows) => {
        if (kind === "dialog") { const before = new Set(dialogs()); return () => dialogs().find((d) => !before.has(d)); }
        if (kind === "menu" || kind === "combo") return () => menuOf(trigger);
        if (kind === "tip") return () => [...document.querySelectorAll('[role="tooltip"]')].find(visible);
        if (kind === "tab") return () => trigger.getAttribute("aria-selected") === "true" && (document.getElementById(trigger.getAttribute("aria-controls")) || trigger);
        if (kind === "screen") { const home = ui.find({ css: "#root div", name: "Moje Dane" }); return () => !visible(home) && (shows ? ui.find(shows) : document.getElementById("root")); }
        const old = ui.find(shows);
        return () => { const el = ui.find(shows); return el !== old && el; };
    };
    /**
     * Mierzy od zdarzenia klikniecia do klatki, w ktorej cel jest narysowany i uzywalny (open), i do pelnych danych (data). Wynik: ui.result.
     * Okno i panel sa uzywalne z pierwszym polem albo dzialaniem poza zamykaniem (field). Dwa wyjatki: okno, ktore pokazuje „Ładuję…”,
     * liczy sie od stanu ladowania (waits: true), a okno bez pol i dzialan od chwili, gdy da sie je zamknac.
     * Okno z formularzem albo dzialaniami, w ktorym zadne nie stalo sie dostepne, to blad, a nie szybkie otwarcie pustej ramki.
     */
    ui.armOpen = (kind, trigger, shows, timeout = 8000) => {
        const target = targetOf(kind, trigger, shows);
        ui.opened = null;
        ui.result = new Promise((resolve) => {
            let t0, open, field, waits = false;
            const strict = kind === "dialog" || kind === "panel";
            document.addEventListener("click", (e) => { t0 = e.timeStamp; }, { capture: true, once: true });
            const giveUp = performance.now() + timeout;
            // Wiadomosc wyslana w klatce wraca zaraz po jej narysowaniu.
            const painted = (fn) => { const c = new MessageChannel(); c.port1.onmessage = fn; c.port2.postMessage(0); };
            const tick = () => {
                const result = (data) => {
                    const scope = strict && field === undefined && ui.opened?.isConnected && scopeOf(ui.opened);
                    if (scope && (scope.querySelector("form") || purpose(scope).length)) return { error: "okno bez dostępnego pola albo działania" };
                    return { open: waits ? open : field ?? open, field, waits, data };
                };
                if (performance.now() > giveUp) return resolve(open === undefined ? { error: "nie otwarto" } : result(null));
                const el = t0 !== undefined && (open === undefined || (strict && field === undefined)) && target();
                // Ekran bez znaku rozpoznawczego: wystarczy, ze zastapil pulpit (caly #root zawiera tez animowane odnosniki menu).
                if (el && ((kind === "screen" && !shows) || usable(el))) {
                    const scope = strict && scopeOf(el), among = strict ? purpose(scope) : [], loads = strict && !among.some((x) => x.matches("input,select,textarea")) && waiting(scope);
                    const ready = among.length > 0 && !loads && usable(scope, among);
                    if (open === undefined) { ui.opened = el; waits = loads; }
                    painted(() => { const now = performance.now() - t0; open ??= now; if (ready) field ??= now; });
                }
                if (open !== undefined && settled(150)) return resolve(result(Math.max(field ?? open, net.last - t0, ui.mutated - t0)));
                requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        });
    };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Dane dojechaly: brak zapytan i zmian w DOM przez chwile. */
const settle = (page, ms = 400, timeout = 45000) =>
    page.waitForFunction((q) => window.__ui?.settled(q), { timeout, polling: 100 }, ms);
/** Uchwyt do elementu z opisu; czeka, az sie pojawi. */
async function find(page, query, timeout = 15000) {
    try {
        const h = await page.waitForFunction((q) => window.__ui.find(q), { timeout, polling: 50 }, query);
        return h.asElement();
    } catch { throw new Error("brak elementu " + JSON.stringify(query)); }
}
async function click(page, query, timeout) {
    // Widok listy: na komputerze przycisk, na telefonie pozycja pola wyboru.
    if (query.view) {
        if (page.viewport().width < 992) return page.evaluate((view) => {
            const same = view.startsWith("/") ? (t) => new RegExp(view.slice(1, -1)).test(t) : (t) => t === view;
            const select = [...document.querySelectorAll("select")].filter(window.__ui.visible).find((s) => [...s.options].some((o) => same(o.text)));
            select.value = [...select.options].find((o) => same(o.text)).value;
            select.dispatchEvent(new Event("change", { bubbles: true }));
        }, query.view);
        query = { name: query.view };
    }
    const h = await find(page, query, timeout);
    const label = await h.evaluate((el) => window.__ui.name(el));
    if (query.row === undefined && query.section === undefined && ACTIONS.test(label) && label !== query.asksFirst) throw new Error("test nie klika przyciskow, ktore cos wykonuja: " + label);
    await h.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
    // Wiersz i sekcja: klikniecie samego wiersza, nie przycisku, ktory akurat lezy na jego srodku.
    if (query.row !== undefined || query.section !== undefined) await h.evaluate((el) => (el.querySelector('button[aria-pressed]') || el).click());
    else await h.click();
    return h;
}

/** Wejscie na swiezo wczytany ekran pozycji spisu i jej kroki przygotowawcze. */
async function enter(page, item) {
    const screen = item.screen ? screens.find((s) => s.id === item.screen) : item;
    if (!screen) throw new Error("nieznany ekran " + item.screen);
    const url = BASE + screen.hash.replace(/\{(\w+)\}/g, (_, key) => records()[key]);
    const go = async () => { await page.goto("about:blank"); await page.goto(url, { waitUntil: "load", timeout: 30000 }); };
    await go().catch(go); // przegladarka potrafi raz nie dokonczyc wczytywania przy duzym obciazeniu komputera
    if (screen.mark) await find(page, screen.mark, 20000);
    await settle(page).catch(() => {});
    if (page.viewport().width < 992 && item.open?.in === "nav") await click(page, { css: "nav button[aria-controls]" });
    for (const step of item.steps || []) { await click(page, step); await settle(page, 300).catch(() => {}); }
}
/** Otwiera okno pozycji; zwraca {open, data} w ms albo {error}. */
async function open(page, item) {
    for (const step of item.each || []) await click(page, step);
    const trigger = await find(page, item.open);
    await trigger.evaluate((el, kind, shows) => window.__ui.armOpen(kind, el, shows), item.kind, item.shows);
    await click(page, item.open);
    const result = await page.evaluate(() => window.__ui.result);
    return { ...result, trigger };
}
const dialogCount = (page) => page.evaluate(() => window.__ui.dialogs().length);
/** Czeka, az warunek w stronie bedzie prawdziwy; false zamiast wyjatku. */
const until = (page, fn, timeout = 1500, ...a) => page.waitForFunction(fn, { timeout, polling: "raf" }, ...a).then(() => true, () => false);
const CLOSE = { name: "/^(Close|Zamknij|Anuluj|Zamknij okno|Zamknij panel)$/", in: "dialog" };
/** Zamyka to, co otworzyl open(), i wraca do stanu sprzed otwarcia. */
async function close(page, item) {
    const gone = () => !window.__ui.visible(window.__ui.opened);
    if (item.back) {
        await click(page, item.back);
        if (item.shows) await until(page, (q) => !window.__ui.find(q), 3000, item.shows);
    } else if (item.kind === "combo") await page.keyboard.press("Tab");
    // Szuflade nad oknem zamykamy przyciskiem: Escape potrafi zamknac takze okno pod nia (sprawdza to behaviour.js).
    else if (item.kind === "dialog" && (await dialogCount(page)) > 1) await click(page, CLOSE);
    else {
        await page.keyboard.press("Escape");
        if (!(await until(page, gone))) await click(page, item.kind === "dialog" ? CLOSE : item.open);
    }
    if (!item.back) await until(page, gone, 3000);
    await settle(page, 150, 15000).catch(() => {});
}

/** Pozycje pasujace do --only=<regex> i --shard=<i>/<n>. */
function pick(list) {
    const only = flag("only") && new RegExp(flag("only")), skip = flag("skip") && new RegExp(flag("skip"));
    const chosen = list.filter((x) => (!only || only.test(x.id)) && !(skip && skip.test(x.id)));
    const [i, n] = String(flag("shard", "1/1")).split("/").map(Number);
    // Bloki po ekranie, nie po oknie: jedna czesc nie laduje tych samych ekranow co druga.
    const groups = [...new Set(chosen.map((x) => x.screen || x.id))].filter((_, k) => k % n === i - 1);
    return chosen.filter((x) => groups.includes(x.screen || x.id));
}
/** Nazwa pliku wyniku: czesc i filtr, zeby powtorka jednego okna nie nadpisala calosci. */
const shardName = () => String(flag("shard", "1/1")).replace("/", "of") + (flag("only") ? "-" + flag("only").replace(/\W+/g, "_") : "");
/** --jobs=N: uruchamia ten sam skrypt N razy jako czesci 1/N..N/N. Zwraca true, gdy praca poszla do procesow potomnych. */
async function fanOut(script) {
    const n = Number(flag("jobs", 1));
    if (n < 2) return false;
    const codes = await Promise.all(Array.from({ length: n }, (_, i) => new Promise((done) =>
        spawn(process.execPath, [script, ...args.filter((a) => !a.startsWith("--jobs")), `--shard=${i + 1}/${n}`], { stdio: "inherit" }).on("exit", done))));
    process.exitCode = Math.max(...codes);
    return true;
}
const save = (file, data) => fs.writeFileSync(path.join(needOut(), file), JSON.stringify(data, null, 1));
/** Laczy wyniki wszystkich czesci; pozycja powtorzona pozniej zastepuje wczesniejsza. */
function loadAll(dir, prefix) {
    const files = fs.readdirSync(dir).filter((f) => f.startsWith(prefix + ".") && f.endsWith(".json")).map((f) => path.join(dir, f));
    if (!files.length) throw new Error("brak wynikow " + prefix + " w " + dir);
    files.sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs);
    return [...new Map(files.flatMap((f) => JSON.parse(fs.readFileSync(f, "utf8")).rows).map((r) => [r.file || r.id, r])).values()];
}

/** Zajetosc procesora calego komputera w procentach od poprzedniego wywolania. */
let cpuBefore = os.cpus();
function cpuLoad() {
    const now = os.cpus(), sum = (list, f) => list.reduce((s, c) => s + f(c.times), 0), all = (t) => t.user + t.nice + t.sys + t.idle + t.irq;
    const total = sum(now, all) - sum(cpuBefore, all), idle = sum(now, (t) => t.idle) - sum(cpuBefore, (t) => t.idle);
    cpuBefore = now;
    return total ? Math.round(100 * (1 - idle / total)) : 0;
}
async function buildInfo() {
    const text = async (f) => { const r = await fetch(new URL(f, SERVED)); return r.ok ? r.text() : null; };
    return { url: SERVED, commit: (await text("build-commit.txt"))?.trim() ?? null, at: new Date().toISOString() };
}

module.exports = { BASE, API, VIEWPORTS, args, flag, needOut, records, launch, newPage, login, session, sleep, settle, find, click, enter, open, close, until, dialogCount, CLOSE, pick, shardName, fanOut, save, loadAll, cpuLoad, buildInfo };
