import React, { useState } from "react";
import { Alert, Button } from "../View/ui";
import { AttachmentPreview } from "./AttachmentPreview";
import { fetchAttachmentBlob, isPreviewable, saveBlob } from "./correspondenceApi";
import { attachmentPath, Dispatch, DispatchFiles, Pin, Selection } from "./dispatchApi";

const pinKey = (p: Pin) => p.kind === "UPLOAD" ? "UPLOAD:" + p.uploadId : p.kind === "DRIVE" ? "DRIVE:" + p.gdFileId : "MAIL:" + p.part;
const source = (p: Pin) => p.kind === "UPLOAD" ? "Z urządzenia" : p.kind === "MAIL" ? "Wiadomość" :
    ({ LETTER: "Pismo", CASE: "Sprawa", CONTRACT: "Kontrakt" })[p.source ?? "LETTER"];
const filename = (p: Pin) => p.kind === "DRIVE" ? p.name : p.filename;
const previewable = (p: Pin) => isPreviewable(p.kind === "DRIVE" ? p.mimeType : p.contentType);
const size = (n: number) => n < 1048576 ? (n / 1000).toLocaleString("pl-PL") + " KB" : (n / 1048576).toLocaleString("pl-PL", { maximumFractionDigits: 2 }) + " MiB";

export function FileKind({ name }: { name: string }) {
    const kind = /\.([a-z0-9]{1,4})$/i.exec(name)?.[1].toUpperCase() ?? "PLIK";
    return <span className={"panel-kind" + (kind === "PDF" ? " pdf" : "")} aria-hidden="true">{kind}</span>;
}

export function fileChanged(pin: Pin, current?: Pin) {
    return pin.kind === "DRIVE" && (pin.unavailable || current?.kind !== "DRIVE" || current.version !== pin.version || current.md5Checksum !== pin.md5Checksum);
}

export function hasChangedFiles(draft: Dispatch, catalog?: DispatchFiles) {
    return draft.attachments.some(pin => fileChanged(pin, catalog?.files.find(file => file.key === pinKey(pin))));
}

