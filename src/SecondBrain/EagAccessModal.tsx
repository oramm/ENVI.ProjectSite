import React, { useEffect, useState } from "react";
import { Alert, Badge, Button, Form, Modal } from "../View/ui";
import { EagAccess, fetchEagAccess, setEagAccess } from "./sbManageApi";
import { formatHealthDate } from "./sbManageView";

type Mode = EagAccess["mode"];
const source = { inherit: "Według roli w PS", grant: "Nadano indywidualnie", deny: "Odebrano indywidualnie" };
const status = (allowed: boolean) => allowed ? "Ma dostęp" : "Bez dostępu";
function failure(status: number, message: string) {
    if (status === 401 || status === 403) return message || "Nie masz uprawnienia do zarządzania dostępem do EAG.";
    return message || "Nie można potwierdzić dostępu do EAG. Odśwież listę i sprawdź stan w PS.";
}

export default function EagAccessModal({ onHide }: { onHide: () => void }) {
    const [rows, setRows] = useState<EagAccess[]>([]);
    const [query, setQuery] = useState("");
    const [selectedId, setSelectedId] = useState<number>();
    const [mode, setMode] = useState<Mode>("inherit");
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState<"loading" | "saving" | null>("loading");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [denied, setDenied] = useState(false);
    const selected = rows.find(row => row.personId === selectedId);
    const matches = rows.filter(row => row.label.toLocaleLowerCase("pl").includes(query.trim().toLocaleLowerCase("pl")));

    function select(row?: EagAccess) {
        setSelectedId(row?.personId);
        setMode(row?.mode ?? "inherit");
        setReason("");
        setError("");
        setNotice("");
    }

    async function refresh(after?: { id: number; mode: Mode; conflict: boolean }) {
        setBusy("loading");
        setError("");
        const result = await fetchEagAccess();
        setBusy(null);
        if (!result.ok) {
            setRows([]);
            setDenied(result.status === 403 || result.status === 401);
            setError(failure(result.status, result.message));
            return;
        }
        setRows(result.data);
        if (!after) return;
        const current = result.data.find(row => row.personId === after.id);
        select(current);
        if (after.conflict || current?.mode !== after.mode) {
            setError("Dostęp zmienił się w międzyczasie. Sprawdź aktualne ustawienia przed kolejną zmianą.");
        } else {
            setNotice("Potwierdzono ustawienie w PS. " + status(current.allowed) + ".");
        }
    }
    useEffect(() => { void refresh(); }, []);

    const canSave = selected && !busy && mode !== selected.mode && reason.trim().length >= 3 && reason.trim().length <= 500;
    async function save() {
        if (!canSave || !selected) return;
        setBusy("saving");
        setError("");
        setNotice("");
        const result = await setEagAccess(selected.personId, mode, selected.revision, reason);
        if (result.ok || result.status === 409) {
            await refresh({ id: selected.personId, mode, conflict: !result.ok });
            return;
        }
        if (result.status === 403 || result.status === 401) {
            setRows([]);
            setDenied(true);
        } else if (result.status === 0 || result.status >= 500) {
            setRows([]);
            setSelectedId(undefined);
        }
        setBusy(null);
        setError(failure(result.status, result.message));
    }

    return <Modal show size="lg" scrollable aria-labelledby="eag-title" onHide={busy ? undefined : onHide}>
        <Modal.Header closeButton={!busy}><Modal.Title id="eag-title">Dostęp do EAG</Modal.Title></Modal.Header>
        <Modal.Body style={{ overflowWrap: "anywhere" }}>
            <p>To ustawienie obowiązuje we wszystkich aplikacjach ENVI. Pracownicy mają dostęp domyślnie.
                Zmiana nie przyznaje dostępu do Second Brain ani do danych w aplikacjach.</p>
            {error && <Alert variant="warning">{error}</Alert>}
            {notice && <p className="tw-text-ps-success-fg" role="status">{notice}</p>}
            {busy === "loading" ? <p role="status">Sprawdzam dostęp w PS…</p> : selected ? <>
                <Button variant="link" className="tw-px-0" disabled={!!busy} onClick={() => select()}>← Wróć do listy</Button>
                <h5>{selected.label}</h5>
                <p><strong>{status(selected.allowed)}</strong> · {source[selected.mode]}</p>
                {selected.updatedAt && <p className="tw-text-ps-sm tw-text-ps-text-secondary">Ostatnia zmiana · {formatHealthDate(selected.updatedAt)}
                    {selected.updatedBy && " · " + selected.updatedBy}{selected.reason && <><br />{selected.reason}</>}</p>}
                <fieldset disabled={!!busy}>
                    <legend className="tw-text-ps-lg tw-font-ps-bold">Ustawienie dla tej osoby</legend>
                    {(["inherit", "grant", "deny"] as const).map(value =>
                        <Form.Check key={value} type="radio" name="eag-mode" id={"eag-" + value}
                            label={value === "inherit" ? "Domyślnie według roli w PS · " + status(selected.defaultAllowed)
                                : value === "grant" ? "Nadaj dostęp indywidualnie" : "Odbierz dostęp indywidualnie"}
                            checked={mode === value} onChange={() => { setMode(value); setNotice(""); }} />)}
                    <Form.Group controlId="eag-reason" className="tw-mt-4">
                        <Form.Label>Uzasadnienie zmiany (3–500 znaków)</Form.Label>
                        <Form.Control as="textarea" rows={2} maxLength={500} required value={reason} onChange={event => setReason(event.target.value)} />
                    </Form.Group>
                </fieldset>
            </> : !denied && <>
                <Form.Group controlId="eag-search" className="tw-mb-2">
                    <Form.Label>Wyszukaj osobę, również bez Second Brain</Form.Label>
                    <Form.Control type="search" value={query} onChange={event => setQuery(event.target.value)} />
                </Form.Group>
                {!matches.length && !error && <p>Brak pasujących osób.</p>}
                <div className="ui-list-group">
                    {matches.map(row => <button key={row.personId} type="button" className="ui-list-group-item ui-list-group-action tw-flex tw-items-center tw-gap-2 tw-justify-between"
                        onClick={() => select(row)}>
                        <span>{row.label}<small className="tw-block tw-text-ps-text-secondary">{source[row.mode]}</small></span>
                        <Badge bg={row.allowed ? "success" : "secondary"}>{status(row.allowed)}</Badge>
                    </button>)}
                </div>
            </>}
        </Modal.Body>
        <Modal.Footer>
            <Button variant="outline-secondary" disabled={!!busy} onClick={onHide}>Zamknij</Button>
            {selected ? <Button disabled={!canSave} onClick={() => void save()}>{busy === "saving" ? "Zapisuję…" : "Zapisz dostęp do EAG"}</Button>
                : !denied && <Button disabled={!!busy} onClick={() => void refresh()}>Odśwież listę</Button>}
        </Modal.Footer>
    </Modal>;
}
