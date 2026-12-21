import React, { useEffect, useState } from "react";
import { Alert, Button, Col, Form, Row, Spinner } from "react-bootstrap";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { fetchThread, LetterOption, mailboxLetters } from "./correspondenceApi";
import { Dispatch, dispatchApi, dispatchError, DispatchFiles, LetterSummary, TextChanges } from "./dispatchApi";
import { DraftLinks } from "./DraftLinks";
import { DispatchAttachments, hasChangedFiles } from "./DispatchAttachments";
import { SentActions } from "./SentActions";
import { DispatchStatus } from "./DispatchStatus";
import { RecordPicker } from "./RecordPicker";
import { useMailAccess } from "./MailAccess";
import { useDispatch } from "./useDispatch";

const letterLabel = (letter: LetterSummary) => [letter.number, letter.description].filter(Boolean).join(" - ") || "bez numeru";

export default function DispatchEditor() {
    const { id } = useParams();
    const [notice, setNotice] = useState("");
    const [revision, setRevision] = useState(0);
    return <div className="container-fluid py-3" style={{ overflowWrap: "anywhere" }}>
        {notice && <Alert variant="warning">{notice}</Alert>}
        <LoadDispatch key={`${id}-${revision}`} id={Number(id)} reload={message => { setNotice(message ?? ""); setRevision(n => n + 1); }} />
    </div>;
}

function LoadDispatch({ id, reload }: { id: number; reload: (message?: string) => void }) {
    const [initial, setInitial] = useState<Dispatch>();
    const [error, setError] = useState("");
    useEffect(() => {
        let cancelled = false;
        dispatchApi.get(id).then(d => { if (!cancelled) setInitial(d); })
            .catch(e => { if (!cancelled) setError(dispatchError(e)); });
        return () => { cancelled = true; };
    }, [id]);
    if (error) return <Alert variant="warning">{error} <Button size="sm" onClick={() => reload()}>Spróbuj ponownie</Button></Alert>;
    return initial ? <DispatchView initial={initial} reload={reload} /> : <Spinner animation="border" size="sm" />;
}

function addressList(items: Dispatch["to"]) {
    return items.map(a => a.name ? `${JSON.stringify(a.name)} <${a.address}>` : a.address).join(", ");
}

