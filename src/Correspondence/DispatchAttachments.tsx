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
    return pin.kind === "DRIVE" && current?.kind === "DRIVE" &&
        (current.version !== pin.version || current.md5Checksum !== pin.md5Checksum);
}

export function hasChangedFiles(draft: Dispatch, catalog?: DispatchFiles) {
    return draft.attachments.some(pin => fileChanged(pin, catalog?.files.find(file => file.key === pinKey(pin))));
}

export function DispatchAttachments({ draft, catalog, disabled, select, reload }: {
    draft: Dispatch; catalog?: DispatchFiles; disabled: boolean; select: (selection: Selection) => void; reload: () => void;
}) {
    const [error, setError] = useState("");
    const [preview, setPreview] = useState<{ url: string; key: string }>();
    const editable = draft.state === "DRAFT";
    const pins = draft.attachments;
    const selection = pins.map(p => ({ key: pinKey(p) }));
    const remaining = catalog?.files.filter(file => !selection.some(p => p.key === file.key));
    const percent = draft.estimatedSize / 52428800 * 100;
    const active = pins.find(p => pinKey(p) === preview?.key);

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
            const current = catalog?.files.find(file => file.key === key);
            const changed = current?.kind === "DRIVE" && fileChanged(pin, current);
            return <div key={key} className="py-2 border-bottom">
                <strong>{filename(pin)}</strong> <small className="text-muted">{source(pin)} · {size(pin.size)}</small>
                <div className="d-flex gap-2 flex-wrap mt-1">
                    {previewable(pin) && <Button size="sm" variant="outline-primary"
                        onClick={() => setPreview({ key, url: attachmentPath(draft, index, "preview") })}>Podgląd</Button>}
                    <Button size="sm" variant="outline-secondary" onClick={() => void download(pin, index)}>Pobierz</Button>
                    {editable && <Button size="sm" variant="outline-danger" disabled={disabled}
                        onClick={() => select(selection.filter(item => item.key !== key))}>Odłącz</Button>}
                </div>
                {editable && changed && <Alert variant="warning" className="mt-1 mb-0">
                    Plik na Dysku zmienił się po dołączeniu.{" "}
                    <Button size="sm" disabled={disabled} onClick={() => {
                        setPreview(undefined);
                        select(selection.map(item => item.key === key ? { key, version: current.version, refresh: true } : item));
                    }}>Użyj nowej wersji</Button>
                </Alert>}
            </div>;
        })}
        {editable && <div className="my-2">
            <Button size="sm" variant="link" className="px-0" disabled={disabled} onClick={reload}>Odśwież listę plików</Button>
            {remaining?.map(file => <div key={file.key} className="mb-1">
                <Button size="sm" variant="outline-primary" disabled={disabled} className="me-2"
                    onClick={() => select([...selection, { key: file.key, version: file.kind === "DRIVE" ? file.version : undefined }])}>
                    Dołącz
                </Button>
                {filename(file)} <small>({source(file)}, {size(file.size)})</small>
            </div>)}
            {catalog?.hint && <small className="d-block mt-1 text-muted">{catalog?.hint}</small>}
        </div>}
        {error && <Alert variant="warning">{error}</Alert>}
        {active && preview && <div className="mt-3">
            <h4 className="h6">Podgląd · {filename(active)}</h4>
            <AttachmentPreview key={preview.url} url={preview.url} filename={filename(active)} />
        </div>}
    </section>;
}
