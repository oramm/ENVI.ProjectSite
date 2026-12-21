import React, { useState } from "react";
import { Alert, Button, ProgressBar } from "react-bootstrap";
import { AttachmentPreview } from "./AttachmentPreview";
import { fetchAttachmentBlob, isPreviewable, saveBlob } from "./correspondenceApi";
import { attachmentPath, Dispatch, DispatchFiles, Pin, Selection } from "./dispatchApi";

const pinKey = (p: Pin) => p.kind === "DRIVE" ? "DRIVE:" + p.gdFileId : "MAIL:" + p.part;
const source = (p: Pin) => p.kind === "MAIL" ? "Wiadomość" :
    ({ LETTER: "Pismo", CASE: "Sprawa", CONTRACT: "Kontrakt" })[p.source ?? "LETTER"];
const filename = (p: Pin) => p.kind === "DRIVE" ? p.name : p.filename;
const previewable = (p: Pin) => isPreviewable(p.kind === "DRIVE" ? p.mimeType : p.contentType);
const size = (n: number) => (n / 1048576).toLocaleString("pl-PL", { maximumFractionDigits: 2 }) + " MiB";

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
        <h3 className="h6">Załączniki ({pins.length})</h3>
        <div className="small mb-1">Szacowany rozmiar wiadomości: {size(draft.estimatedSize)} z 50 MiB</div>
        <ProgressBar aria-label="Rozmiar wiadomości" now={Math.min(100, percent)} variant={percent >= 100 ? "danger" : "primary"} />
        {percent >= 100 && <Alert className="mt-2" variant="warning">Wiadomość może przekraczać limit. PS sprawdzi rozmiar przy wysyłce.</Alert>}
        {pins.map((pin, index) => {
            const key = pinKey(pin);
            const description = "pin-" + index;
            const current = catalog?.files.find(file => file.key === key);
            const missing = pin.kind === "DRIVE" && (pin.unavailable || (!!catalog && !current));
            const changed = missing || (!!catalog && fileChanged(pin, current));
            return <div key={key} className="py-2 border-bottom text-break">
                <span id={description}><strong>{filename(pin)}</strong> <small className="text-muted">{source(pin)} · {size(pin.size)}</small></span>
                <div className="d-flex gap-2 flex-wrap mt-1">
                    {!missing && previewable(pin) && <Button size="sm" variant="outline-primary"
                        aria-describedby={description} onClick={() => setPreview({ index, identity: JSON.stringify(pin) })}>Podgląd</Button>}
                    {!missing && <Button size="sm" variant="outline-secondary" aria-describedby={description} onClick={() => void download(pin, index)}>Pobierz</Button>}
                    {editable && <Button size="sm" variant="outline-danger" aria-describedby={description}
                        disabled={(disabled && !allowDetach) || (!changed && changedKeys.length > 0)}
                        onClick={() => decide(key, "remove")}>Odłącz</Button>}
                </div>
                {editable && changed && <Alert variant="warning" className="mt-1 mb-0">
                    {!missing && current ? "Plik na Dysku zmienił się po dołączeniu." : "Brak pliku w tym folderze. Odłącz go lub odśwież listę."}{" "}
                    {changedKeys.length > 1 && <span role="status">{choices[key]
                        ? choices[key] === "remove" ? "Wybrano odłączenie. " : "Wybrano nową wersję. "
                        : "Wybierz dla każdego pliku. Ostatni wybór zapisze wszystkie zmiany. "}</span>}
                    {!missing && current && <Button size="sm" aria-describedby={description} disabled={disabled} onClick={() => decide(key, "refresh")}>Użyj nowej wersji</Button>}
                </Alert>}
            </div>;
        })}
        {editable && <div className="my-2">
            <Button size="sm" variant="link" className="px-0" disabled={disabled} onClick={reload}>Odśwież listę plików</Button>
            {remaining?.map((file, index) => <div key={file.key} className="mb-1">
                <Button size="sm" variant="outline-primary" disabled={disabled || !!changedKeys.length} aria-describedby={"available-" + index} className="me-2"
                    onClick={() => select([...selection, { key: file.key, version: file.kind === "DRIVE" ? file.version : undefined }])}>
                    Dołącz
                </Button>
                <span id={"available-" + index}>{filename(file)} <small>({source(file)}, {size(file.size)})</small></span>
            </div>)}
            {catalog?.hint && <small className="d-block mt-1 text-muted">{catalog?.hint}</small>}
        </div>}
        {error && <Alert variant="warning">{error}</Alert>}
        {active && preview && <div className="mt-3">
            <h4 className="h6">Podgląd · {filename(active)}</h4>
            <AttachmentPreview key={preview.identity} url={attachmentPath(draft, preview.index, "preview")} filename={filename(active)} />
        </div>}
    </section>;
}