function DispatchView({ initial, reload }: { initial: Dispatch; reload: (message?: string) => void }) {
    const { filesRevision, detached, discard, draft, changes, recovery, refreshState, dirty, editable, edit, busy, locked, savedAt, error, conflict, canSend,
        pollError, resume, save, send, resolve, copy } = useDispatch(initial);
    const { refresh: refreshCount } = useMailAccess();
    useEffect(() => { refreshCount(); }, [draft.id, editable, conflict, refreshCount]);
    const [catalog, setCatalog] = useState<DispatchFiles>();
    const [catalogRevision, setCatalogRevision] = useState(0);
    const [checking, setChecking] = useState(true);
    const [filesError, setFilesError] = useState("");
    const [refresh, setRefresh] = useState(0);
    const [deleting, setDeleting] = useState(false);
    const [removeError, setRemoveError] = useState("");
    const navigate = useNavigate();
    const mounted = React.useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    const { state } = useLocation();
    const params = new URLSearchParams({ folder: "DRAFTS" });
    for (const key of ["mailboxId", "contractId", "projectOurId"]) {
        if (state?.scope?.[key]) params.set(key, String(state.scope[key]));
    }
    const draftsPath = "/correspondence?" + params;

    useEffect(() => {
        if (!editable) return;
        let cancelled = false;
        setChecking(true);
        setFilesError("");
        dispatchApi.files(draft.id).then(result => {
            if (cancelled) return;
            if (result.version !== draft.version) setFilesError("Szkic zmienił się. Odśwież widok przed wyborem plików.");
            else {
                setCatalog(result);
                setCatalogRevision(n => n + 1);
            }
        })
            .catch(e => { if (!cancelled) setFilesError(dispatchError(e)); })
            .finally(() => { if (!cancelled) setChecking(false); });
        return () => { cancelled = true; };
    }, [draft.id, draft.letterId, draft.regardingLetterId, draft.caseId, draft.contractId, editable, refresh, filesRevision]);

    async function remove() {
        if (!window.confirm("Przenieść szkic do kosza? Możesz go przywrócić przez 30 dni.")) return;
        setDeleting(true);
        try {
            await dispatchApi.remove(draft);
            refreshCount();
            if (mounted.current) navigate(draftsPath, { replace: true });
        } catch (e) {
            setDeleting(false);
            if ((e as { status?: number }).status === 409) {
                refreshCount();
                if (mounted.current) reload(dispatchError(e));
            } else setRemoveError(dispatchError(e));
        }
    }

    function field(name: keyof TextChanges, label: string, rows = 1) {
        const value = changes[name] ?? (name === "to" || name === "cc" ? addressList(draft[name]) : draft[name]);
        return <Form.Group controlId={name} className="mb-2">
            <Form.Label className="mb-1">{label}</Form.Label>
            <Form.Control {...(rows > 1 ? { as: "textarea" as const, rows } : {})} value={value}
                maxLength={name === "subject" ? 200 : undefined} readOnly={!editable || conflict || busy === "action" || deleting}
                onChange={e => edit({ [name]: e.target.value })} />
        </Form.Group>;
    }

    const disabled = locked || deleting;
    return <>
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
            <h2 className="h4 mb-0">{editable && draft.kind === "NEW" ? "Wiadomość robocza" : "Wysyłka wiadomości"}</h2>
            {!dirty && !busy && <Link to={draftsPath}>Szkice</Link>}
        </div>
        {editable && draft.kind === "NEW" && <p className="tw-text-ps-text-secondary">
            {!!draft.isByAgent && "Szkic przygotował agent. "}Szkic widzą osoby z dostępem do tej skrzynki.
        </p>}
        <DispatchStatus appearance="ps" key={draft.attempt + "-" + draft.version} draft={draft} disabled={disabled} resolve={resolve} copy={copy} />
        {pollError && <Alert variant="warning">{pollError} <Button size="sm" onClick={resume}>Wznów sprawdzanie</Button></Alert>}
        {(error || removeError) && <Alert variant="danger">
            {error || removeError}{" "}
            {conflict && !recovery && !dirty && <Button size="sm" onClick={() => reload()}>Odśwież widok</Button>}
        </Alert>}
        {conflict && dirty && <Button disabled={!!busy || deleting} onClick={refreshState}>Zachowaj tekst i odśwież widok</Button>}
        {recovery && <Alert variant="warning">
            <details><summary>Niezapisane zmiany do skopiowania</summary>
                {recovery.map((snapshot, index) => <div key={index}>
                    <strong>Wersja {index + 1}</strong>
                    {Object.entries(snapshot).map(([field, value]) => <p key={field} className="tw-whitespace-pre-wrap">{value}</p>)}
                </div>)}
            </details>
            <Button size="sm" variant="outline-danger" disabled={!!busy || dirty}
                onClick={() => { if (window.confirm("Odrzucić wszystkie niezapisane kopie tekstu?")) discard(); }}>Odrzuć kopie</Button>{" "}
            {!dirty && <Button size="sm" disabled={!!busy || deleting} onClick={refreshState}>Odśwież widok</Button>}
        </Alert>}
        {draft.warnings.length > 0 && <Alert variant="warning" className="py-2">
            {draft.warnings.map(w => <div key={w}>{w}</div>)}
        </Alert>}
        <Row className="g-3">
            <Col xs={12} lg={6}>
                {!editable ? <article>
                    <h3 className="tw-text-lg">{draft.subject || "(bez tematu)"}</h3>
                    <div>Od: {draft.fromName} &lt;{draft.fromAddress}&gt;</div>
                    <div>Do: {addressList(draft.to)}</div>
                    {!!draft.cc.length && <div>DW: {addressList(draft.cc)}</div>}
                    {draft.regardingLetter && <div>Dotyczy pisma {letterLabel(draft.regardingLetter)}</div>}
                    {draft.letter && <div>Pismo formalne {letterLabel(draft.letter)}</div>}
                    {draft.repliesToLetter && <div>Odpowiedź na pismo {draft.repliesToLetter.number}</div>}
                    <p className="tw-whitespace-pre-wrap tw-my-ps-16">{draft.bodyText}{draft.footer}</p>
                    <SentActions item={draft} />
                </article> : <>
                <div className="mb-2"><strong>Od:</strong> {draft.fromName} &lt;{draft.fromAddress}&gt;</div>
                {field("to", "Do")}
                {field("cc", "DW")}
                {editable && <div className="small text-muted mb-2">Adresy oddziel przecinkami. Łącznie do 150 adresatów.</div>}
                {field("subject", "Temat")}
                {field("bodyText", "Treść wiadomości", 9)}
                <details className="small text-muted mb-2">
                    <summary>Stopka wiadomości</summary>
                    <div style={{ whiteSpace: "pre-wrap" }}>{draft.footer}</div>
                </details>
                {draft.letter && <p className="mb-1">Pismo {letterLabel(draft.letter)}</p>}
                {editable && draft.sourceMailId && !draft.attempt && !draft.regardingLetterId &&
                    <AttachLetter draft={draft} disabled={disabled} onPick={letterId => save({ letterId })} />}
                {editable && draft.letterId && catalog && <>
                    {catalog.singleReplyWarning && <Alert variant="warning" className="py-2">
                        Pasuje kilka pism. PS oznaczy jako zamknięte tylko wybrane pismo.
                    </Alert>}
                    <Form.Group controlId="replyLetter" className="my-2">
                        <Form.Label>Pismo źródłowe</Form.Label>
                        <Form.Select disabled={disabled} value={draft.needsReplyChoice ? "" : draft.repliesToLetterId ?? "none"}
                            onChange={e => save({ repliesToLetterId: e.target.value === "none" ? null : Number(e.target.value) })}>
                            <option disabled value="">Wybierz pismo źródłowe</option>
                            <option value="none">To nie jest odpowiedź</option>
                            {catalog.repliesTo.map(l => <option value={l.id} key={l.id}>{letterLabel(l)}</option>)}
                            {draft.repliesToLetterId && !catalog.repliesTo.some(l => l.id === draft.repliesToLetterId) &&
                                <option value={draft.repliesToLetterId}>{draft.repliesToLetter ? letterLabel(draft.repliesToLetter) : "Wybrane pismo"}</option>}
                        </Form.Select>
                    </Form.Group>
                </>}
                </>}
            </Col>
            <Col xs={12} lg={6}>
                {editable && draft.kind === "NEW" && <DraftLinks draft={draft} disabled={disabled} save={save} />}
                {filesError && <Alert variant="warning">{filesError}{" "}
                    <Button size="sm" disabled={!!busy || deleting || (dirty && !conflict)} onClick={refreshState}>Wczytaj szkic ponownie</Button>
                </Alert>}
                {!!detached.length && <Alert variant="warning">Odłączono pliki po zmianie powiązań — {detached.join(", ")}</Alert>}
                <DispatchAttachments key={JSON.stringify([draft.id, draft.version, draft.attachments, catalogRevision])}
                    draft={draft} catalog={catalog} disabled={disabled || checking || !!filesError}
                    reload={() => setRefresh(n => n + 1)} select={selection => save({ selection })} />
                {editable && draft.pdfOlderToken && <Form.Check id="pdfAck" className="mt-2" disabled={disabled}
                    checked={draft.pdfOlderToken === draft.pdfOlderAck} label="Chcę wysłać ten PDF mimo późniejszych zmian dokumentu."
                    onChange={e => save({ pdfOlderAck: e.target.checked ? draft.pdfOlderToken : null })} />}
            </Col>
        </Row>
        {editable && <div className="border-top mt-3 pt-3 d-flex align-items-center gap-3 flex-wrap">
            <Button disabled={!canSend || deleting || !catalog || checking || !!filesError || hasChangedFiles(draft, catalog)} onClick={() => void send()}>Wyślij</Button>
            <span role="status">{busy === "save" ? "Zapisuję…" : dirty ? "Niezapisane zmiany" : savedAt && `Zapisano ${savedAt}`}</span>
            {dirty && error && <small className="text-danger">Nie zapisano zmian. Sprawdź komunikat u góry.</small>}
            {!draft.to.length && <small>Wpisz adres w polu Do.</small>}
            {!draft.subject.trim() && <small>Wpisz temat.</small>}
            <Button variant="outline-danger" size="sm" className="ms-auto" disabled={disabled || !!recovery} onClick={remove}>Usuń szkic</Button>
        </div>}
    </>;
}

function AttachLetter({ draft, disabled, onPick }: { draft: Dispatch; disabled: boolean; onPick: (id: number | null) => void }) {
    const [letters, setLetters] = useState<LetterOption[]>();
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function load() {
        setLoading(true);
        setError("");
        try {
            const thread = await fetchThread(draft.sourceMailId!, draft.mailboxId);
            const scope = thread.find(m => m.id === draft.sourceMailId && m._mailbox?.id === draft.mailboxId)?._mailbox;
            const items = await mailboxLetters(scope);
            setLetters(items.filter(l => l.isOur));
        } catch { setError("Nie udało się odczytać pism skrzynki."); }
        finally { setLoading(false); }
    }

    if (draft.letterId) return <Button size="sm" variant="outline-secondary" disabled={disabled}
        onClick={() => onPick(null)}>Odłącz pismo i jego pliki</Button>;
    return <>
        {error && <Alert variant="warning">{error}</Alert>}
        {letters ? <RecordPicker options={letters} placeholder="Wybierz nasze pismo…" disabled={disabled}
            label={letterLabel} onPick={l => onPick(l.id)} />
            : <Button size="sm" variant="outline-primary" disabled={disabled || loading} onClick={load}>Dołącz pismo</Button>}
    </>;
}
