import React, { useEffect, useState } from "react";
import { Alert, Form, Table } from "react-bootstrap";
import { fetchSyncStatus, formatSyncTime, MailboxSyncStatus, setAutoSync } from "../Correspondence/correspondenceApi";
import { ScreenTitle } from "../React/MainWindow/ScreenTitle";
import { psButtonClass } from "../View/psAppearance";

const kinds = {
    ALL: { label: "Wszystkie", fits: () => true },
    BROKEN: { label: "Z błędem", fits: (box: MailboxSyncStatus) => !!box.error },
    OFF: { label: "Wyłączone", fits: (box: MailboxSyncStatus) => !box.autoSync },
};
type Kind = keyof typeof kinds;

/** Skrzynki projektów i kontraktów: czy serwer pobiera je sam, kiedy ostatnio i z jakim błędem. */
export function MailboxesPage({ title }: { title: string }) {
    const [boxes, setBoxes] = useState<MailboxSyncStatus[]>();
    const [error, setError] = useState("");
    const [kind, setKind] = useState<Kind>("ALL");
    const [text, setText] = useState("");
    const [saving, setSaving] = useState<number>();
    const [failed, setFailed] = useState<{ id: number; message: string }>();

    const read = () => fetchSyncStatus().then(result => { setBoxes(result.mailboxes); setError(""); })
        .catch(() => setError("Nie udało się pobrać listy skrzynek."));
    useEffect(() => { document.title = title; void read(); }, []);

    async function toggle(box: MailboxSyncStatus) {
        if (saving !== undefined) return;
        setSaving(box.id);
        setFailed(undefined);
        try {
            await setAutoSync(box.id, !box.autoSync);
            await read();
        } catch (e) { setFailed({ id: box.id, message: e instanceof Error ? e.message : "Nie udało się zapisać zmiany." }); }
        finally { setSaving(undefined); }
    }

    const wanted = text.trim().toLowerCase();
    const shown = (boxes ?? []).filter(box => kinds[kind].fits(box) && `${box.address} ${box.projectOurId ?? ""}`.toLowerCase().includes(wanted))
        .sort((a, b) => Number(!!b.error) - Number(!!a.error) || a.address.localeCompare(b.address));
    return <main className="container py-3 tw-font-ps tw-text-ps-text">
        <ScreenTitle title={title} />
        <p className="text-muted mt-2">PS sam pobiera pocztę włączonych skrzynek co 10 minut. Nowa skrzynka projektu albo kontraktu włącza się sama.</p>
        <div className="d-flex flex-wrap gap-2 mb-3">
            <Form.Control type="search" style={{ maxWidth: 320 }} aria-label="Szukaj skrzynki" placeholder="Adres albo projekt" value={text} onChange={event => setText(event.target.value)} />
            <div className="d-flex flex-wrap gap-2" role="group" aria-label="Które skrzynki">
                {(Object.keys(kinds) as Kind[]).map(item => <button key={item} type="button" className={psButtonClass(item === kind ? "primary" : "outline-primary")} aria-pressed={item === kind}
                    onClick={() => setKind(item)}>{kinds[item].label}{boxes && ` (${boxes.filter(kinds[item].fits).length})`}</button>)}
            </div>
        </div>
        {error && <Alert variant="danger">{error} <button type="button" className={psButtonClass("outline-primary")} onClick={() => void read()}>Ponów</button></Alert>}
        {!boxes && !error && <p role="status">Ładuję…</p>}
        {boxes && (shown.length ? <Table responsive className="align-middle">
            <thead><tr><th scope="col">Skrzynka</th><th scope="col">Ostatnio pobrana</th><th scope="col">Automatycznie</th></tr></thead>
            <tbody>{shown.map(box => <tr key={box.id}>
                <td className="text-break"><div className="fw-semibold">{box.address}</div><div className="text-muted small">{box.projectOurId}</div>
                    {box.error && <div className="text-danger small">Błąd: {box.error}</div>}
                    {failed?.id === box.id && <div className="text-danger small" role="alert">{failed.message}</div>}</td>
                <td>{box.lastSuccessAt ? formatSyncTime(new Date(box.lastSuccessAt)) : "jeszcze nie"}</td>
                <td><Form.Check type="switch" id={`auto-sync-${box.id}`} aria-label={`Pobieraj automatycznie ${box.address}`} checked={!!box.autoSync}
                    aria-busy={saving === box.id} onChange={() => void toggle(box)} /></td>
            </tr>)}</tbody>
        </Table> : <p>{boxes.length ? "Żadna skrzynka nie pasuje." : "Nie ma jeszcze skrzynek z hasłem od PS."}</p>)}
    </main>;
}
