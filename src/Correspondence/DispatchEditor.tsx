import { canManagePrivacy, ConfidentialBadge } from "./MailPrivacy";
import React, { useEffect, useState } from "react";
import { Alert, Button, Form, Spinner } from "../View/ui";
import { fetchThread, LetterOption, mailboxLetters } from "./correspondenceApi";
import { Dispatch, dispatchApi, dispatchError, DispatchFiles, LetterSummary, TextChanges } from "./dispatchApi";
import { AddressInput, addressText } from "./AddressInput";
import { DraftLinks } from "./DraftLinks";
import { DispatchAttachments, hasChangedFiles } from "./DispatchAttachments";
import { SentActions } from "./SentActions";
import { DispatchStatus } from "./DispatchStatus";
import { Icon, PanelFrame } from "./PanelFrame";
import { RecordPicker } from "./RecordPicker";
import { useMailAccess } from "./MailAccess";
import { useDispatch } from "./useDispatch";
import { useSignatureChange } from "./LetterFiles";
import { useReturn } from "./useReturn";
import { psButtonClass } from "../View/psAppearance";

const letterLabel = (letter: LetterSummary) => [letter.number, letter.description].filter(Boolean).join(" - ") || "bez numeru";

/** Zapis przed opuszczeniem szkicu; `save` zwraca `false`, gdy tekst został tylko w edytorze. */
export type LeaveDraft = { save: (retry?: boolean) => Promise<boolean>; discard: () => void; kept: boolean };

type Props = {
    id: number;
    full?: boolean;
    /** Brak = panel i tak zajmuje cały ekran. */
    onFull?: (full: boolean) => void;
    onClose: () => void;
    /** Szkic trafił do kosza; bez tego panel się zamyka. */
    onRemoved?: () => void;
    /** Czynności w nagłówku obok zamknięcia. */
    tools?: React.ReactNode;
    onDiscarded?: () => void;
    leave?: React.MutableRefObject<LeaveDraft | undefined>;
    onLoaded?: (dispatch: Dispatch) => void;
    context?: React.ReactNode;
};

export function DispatchEditor(props: Props) {
    const [notice, setNotice] = useState("");
    const [revision, setRevision] = useState(0);
    return <LoadDispatch key={`${props.id}-${revision}`} {...props} notice={notice}
        reload={message => { setNotice(message ?? ""); setRevision(n => n + 1); }} />;
}

type LoadedProps = Props & { notice: string; reload: (message?: string) => void };

function LoadDispatch(props: LoadedProps) {
    const { id, reload, onClose, notice } = props;
    const [initial, setInitial] = useState<Dispatch>();
    const [error, setError] = useState("");
    useEffect(() => {
        let cancelled = false;
        dispatchApi.get(id).then(d => { if (!cancelled) setInitial(d); })
            .catch(e => { if (!cancelled) setError(dispatchError(e)); });
        return () => { cancelled = true; };
    }, [id]);
    if (initial) return <DispatchView {...props} initial={initial} />;
    return <PanelFrame title="Mail" onClose={onClose}>
        {notice && <Alert variant="warning">{notice}</Alert>}
        {error ? <Alert variant="warning">{error} <Button size="sm" onClick={() => reload()}>Spróbuj ponownie</Button></Alert>
            : <Spinner animation="border" size="sm" />}
    </PanelFrame>;
}

function addressList(items: Dispatch["to"]) {
    return items.map(addressText).join(", ");
}

function panelTitle({ kind, letter, regardingLetter }: Dispatch) {
    if (letter) return "Wysyłka pisma " + (letter.number || "bez numeru");
    if (regardingLetter) return "Mail o piśmie " + (regardingLetter.number || "bez numeru");
    return { LETTER: "Wysyłka pisma", NEW: "Nowy mail", REPLY: "Odpowiedź na mail", REPLY_ALL: "Odpowiedź na mail", FORWARD: "Przekazanie maila" }[kind];
}

/** Co wysłanie zrobi z pismem. Decyduje o tym serwer, tu tylko o tym uprzedzamy. */
function sendEffect({ letterId, regardingLetterId }: Dispatch) {
    return letterId ? "Po wysłaniu pismo dostanie status „Wysłany”." : regardingLetterId ? "Pismo zachowa swój status." : "";
}