export function DispatchAttachments({ draft, catalog, disabled, allowDetach, select, reload }: {
    draft: Dispatch; catalog?: DispatchFiles; disabled: boolean; allowDetach?: boolean; select: (selection: Selection) => void; reload: () => void;
}) {
    const [error, setError] = useState("");
    const [adding, setAdding] = useState(false);
    const [preview, setPreview] = useState<{ index: number; identity: string }>();
    const editable = draft.state === "DRAFT";
    const pins = draft.attachments;
    const selection = pins.map(p => ({ key: pinKey(p) }));
    const [choices, setChoices] = useState<Record<string, "refresh" | "remove">>({});
    const signature = JSON.stringify(pins);
    React.useEffect(() => { setChoices({}); }, [signature, catalog]);
    const changedKeys = pins.filter(pin => catalog ? fileChanged(pin, catalog.files.find(file => file.key === pinKey(pin))) : pin.kind === "DRIVE" && pin.unavailable).map(pinKey);
    function decide(key: string, choice: "refresh" | "remove") {
        const next = { ...choices, [key]: choice };
        setChoices(next);
        if (changedKeys.some(id => !next[id])) return;
        select(selection.filter(item => next[item.key] !== "remove").map(item => {
            const file = catalog?.files.find(f => f.key === item.key);
            return next[item.key] === "refresh" && file?.kind === "DRIVE"
                ? { ...item, version: file.version, refresh: true } : item;
        }));
    }
    const remaining = catalog?.files.filter(file => !selection.some(p => p.key === file.key));
    const percent = draft.estimatedSize / 52428800 * 100;
    const candidate = preview && pins[preview.index];
    const active = candidate && JSON.stringify(candidate) === preview.identity &&
        !(candidate.kind === "DRIVE" && (candidate.unavailable || (catalog && !catalog.files.some(file => file.key === pinKey(candidate)))))
        ? candidate : undefined;
    React.useEffect(() => { if (!active) setPreview(undefined); }, [active]);

    async function download(p: Pin, index: number) {
        setError("");
        try { saveBlob(await fetchAttachmentBlob(attachmentPath(draft, index, "download")), filename(p)); }
        catch (e) { setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Nie udało się pobrać pliku."); }
    }

    return <section aria-label="Załączniki">
        <div className="panel-section">
            <h3>Załączniki{pins.length > 0 && <span> {pins.length}</span>}</h3>
            {editable && <button type="button" className="panel-ghost link" aria-expanded={adding} onClick={() => setAdding(!adding)}>+ Dodaj z Dysku</button>}
        </div>
        {percent >= 100 && <Alert className="tw-mt-2" variant="warning">Wiadomość może przekraczać limit. PS sprawdzi rozmiar przy wysyłce.</Alert>}
        {pins.map((pin, index) => {
            const key = pinKey(pin);
            const description = "pin-" + index;
            const current = catalog?.files.find(file => file.key === key);
            const missing = pin.kind === "DRIVE" && (pin.unavailable || (!!catalog && !current));
            const changed = missing || (!!catalog && fileChanged(pin, current));
            return <div key={key}>
                <div className="panel-file">
                    <FileKind name={filename(pin)} />
                    <span id={description} className="tw-min-w-0 tw-flex-1"><strong>{filename(pin)}</strong><span className="feed-muted tw-block">{source(pin)} · {size(pin.size)}</span></span>
                    {!missing && previewable(pin) && <button type="button" className="panel-ghost link"
                        aria-describedby={description} onClick={() => setPreview({ index, identity: JSON.stringify(pin) })}>Podgląd</button>}
                    {!missing && <button type="button" className="panel-ghost link" aria-describedby={description} onClick={() => void download(pin, index)}>Pobierz</button>}
                    {editable && <button type="button" className="panel-ghost" aria-label="Odłącz" title="Odłącz" aria-describedby={description}
                        disabled={(disabled && !allowDetach) || (!changed && changedKeys.length > 0)}
                        onClick={() => decide(key, "remove")}>×</button>}
                </div>
                {editable && changed && <Alert variant="warning" className="tw-mt-1 tw-mb-0">
                    {!missing && current ? "Plik na Dysku zmienił się po dołączeniu." : "Brak pliku w tym folderze. Odłącz go lub odśwież listę."}{" "}
                    {changedKeys.length > 1 && <span role="status">{choices[key]
                        ? choices[key] === "remove" ? "Wybrano odłączenie. " : "Wybrano nową wersję. "
                        : "Wybierz dla każdego pliku. Ostatni wybór zapisze wszystkie zmiany. "}</span>}
                    {!missing && current && <Button size="sm" aria-describedby={description} disabled={disabled} onClick={() => decide(key, "refresh")}>Użyj nowej wersji</Button>}
                </Alert>}
            </div>;
        })}
        {pins.length > 0 && <div className="feed-muted tw-mt-ps-8">Razem {size(draft.estimatedSize)} z 50 MiB</div>}
        {editable && changedKeys.length > 0 && !adding && <button type="button" className="panel-ghost link" disabled={disabled} onClick={reload}>Odśwież listę plików</button>}
        {editable && adding && <div className="panel-box">
            {!catalog && !disabled && <p role="status">Ładuję pliki…</p>}
            {remaining?.length === 0 && <p>Nie ma więcej plików w folderach pisma, sprawy i kontraktu.</p>}
            {remaining?.map((file, index) => <div key={file.key} className="panel-file">
                <FileKind name={filename(file)} />
                <span id={"available-" + index} className="tw-min-w-0 tw-flex-1">{filename(file)}<span className="feed-muted tw-block">{source(file)} · {size(file.size)}</span></span>
                <button type="button" className="panel-ghost link" disabled={disabled || !!changedKeys.length} aria-describedby={"available-" + index}
                    onClick={() => select([...selection, { key: file.key, version: file.kind === "DRIVE" ? file.version : undefined }])}>Dołącz</button>
            </div>)}
            {catalog?.hint && <p className="feed-muted">{catalog.hint}</p>}
            <button type="button" className="panel-ghost link" disabled={disabled} onClick={reload}>Odśwież listę plików</button>
        </div>}
        {error && <Alert variant="warning">{error}</Alert>}
        {active && preview && <div className="tw-mt-4">
            <h4 className="tw-text-ps-md tw-font-ps-semibold">Podgląd · {filename(active)}</h4>
            <AttachmentPreview key={preview.identity} url={attachmentPath(draft, preview.index, "preview")} filename={filename(active)} />
        </div>}
    </section>;
}
