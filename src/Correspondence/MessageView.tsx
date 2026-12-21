import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, Card, Spinner } from "react-bootstrap";
import { MailMessageData, MailThreadMessage } from "../../Typings/bussinesTypes";
import RepositoryReact from "../React/RepositoryReact";
import { AttachmentPreview } from "./AttachmentPreview";
import { setMessageHidden, attachmentUrl, confirmSent, fetchAttachmentBlob, fetchThread, isPreviewable, LetterOption, mailboxLetters, MailboxSyncStatus, saveBlob, setMessageCase, setMessageLetter } from "./correspondenceApi";
import { dispatchApi, dispatchError, dispatchPath, ReplyKind } from "./dispatchApi";
import { useMailAccess } from "./MailAccess";
import { RecordPicker } from "./RecordPicker";
import { buildMailSrcDoc } from "./sanitizeMailHtml";
import { PsAppearance, psStatusBase, psTone } from "../View/psAppearance";

const actions: [ReplyKind, string][] = [["REPLY", "Odpowiedz"], ["REPLY_ALL", "Odpowiedz wszystkim"], ["FORWARD", "Przekaż"]];
type CaseOption = { id: number; name?: string; _typeFolderNumber_TypeName_Number_Name?: string };

const formatDate = (value: string) => new Date(value).toLocaleString("pl-PL", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Warsaw" });
const formatSize = (size: number) => (size >= 1048576 ? `${(size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} kB`);
const caseLabel = (item: CaseOption) => item._typeFolderNumber_TypeName_Number_Name || item.name || "Sprawa bez nazwy";

/** `viewedMailboxId`: skrzynka wybrana na ekranie; propozycja i potwierdzenie pisma liczą się z jej kopii w Wysłanych. */
export function MessageView({ messageId, scope, viewedMailboxId, mailboxes, onChanged, appearance = "legacy", inMailDrawer, needsAction, onThreadBody, deliveryAt, threadMailboxId, requireOutgoing }: {
    threadMailboxId?: number;
    requireOutgoing?: boolean;
    mailboxes?: MailboxSyncStatus[];
    messageId: number; scope?: MailMessageData["_mailbox"]; viewedMailboxId?: number; onChanged: () => void;
    /** "ps": status wiadomosci jako kapsulka (odebrana / wychodzaca / wymaga reakcji); tylko z jednoznacznych danych, nic nie jest zgadywane. */
    appearance?: PsAppearance;
    inMailDrawer?: boolean;
    deliveryAt?: string | null;
    onThreadBody?: (id?: number) => void;
    /** kontekst folderu ATTENTION dla wiadomosci otwartej z listy (wazny tylko w wygladzie ps) */
    needsAction?: boolean;
}) {
    const [thread, setThread] = useState<MailThreadMessage[] | null>(null);
    const [error, setError] = useState("");
    const [letters, setLetters] = useState<LetterOption[]>([]);
    const [cases, setCases] = useState<CaseOption[]>([]);
    const [pickError, setPickError] = useState("");

    // Numer żądania: odpowiedź dla wcześniej klikniętej wiadomości, która przyjdzie później, jest pomijana.
    const latest = useRef(0);
    // Widok = wiadomość i oglądana skrzynka: zmiana którejkolwiek unieważnia zapis rozpoczęty w poprzednim widoku.
    const shown = useRef<{ messageId: number; viewedMailboxId?: number } | null>(null);
    useEffect(() => {
        shown.current = { messageId, viewedMailboxId };
        return () => { shown.current = null; };
    }, [messageId, viewedMailboxId]);
    const load = useCallback(async () => {
        const request = ++latest.current;
        try {
            setError("");
            const result = await fetchThread(messageId, viewedMailboxId);
            if (request === latest.current) setThread(result);
        } catch (e) {
            if (request !== latest.current) return;
            setThread(null);
            setError(e instanceof Error ? e.message : "Nie udało się odczytać wiadomości.");
        }
    }, [messageId, viewedMailboxId]);

    useEffect(() => {
        setThread(null);
        void load();
        return () => { latest.current++; };
    }, [load]);

    // Wybór pisma i sprawy tylko w zakresie projektu (albo kontraktu) skrzynki.
    // Trasa spraw pod nazwą `projectId` oczekuje oznaczenia projektu (Contracts.ProjectOurId), nie numeru z bazy.
    scope ??= thread?.find(item => item.id === messageId)?._mailbox;
    const scopeKey = `${scope?.projectOurId ?? ""}|${scope?.contractId ?? ""}`;
    useEffect(() => {
        let cancelled = false;
        setLetters([]);
        setCases([]);
        setPickError("");
        const caseScope = scope?.contractId ? { contractId: scope.contractId, milestoneParentType: "CONTRACT" } : scope?.projectOurId ? { projectId: scope.projectOurId } : null;
        const failed = (what: string) => (e: unknown) => { if (!cancelled) setPickError(`Nie udało się pobrać listy ${what}: ${e instanceof Error ? e.message : "błąd serwera"}`); };
        mailboxLetters(scope)
            .then(items => { if (!cancelled) setLetters(items); }).catch(failed("pism"));
        if (caseScope) RepositoryReact.request<CaseOption[]>("cases", "POST", { orConditions: [caseScope] })
            .then(items => { if (!cancelled) setCases(items); }).catch(failed("spraw"));
        return () => { cancelled = true; };
    }, [scopeKey]);

    // Zapis skończony po przejściu do innej wiadomości nie przeładowuje jej wątku starym (`load` z tamtego renderu).
    async function afterChange() {
        if (shown.current?.messageId === messageId && shown.current.viewedMailboxId === viewedMailboxId) await load();
        onChanged();
    }

    useEffect(() => {
        const source = thread?.find(item => item.id === messageId);
        onThreadBody?.(source?.body || source?.html ? source.id : undefined);
    }, [thread, messageId, onThreadBody]);

    if (error) return <Alert variant="warning">{error}</Alert>;
    if (!thread) return <div><Spinner animation="border" size="sm" /> Ładuję wiadomość…</div>;
    if (thread.length === 0) return <Alert variant="secondary">Nie ma tej wiadomości albo nie masz do niej dostępu.</Alert>;
    // Najnowsza na górze; kliknięta z listy rozwinięta, starsze zwinięte.
    const ordered = [...thread].sort((a, b) => b.date.localeCompare(a.date));
    return <div>
        {pickError && <Alert variant="warning" className="py-1">{pickError}</Alert>}
        {ordered.map(message => {
            const outgoing = !!requireOutgoing && message.id === messageId;
            const mailboxId = requireOutgoing && !outgoing
                ? [threadMailboxId, message._mailbox?.id].find(id => message.locations?.some(l => !l.deletedAt && l.mailboxId === id))
                    ?? message.locations?.find(l => !l.deletedAt)?.mailboxId ?? threadMailboxId
                : viewedMailboxId;
            return <MessageCard outgoing={outgoing} key={`${messageId}:${message.id}`} message={message.id === messageId && deliveryAt ? { ...message, date: deliveryAt } : message} open={message.id === messageId}
            visibility={message.hidden ? "restore" : message.canHide ? "hide" : undefined}
            single={inMailDrawer && ordered.length === 1 && message.id === messageId}
            canDispatch={(!outgoing || !!message.locations?.some(l =>
                l.mailboxId === mailboxId && !l.deletedAt && l.direction === "OUT")) && !!mailboxes?.some(box => box.id === (mailboxId ?? message._mailbox?.id) && box.canDispatch)}
            letters={letters} cases={cases} viewedMailboxId={mailboxId} onChanged={afterChange}
            appearance={appearance} needsAction={needsAction && message.id === messageId} />;
        })}
    </div>;
}

function MessageCard({ outgoing, message, single, open: initiallyOpen, letters, cases, viewedMailboxId, canDispatch, onChanged, appearance, needsAction, visibility }: {
    visibility?: "hide" | "restore";
    outgoing: boolean; single?: boolean; canDispatch: boolean; appearance: PsAppearance; needsAction?: boolean;
    message: MailThreadMessage; open: boolean; letters: LetterOption[]; cases: CaseOption[]; viewedMailboxId?: number; onChanged: () => Promise<void>;
}) {
    const [open, setOpen] = useState(initiallyOpen);
    const [preview, setPreview] = useState<{ url: string; filename: string } | null>(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const srcDoc = useMemo(() => (message.html ? buildMailSrcDoc(message.html) : ""), [message.html]);
    const attachments = (message.attachments ?? []).filter(item => !item.inline);
    const deletedFromServer = !!message.locations?.length && message.locations.every(item => item.deletedAt);
    const match = message._sentMatch;
    const mailboxId = viewedMailboxId ?? message._mailbox?.id;
    const available = mailboxId && (!message.locations?.length || message.locations.some(l => l.mailboxId === mailboxId && !l.deletedAt));
    const [replyError, setReplyError] = useState("");
    // Kierunek tylko z aktywnych polozen w ogladanej skrzynce i tylko gdy jednoznaczny.
    const directions = new Set(appearance !== "ps" ? [] : (message.locations ?? []).filter(l => !l.deletedAt && (!mailboxId || l.mailboxId === mailboxId)).map(l => l.direction));
    const statusPills = appearance !== "ps" ? [] : [
        needsAction && ["attention", "Wymaga reakcji"],
        directions.size === 1 && directions.has("IN") && ["received", "Odebrana"],
        directions.size === 1 && directions.has("OUT") && ["neutral", "Wychodząca"],
    ].filter((item): item is [keyof typeof psTone, string] => !!item);

    const { refresh } = useMailAccess();
    const opening = useRef<object | null>(null);
    React.useLayoutEffect(() => {
        opening.current = {};
        return () => { opening.current = null; };
    }, [message.id, mailboxId]);

    async function reply(kind: ReplyKind) {
        if (!mailboxId || !available || busy) return;
        const origin = window.location.hash;
        const token = opening.current;
        setBusy(true);
        setReplyError("");
        try {
            const draft = await dispatchApi.create({ sourceMailId: message.id, mailboxId, kind,
                expectedDirection: outgoing && kind !== "FORWARD" ? "OUT" : undefined });
            if (token && opening.current === token && window.location.hash === origin) window.location.hash = dispatchPath(draft.id);
            else refresh();
        } catch (e) { setReplyError(dispatchError(e)); }
        finally { setBusy(false); }
    }

    async function download(part: string, filename: string) {
        setError("");
        try {
            saveBlob(await fetchAttachmentBlob(attachmentUrl(message.id, part, "download")), filename);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Nie udało się pobrać załącznika.");
        }
    }

    async function run(action: () => Promise<unknown>) {
        setBusy(true);
        setError("");
        try { await action(); await onChanged(); }
        catch (e) { setError(e instanceof Error ? e.message : "Nie udało się zapisać zmiany."); }
        finally { setBusy(false); }
    }

    return (
        <Card className="mb-2" style={{ overflowWrap: "anywhere" }}>
            {!single && <Card.Header as="button" type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="d-flex flex-wrap justify-content-between gap-2 text-start border-0">
                <span><strong>{message.subject || "(bez tematu)"}</strong><br /><small className="text-muted">{message.from}</small>
                    {statusPills.length > 0 && <span className="tw-mt-ps-4 tw-flex tw-flex-wrap tw-gap-ps-6">
                        {statusPills.map(([tone, text]) => <span key={text} className={`${psStatusBase} ${psTone[tone]}`}>{text}</span>)}
                    </span>}</span>
                <small className="text-muted text-nowrap">{formatDate(message.date)}</small>
            </Card.Header>}
            {open && <Card.Body>
                <div className="small mb-2">
                    {single && <>
                        <div>{formatDate(message.date)}{needsAction && " · Wymaga reakcji"}</div>
                        <div><strong>Od:</strong> {message.from}</div>
                    </>}
                    <div><strong>Do:</strong> {message.to}</div>
                    {message.cc && <div><strong>DW:</strong> {message.cc}</div>}
                    {message._mailbox && <div><strong>Skrzynka:</strong> {message._mailbox.address}</div>}
                </div>
                {deletedFromServer && <Alert variant="secondary" className="py-1">Ta wiadomość została usunięta z serwera poczty. PS zachował jej treść.</Alert>}
                {visibility && (!message.locations?.length ? available : message.locations.some(l => !l.deletedAt)) && (visibility === "restore" || !message._letters?.length) &&
                    <div className="tw-mb-ps-12">
                        <p className="tw-mb-ps-4">{visibility === "hide"
                            ? "Ukryjesz ten mail dla wszystkich w PS. Możesz go przywrócić w zakładce Ukryte. Na serwerze pocztowym nic się nie zmieni."
                            : "Przywrócisz ten mail dla wszystkich w PS."}</p>
                        <Button size="sm" variant="outline-secondary" disabled={busy} onClick={() => void run(async () => {
                            try { await setMessageHidden(message.id, visibility === "hide"); }
                            catch (e) {
                                const status = (e as { status?: number }).status;
                                if (status === 404) throw Error("Wiadomość jest niedostępna. Odśwież listę i sprawdź dostęp do skrzynki.");
                                if (status === 409) throw Error("Stan wiadomości zmienił się albo chroni ją powiązanie z pismem lub kopią wysyłki. Odśwież listę.");
                                throw e;
                            }
                        })}>{visibility === "hide" ? "Ukryj" : "Przywróć"}</Button>
                    </div>}
                {canDispatch && <div className="d-flex flex-wrap gap-2 mb-2">
                    {actions.map(([kind, label]) => <Button key={kind} size="sm" variant="outline-primary"
                        disabled={!available || busy} onClick={() => void reply(kind)}>{label}</Button>)}
                </div>}
                {error && <Alert variant="warning" className="py-1">{error}</Alert>}
                {replyError && <Alert variant="warning">{replyError}</Alert>}
                {srcDoc
                    ? <iframe title="Treść wiadomości" sandbox="allow-popups" srcDoc={srcDoc} style={{ width: "100%", height: 480, border: "var(--ps-border-width) solid var(--ps-border)" }} />
                    : <pre style={{ whiteSpace: "pre-wrap" }}>{message.body}</pre>}
                {attachments.length > 0 && <div className="mt-2">
                    <strong>Załączniki</strong>
                    {attachments.map(item => <div key={item.part} className="d-flex flex-wrap gap-2 align-items-center">
                        <span>{item.filename}</span><small className="text-muted">{formatSize(item.size)}</small>
                        {isPreviewable(item.contentType) && <Button size="sm" variant="outline-secondary"
                            onClick={() => setPreview({ url: attachmentUrl(message.id, item.part, "preview"), filename: item.filename })}>Podgląd</Button>}
                        <Button size="sm" variant="outline-primary" onClick={() => void download(item.part, item.filename)}>Pobierz</Button>
                    </div>)}
                </div>}
                <section className="mt-3 border-top pt-2" aria-label="Pisma i sprawa">
                    <strong>Pisma i sprawa</strong>
                    {match && (match.level === "HIGH" || match.level === "LOW") && match.letterId !== undefined && match.locationId !== undefined && !message._letters?.length &&
                        <Alert variant="info" className="mt-2 mb-2">
                            <div>{match.level === "HIGH" ? "Wygląda na to, że" : "Możliwe, że"} pismo {match.letterNumber || "bez numeru"} zostało wysłane tym mailem.
                                {" "}Mail leży w Wysłanych skrzynki projektu - to nie znaczy, że adresat go otrzymał.</div>
                            <div className="small mt-1" aria-label="Adresaci kopii w Wysłanych">
                                <div><strong>Do (wg kopii w Wysłanych):</strong> {match.to}</div>
                                {match.cc && <div><strong>DW (wg kopii w Wysłanych):</strong> {match.cc}</div>}
                            </div>
                            <Button size="sm" className="mt-1" disabled={busy}
                                onClick={() => void run(() => confirmSent(message.id, match.letterId!, match.locationId!, viewedMailboxId))}>Potwierdź</Button>
                        </Alert>}
                    {match?.level === "CONFLICT" && <Alert variant="warning" className="mt-2 mb-2">Ten mail może pasować do kilku pism - przypisz właściwe ręcznie poniżej.</Alert>}
                    <div className="my-2">
                        Pisma: {message._letters?.length ? message._letters.map(letter => <Badge key={letter.id} bg="secondary" className="me-1">
                            {letter.number} <button type="button" className="border-0 bg-transparent text-reset" aria-label={`Odepnij pismo ${letter.number}`} title="Odepnij"
                                onClick={() => void run(() => setMessageLetter(message.id, letter.id, true))}>×</button>
                        </Badge>) : <span className="text-muted">brak</span>}
                        <RecordPicker options={letters} placeholder="Przypisz pismo…" disabled={busy}
                            label={item => `${item.number}${item.description ? ` - ${item.description}` : ""}`}
                            onPick={item => void run(() => setMessageLetter(message.id, item.id))} />
                    </div>
                    <div className="my-2">
                        Sprawa: {message._case ? <>
                            <Badge bg="secondary">{caseLabel(message._case)}</Badge>{" "}
                            {message._case.fromLetter
                                ? <small className="text-muted">(z powiązanego pisma - zmienisz ją w piśmie)</small>
                                : <Button size="sm" variant="link" disabled={busy} onClick={() => void run(() => setMessageCase(message.id, null))}>Odepnij</Button>}
                        </> : <span className="text-muted">brak</span>}
                        <RecordPicker options={cases} placeholder="Przypisz sprawę…" disabled={busy} label={caseLabel}
                            onPick={item => void run(() => setMessageCase(message.id, item.id))} />
                    </div>
                </section>
            </Card.Body>}
            {preview && <AttachmentPreview {...preview} onClose={() => setPreview(null)} />}
        </Card>
    );
}