function DispatchView({ initial, reload, notice, full, onFull, onClose, onRemoved = onClose, tools, onDiscarded, leave, onLoaded, context }: LoadedProps & { initial: Dispatch }) {
    const { hold, flush, kept, filesRevision, detached, discard, draft, changes, recovery, refreshState, dirty, editable, edit, busy, locked, savedAt, error, conflict, canSend,
        pollError, resume, save, send, resolve, copy } = useDispatch(initial);
    const { refresh: refreshCount } = useMailAccess();
    useEffect(() => { refreshCount(); }, [draft.id, editable, conflict, refreshCount]);
    React.useLayoutEffect(() => {
        if (!leave) return;
        const handle = { save: flush, discard, kept };
        leave.current = handle;
        return () => { if (leave.current === handle) leave.current = undefined; };
    });
    useEffect(() => { onLoaded?.(draft); }, [draft]);
    const [catalog, setCatalog] = useState<DispatchFiles>();
    const [checking, setChecking] = useState(true);
    const [filesError, setFilesError] = useState("");
    const [refresh, setRefresh] = useState(0);
    const [deleting, setDeleting] = useState(false);
    const [removeError, setRemoveError] = useState("");
    const [showCc, setShowCc] = useState(false);
    // Zgoda dotyczy tego, co osoba właśnie przeczytała: podpis albo inny powód ją unieważnia.
    const [unsignedOk, setUnsignedOk] = useState<Dispatch["unsigned"]>(null);
    const unsigned = editable && draft.letterId ? draft.unsigned : null;
    // Pismo mogło dostać podpis poza tym szkicem; serwer dołącza wtedy podpisany PDF.
    // Niezapisany tekst zostaje w polach; zapis i tak przyniesie podpisany plik.
    const catchUp = () => { if (unsigned && !dirty && !conflict) void refreshState(); };
    useSignatureChange(draft.letterId ?? undefined, catchUp);
    useReturn(catchUp);
    const mounted = React.useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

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
            if (mounted.current) onRemoved();
        } catch (e) {
            setDeleting(false);
            if ((e as { status?: number }).status === 409) {
                refreshCount();
                if (mounted.current) reload(dispatchError(e));
            } else setRemoveError(dispatchError(e));
        }
    }

    const readOnly = !editable || conflict || busy === "action" || deleting;
    const text = (name: keyof TextChanges) => changes[name] ?? (name === "to" || name === "cc" ? addressList(draft[name]) : draft[name]);
    const input = (name: keyof TextChanges) => ({ id: name, value: text(name), readOnly,
        onChange: (e: { target: { value: string } }) => edit({ [name]: e.target.value }) });
    const addressInput = (name: "to" | "cc") => ({ id: name, value: text(name), readOnly, hold, mailboxId: draft.mailboxId, taken: `${text("to")},${text("cc")},${draft.fromAddress}`,
        onChange: (value: string) => edit({ [name]: value }) });
    const ccVisible = showCc || !!text("cc");
    const disabled = locked || deleting;
    const status = busy === "save" ? "Zapisuję…" : dirty ? "Niezapisane zmiany" : savedAt ? `Zapisano ${savedAt}` : "Szkic";

    return <PanelFrame title={panelTitle(draft)} context={context} onClose={onClose}
        tools={onFull ? <button type="button" className="panel-ghost" onClick={() => onFull(!full)}><Icon name="full" />{full ? "Zmniejsz do panelu" : "Pełny ekran"}</button> : tools}
        footer={editable && <>
            <button type="button" className={psButtonClass("primary") + " panel-send"}
                disabled={!canSend || (!!unsigned && unsigned !== unsignedOk) || deleting || !catalog || checking || !!filesError || hasChangedFiles(draft, catalog)} onClick={() => void send()}><Icon name="send" />Wyślij</button>
            <div className="feed-muted tw-min-w-0 tw-flex-1">
                <b role="status" className="tw-block">{status}</b>
                {dirty && error ? <span className="tw-text-ps-danger">Nie zapisano zmian. Sprawdź komunikat u góry.</span>
                    : !draft.to.length ? "Wpisz adres w polu Do." : !draft.subject.trim() ? "Wpisz temat." : unsigned && unsigned !== unsignedOk ? "Potwierdź wysyłkę bez podpisu." : sendEffect(draft)}
            </div>
            <button type="button" className="panel-ghost danger" aria-label="Usuń szkic" disabled={disabled || !!recovery} onClick={remove}><Icon name="trash" />Usuń</button>
        </>}>
        {notice && <Alert variant="warning">{notice}</Alert>}
        {(!editable || draft.lastError || !!draft.attempts?.length || draft.resolutionNote) &&
            <DispatchStatus key={draft.attempt + "-" + draft.version} draft={draft} disabled={disabled} resolve={resolve} copy={copy} />}
        {pollError && <Alert variant="warning">{pollError} <Button size="sm" onClick={resume}>Wznów sprawdzanie</Button></Alert>}
        {(error || removeError) && <Alert variant="danger">
            {error || removeError}{" "}
            {conflict && !recovery && !dirty && <Button size="sm" onClick={() => reload()}>Odśwież widok</Button>}
        </Alert>}
        {conflict && dirty && <Button disabled={!!busy || deleting} onClick={refreshState}>Zachowaj tekst i odśwież widok</Button>}
        {recovery && <Alert variant="warning">
            <details open><summary>Niezapisane zmiany do skopiowania</summary>
                {recovery.map((snapshot, index) => <div key={index}>
                    <strong>Wersja {index + 1}</strong>
                    {Object.entries(snapshot).map(([field, value]) => <p key={field} className="tw-whitespace-pre-wrap">{value}</p>)}
                </div>)}
            </details>
            <Button size="sm" variant="outline-danger" disabled={!!busy || dirty}
                onClick={() => { if (window.confirm("Odrzucić wszystkie niezapisane kopie tekstu?")) { discard(); onDiscarded?.(); } }}>Odrzuć kopie</Button>{" "}
            {!dirty && <Button size="sm" disabled={!!busy || deleting} onClick={refreshState}>Odśwież widok</Button>}
        </Alert>}
        {draft.warnings.length > 0 && <Alert variant="warning" className="tw-py-2">
            {draft.warnings.map(w => <div key={w}>{w}</div>)}
        </Alert>}
        <div className="mail-editor">
            {!editable ? <article className="mail-sheet">
                <dl className="panel-fields">
                    <dt>Od</dt><dd>{draft.fromName} &lt;{draft.fromAddress}&gt;</dd>
                    <dt>Do</dt><dd>{addressList(draft.to)}</dd>
                    {!!draft.cc.length && <><dt>DW</dt><dd>{addressList(draft.cc)}</dd></>}
                </dl>
                <ConfidentialBadge confidential={draft.confidential} />
            <h3 className="panel-subject">{draft.subject || "(bez tematu)"}</h3>
                {draft.regardingLetter && <div>Dotyczy pisma {letterLabel(draft.regardingLetter)}</div>}
                {draft.letter && <div>Pismo formalne {letterLabel(draft.letter)}</div>}
                {draft.repliesToLetter && <div>Odpowiedź na pismo {draft.repliesToLetter.number}</div>}
                <p className="mail-body">{draft.bodyText.trimEnd()}{"\n\n"}{draft.footer.trim()}</p>
                <SentActions item={draft} />
            </article> : <div className="mail-sheet">
                <div className="mail-line"><span>Od</span><span>{draft.fromName} &lt;{draft.fromAddress}&gt;</span></div>
                <div className="mail-line"><label htmlFor="to">Do</label>
                    <AddressInput {...addressInput("to")} title="Wpisz kilka liter nazwiska, firmy albo adresu. Łącznie do 150 adresatów." />
                    {!ccVisible && <button type="button" className="panel-ghost link" onClick={() => setShowCc(true)}>+ DW</button>}
                </div>
                {ccVisible && <div className="mail-line"><label htmlFor="cc">DW</label><AddressInput {...addressInput("cc")} autoFocus={showCc} /></div>}
                {canManagePrivacy() && <div className="mail-line">
                    <span />
                    <div>
                        <Form.Check id={"confidential-" + draft.id} label="Poufne" checked={!!draft.confidential}
                            disabled={disabled || !!draft.confidentialityLocked} onChange={event => save({ confidential: event.target.checked })} />
                        {draft.confidentialityLocked && <small className="feed-muted">Odpowiedź w poufnej rozmowie pozostaje poufna.</small>}
                    </div>
                </div>}
                <textarea {...input("subject")} aria-label="Temat" placeholder="Temat" rows={1} maxLength={200} className="panel-subject"
                    onChange={e => edit({ subject: e.target.value.replace(/[\r\n]+/g, " ") })} />
                <textarea {...input("bodyText")} aria-label="Treść wiadomości" placeholder="Treść wiadomości" rows={6} className="mail-body" />
                <div className="mail-footer" aria-label="Stopka dodawana automatycznie">{draft.footer.trim()}</div>
            </div>}
            <div className="mail-side">
                {filesError && <Alert variant="warning">{filesError}{" "}
                    <Button size="sm" disabled={!!busy || deleting || (dirty && !conflict)} onClick={refreshState}>Wczytaj szkic ponownie</Button>
                </Alert>}
                {!!detached.length && <Alert variant="warning" role="status">Odłączono pliki: {detached.join(", ")}</Alert>}
                <DispatchAttachments key={draft.id}
                    draft={draft} catalog={catalog} disabled={disabled || checking || !!filesError} allowDetach={!disabled && !checking && !!filesError}
                    reload={() => setRefresh(n => n + 1)} select={selection => save({ selection })} />
                {unsigned && <Alert variant="warning" className="tw-mt-2">
                    <p>{unsigned === "NO_SIGNATURE" ? "Brak podpisu w PS. Gdy podpiszesz pismo, PDF dołączy się do tego szkicu sam." : "Pismo ma podpis, ale podpisany PDF nie jest dołączony."}</p>
                    <Form.Check id="unsignedAck" disabled={disabled} checked={unsigned === unsignedOk} onChange={e => setUnsignedOk(e.target.checked ? unsigned : null)}
                        label={unsigned === "NO_SIGNATURE" ? "Wysyłam bez podpisu. PS zapisze, kto i kiedy to potwierdził." : "Wysyłam bez podpisanego PDF-a. PS zapisze, kto i kiedy to potwierdził."} />
                </Alert>}
                {editable && draft.pdfOlderToken && <Form.Check id="pdfAck" className="tw-mt-2" disabled={disabled}
                    checked={draft.pdfOlderToken === draft.pdfOlderAck} label="Chcę wysłać ten PDF mimo późniejszych zmian dokumentu."
                    onChange={e => save({ pdfOlderAck: e.target.checked ? draft.pdfOlderToken : null })} />}
                {editable && draft.letterId && catalog && <>
                    {catalog.singleReplyWarning && <Alert variant="warning" className="tw-py-2">
                        Pasuje kilka pism. PS oznaczy jako zamknięte tylko wybrane pismo.
                    </Alert>}
                    <Form.Group controlId="replyLetter" className="tw-my-2">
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
                {editable && draft.sourceMailId && !draft.attempt && !draft.regardingLetterId &&
                    <AttachLetter draft={draft} disabled={disabled} onPick={letterId => save({ letterId })} />}
                {editable && draft.sourceMailId && draft.regardingLetter && <div className="tw-mt-ps-8">Dotyczy pisma {letterLabel(draft.regardingLetter)}{" "}
                    <Button variant="link" size="sm" disabled={disabled} onClick={() => save({ regardingLetterId: null })}>Odłącz pismo</Button></div>}
                {editable && draft.kind === "NEW" && <details className="tw-mt-ps-16" open={!draft.regardingLetterId && !draft.caseId}>
                    <summary>Kontrakt, sprawa i pismo</summary>
                    <DraftLinks draft={draft} disabled={disabled} save={save} />
                    <p className="feed-muted">{!!draft.isByAgent && "Szkic przygotował agent. "}{"Szkic widzą " + (draft.confidential ? "tylko osoby z ENVI z dostępem do tej skrzynki." : "osoby z dostępem do tej skrzynki.")}</p>
                </details>}
            </div>
        </div>
    </PanelFrame>;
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
