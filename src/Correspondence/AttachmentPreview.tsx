import React, { useEffect, useState } from "react";
import { Alert, Button, Modal, Spinner } from "react-bootstrap";
import { fetchAttachmentBlob, isPreviewable, saveBlob } from "./correspondenceApi";

/**
 * Podgląd PDF albo obrazu: pobiera plik z ciasteczkami sesji do blobu i zwalnia go przy zamknięciu.
 * `url` to adres podglądu (`?preview=1`): backend sprawdza bajty pliku i odrzuca niezgodne, a ekran pokazuje
 * tylko typ, który backend potwierdził w odpowiedzi (PDF w ramce, obraz jako <img>), nic innego.
 */
export function AttachmentPreview({ url, filename, onClose }: { url: string; filename: string; onClose?: () => void }) {
    const [blob, setBlob] = useState<Blob | null>(null);
    const [objectUrl, setObjectUrl] = useState("");
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        let created = "";
        fetchAttachmentBlob(url)
            .then(result => {
                if (cancelled) return;
                if (!isPreviewable(result.type)) { setError("Tego pliku nie można pokazać w przeglądarce - pobierz go."); return; }
                created = URL.createObjectURL(result);
                setBlob(result);
                setObjectUrl(created);
            })
            .catch(e => { if (!cancelled) setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Nie udało się pobrać załącznika."); });
        return () => { cancelled = true; if (created) URL.revokeObjectURL(created); };
    }, [url]);

    const preview = <>
        {error && <Alert variant="warning">{error}</Alert>}
        {!error && !objectUrl && <Spinner animation="border" size="sm" />}
        {objectUrl && (blob?.type.startsWith("image/")
            ? <img src={objectUrl} alt={filename} style={{ maxWidth: "100%" }} />
            : <iframe src={objectUrl} title={filename} style={{ width: "100%", height: "70vh", border: 0 }} />)}
    </>;
    if (!onClose) return preview;
    return (
        <Modal show size="xl" onHide={onClose}>
            <Modal.Header closeButton><Modal.Title className="fs-6">{filename}</Modal.Title></Modal.Header>
            <Modal.Body style={{ minHeight: "60vh" }}>
                {preview}
            </Modal.Body>
            <Modal.Footer>
                {blob && <Button variant="outline-primary" onClick={() => saveBlob(blob, filename)}>Pobierz</Button>}
                <Button variant="secondary" onClick={onClose}>Zamknij</Button>
            </Modal.Footer>
        </Modal>
    );
}
