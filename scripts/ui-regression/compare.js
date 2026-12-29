// Porownanie zrzutow przed/po, piksel po pikselu.
//   node scripts/ui-regression/compare.js <przed> <po> --out=<katalog poza repo> [--max=0.1] [--only=]
// Obraz roznicy: przed | po | roznica na czerwono. Kod wyjscia 1: brak pary albo wiecej niz --max procent zmienionych pikseli.
const fs = require("fs"), path = require("path");
const { args, flag, needOut, launch, loadAll, save } = require("./lib");

const [before, after] = args.filter((a) => !a.startsWith("--"));
if (!before || !after) { console.error("Uzycie: compare.js <przed> <po> --out=<katalog>"); process.exit(2); }
const MAX = Number(flag("max", 0.1)), TOLERANCE = 10; // roznica kanalu 0-255, ktorej oko nie widzi

/** Dziala w stronie: canvas zamiast dodatkowej biblioteki. */
async function diff(a, b, tolerance) {
    const load = async (s) => createImageBitmap(await (await fetch("data:image/png;base64," + s)).blob());
    const [ia, ib] = await Promise.all([load(a), load(b)]), w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
    const canvas = (cw) => Object.assign(document.createElement("canvas"), { width: cw, height: h }).getContext("2d", { willReadFrequently: true });
    // Brakujacy fragment (inny rozmiar) jest rozowy, wiec zawsze liczy sie jako roznica.
    const pixels = (image) => { const x = canvas(w); x.fillStyle = "#f0f"; x.fillRect(0, 0, w, h); x.drawImage(image, 0, 0); return x.getImageData(0, 0, w, h); };
    const pa = pixels(ia), pb = pixels(ib), out = new ImageData(w, h);
    let changed = 0;
    for (let i = 0; i < pa.data.length; i += 4) {
        const bad = [0, 1, 2].some((c) => Math.abs(pa.data[i + c] - pb.data[i + c]) > tolerance), grey = 191 + (pa.data[i] + pa.data[i + 1] + pa.data[i + 2]) / 12;
        if (bad) changed++;
        out.data.set(bad ? [255, 0, 0, 255] : [grey, grey, grey, 255], i);
    }
    const x = canvas(w * 3 + 20);
    [pa, pb, out].forEach((p, k) => x.putImageData(p, k * (w + 10), 0));
    return { percent: (changed / (w * h)) * 100, size: ia.width === ib.width && ia.height === ib.height ? "" : `${ia.width}x${ia.height} -> ${ib.width}x${ib.height}`, png: changed ? x.canvas.toDataURL("image/png").split(",")[1] : null };
}

(async () => {
    const out = needOut(), only = flag("only") && new RegExp(flag("only")), browser = await launch(), page = await browser.newPage();
    const files = [...new Set([before, after].flatMap((d) => loadAll(d, "capture")).map((r) => r.file))].filter((f) => !only || only.test(f));
    const rows = [];
    for (const file of files) {
        const pair = [before, after].map((d) => path.join(d, file)), missing = pair.filter((f) => !fs.existsSync(f));
        if (missing.length) { rows.push({ file, percent: 100, size: "brak zrzutu: " + missing.join(", ") }); continue; }
        const { png, ...row } = await page.evaluate(diff, ...pair.map((f) => fs.readFileSync(f, "base64")), TOLERANCE);
        if (png && row.percent > MAX) fs.writeFileSync(path.join(out, file), Buffer.from(png, "base64"));
        rows.push({ file, ...row });
    }
    await browser.close();
    rows.sort((a, b) => b.percent - a.percent);
    save("compare.json", { before, after, max: MAX, rows });
    const bad = rows.filter((r) => r.percent > MAX);
    for (const r of bad) console.log(`${r.percent.toFixed(2).padStart(7)} %  ${r.file}  ${r.size}`);
    console.log(`\n${rows.length} par, ${bad.length} powyzej ${MAX} %`);
    if (bad.length) process.exitCode = 1;
})().catch((e) => { console.error(e); process.exit(2); });
