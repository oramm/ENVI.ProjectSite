// Zrzuty wszystkich ekranow i otwartych okien w 1280 i 390 px.
//   node scripts/ui-regression/capture.js --out=<katalog poza repo> [--url=] [--width=1280] [--only=] [--jobs=4]
// Zrzuty zawieraja dane klientow: nigdy nie zapisuj ich w repo.
const path = require("path");
const { VIEWPORTS, flag, needOut, session, settle, enter, open, pick, shardName, fanOut, save, buildInfo } = require("./lib");
const { screens, windows } = require("./windows");

const MAX_HEIGHT = 4000;
const widths = flag("width") ? [Number(flag("width"))] : [1280, 390];
// Migajacy kursor i animacje dawalyby losowe roznice.
const STILL = "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}";

async function run() {
    const out = needOut(), rows = [];
    for (const width of widths) {
        const { browser, page } = await session(width);
        for (const item of [...pick(screens), ...pick(windows)]) {
            const file = `${item.id.replace("/", "__")}.${width}.png`;
            let error;
            try {
                await page.setViewport(VIEWPORTS[width]);
                await enter(page, item);
                if (item.open) { const r = await open(page, item); if (r.error) throw new Error(r.error); }
                await settle(page).catch(() => {});
                await page.addStyleTag({ content: STILL });
                await page.mouse.move(0, 0);
                if (item.kind === "dialog") {
                    // Wysokie okno przewija sie w srodku: podnosimy ekran, zeby bylo widac cala tresc.
                    const extra = await page.evaluate(() => Math.max(0, ...[window.__ui.opened, ...window.__ui.opened.querySelectorAll("*")]
                        .filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)).map((el) => el.scrollHeight - el.clientHeight)));
                    if (extra > 0) { await page.setViewport({ ...VIEWPORTS[width], height: Math.min(MAX_HEIGHT, VIEWPORTS[width].height + extra) }); await settle(page, 200).catch(() => {}); }
                }
                // Ekran od gory do MAX_HEIGHT; niektore listy maja ponad 100 000 px.
                const height = item.open ? 0 : await page.evaluate(() => document.documentElement.scrollHeight);
                await page.screenshot({ path: path.join(out, file), ...(height && { clip: { x: 0, y: 0, width, height: Math.min(MAX_HEIGHT, height) }, captureBeyondViewport: true }) });
            } catch (e) { error = String(e.message || e).split("\n")[0]; }
            rows.push({ id: item.id, file, width, error });
            console.log(`${error ? "!" : " "} ${file}${error ? "  " + error : ""}`);
        }
        await browser.close();
    }
    save(`capture.${shardName()}.json`, { ...(await buildInfo()), rows });
    const failed = rows.filter((r) => r.error);
    console.log(`\n${rows.length - failed.length} zrzutow, ${failed.length} nieudanych`);
    if (failed.length) process.exitCode = 1;
}
fanOut(__filename).then((sent) => sent || run()).catch((e) => { console.error(e); process.exit(2); });
