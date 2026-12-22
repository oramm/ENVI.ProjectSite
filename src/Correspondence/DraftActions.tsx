import React, { useEffect, useRef, useState } from "react";
import { Dropdown, Form, Modal } from "react-bootstrap";
import { psButtonClass } from "../View/psAppearance";
import { dispatchApi, DispatchBox, dispatchError } from "./dispatchApi";
import { DispatchInfo } from "./feed";
import { formatTime } from "./DeliveryProof";
import { useMailAccess } from "./MailAccess";
import { useOpenDispatch } from "./PanelFrame";

export function DraftSummary({ item }: { item: DispatchInfo }) {
    const { deletedAt, letterId, regardingLetterId } = item;
    return <div className="tw-text-ps-text-secondary tw-break-words">
        {item.fromAddress && <div>Od: {item.fromAddress}</div>}
        <div>Autor: {item.author || "—"}{item.isByAgent ? " · Przygotował agent" : ""}
            {(item.editor || item.updatedBy) && <> · Edycja: {item.editor || "—"}</>}</div>
        <div>Do: {item.to?.map(a => a.address).join(", ") || "Brak adresatów"}
            {!!item.cc?.length && <> · DW: {item.cc.map(a => a.address).join(", ")}</>}</div>
        <div>{[letterId && "Pismo formalne " + (item.letterNumber || item.letterDescription || "bez numeru"),
            regardingLetterId && "Dotyczy pisma " + (item.regardingLetterNumber || item.regardingLetterDescription || "bez numeru"),
            (item.contractNumber || item.contractName) && "Kontrakt " + [item.contractNumber, item.contractName].filter(Boolean).join(" — "),
            item.caseId && "Sprawa " + ([item.caseNumber, item.caseName].filter(Boolean).join(" — ") || "bez nazwy")].filter(Boolean).join(" · ")}</div>
        {deletedAt && <div>Usunął(a): {item.deletedByName || "—"} · {formatTime(deletedAt)}
            {" · "}Przywróć do {formatTime(new Date(Date.parse(deletedAt) + 30 * 86400000).toISOString())}</div>}
    </div>;
}

export function RestoreDraft({ id, item, onChanged }: { id: number; item: DispatchInfo; onChanged: (notice?: string) => void }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const { refresh } = useMailAccess();
    async function restore() {
        if (busy || item.version == null) return;
        setBusy(true);
        try {
            await dispatchApi.restore(id, item.version);
            refresh();
            onChanged();
        } catch (e) {
            setError(dispatchError(e));
            setBusy(false);
            if ([404, 409].includes((e as { status: number }).status)) { refresh(); onChanged(dispatchError(e)); }
        }
    }
    return <>
        <h3 className="tw-text-base">{item.subject || "(bez tematu)"}</h3>
        <DraftSummary item={item} />
        {error && <p role="alert">{error}</p>}
        <button className={psButtonClass("primary")} disabled={busy || item.version == null} onClick={restore}>Przywróć</button>
    </>;
}

export type SenderPlace = { projectId?: number; projectOurId?: string; contractId?: number };
/** Podpowiedź nadawcy: skrzynka kontraktu, potem projektu. Bez wybranego miejsca tylko wtedy, gdy skrzynka jest jedna. */
function suggestSender(boxes: DispatchBox[], { projectId, contractId }: SenderPlace) {
    if (!projectId && !contractId) return boxes.length === 1 ? boxes[0] : undefined;
    const own = boxes.filter(box => box.projectId === projectId);
    return boxes.find(box => contractId && box.contractId === contractId) ?? own.find(box => !box.contractId)
        ?? (!contractId && own.length === 1 ? own[0] : undefined);
}

export function NewMessage({ caseId, place = {}, onChanged, inMenu }: { caseId?: number; place?: SenderPlace; onChanged?: () => void; inMenu?: boolean }) {
    const [open, setOpen] = useState(false);
    const [boxes, setBoxes] = useState<DispatchBox[]>();
    const [sender, setSender] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const openDispatch = useOpenDispatch();
    const { refresh } = useMailAccess();
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    useEffect(() => {
        if (!open) return;
        let current = true;
        dispatchApi.boxes().then(items => { if (current) { setBoxes(items); setSender(String(suggestSender(items, place)?.id ?? "")); } })
            .catch(e => { if (current) setError(dispatchError(e)); });
        return () => { current = false; };
    }, [open]);
    function start() { setBoxes(undefined); setSender(""); setError(""); setOpen(true); }
    async function create() {
        if (busy || !sender) return;
        setBusy(true);
        setError("");
        try {
            const draft = await dispatchApi.create({ kind: "NEW", mailboxId: Number(sender), caseId });
            refresh();
            if (mounted.current) { setOpen(false); setBusy(false); openDispatch(draft.id); }
            else onChanged?.();
        } catch (e) {
            setError(dispatchError(e));
            setBusy(false);
            if ((e as { status: number }).status === 409) { refresh(); onChanged?.(); }
        }
    }
    return <>
        {inMenu ? <Dropdown.Item as="button" type="button" onClick={start}>Nowy mail</Dropdown.Item>
            : <button type="button" className={psButtonClass("primary")} onClick={start}>Nowa wiadomość</button>}
        <Modal show={open} aria-labelledby="new-message-title" onHide={() => { if (!busy) setOpen(false); }}>
            <Modal.Header><Modal.Title id="new-message-title">Nowa wiadomość</Modal.Title></Modal.Header>
            <Modal.Body>
                {error && <p role="alert">{error}</p>}
                {!boxes && !error && <p role="status">Ładuję skrzynki…</p>}
                {boxes?.length === 0 && <p>Brak dostępnych skrzynek do wysyłki.</p>}
                {!!boxes?.length && <Form.Group controlId="sender-box">
                    <Form.Label>Od</Form.Label>
                    <Form.Select value={sender} disabled={busy} onChange={e => setSender(e.target.value)}>
                        <option value="">Wybierz skrzynkę projektu…</option>
                        {boxes.map(box => <option key={box.id} value={box.id}>{box.address} · {box.project}</option>)}
                    </Form.Select>
                    {place.projectOurId && !suggestSender(boxes, place) && <p role="status" className="mb-1">Projekt {place.projectOurId} nie ma skrzynki, którą można podpowiedzieć. Sprawdź nadawcę.</p>}
                    <Form.Text>Po utworzeniu szkicu nie można zmienić nadawcy.</Form.Text>
                </Form.Group>}
            </Modal.Body>
            <Modal.Footer>
                <button className={psButtonClass("outline-primary")} disabled={busy} onClick={() => setOpen(false)}>Anuluj</button>
                <button className={psButtonClass("primary")} disabled={busy || !sender} onClick={create}>Utwórz szkic</button>
            </Modal.Footer>
        </Modal>
    </>;
}
