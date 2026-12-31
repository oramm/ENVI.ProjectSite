import { canManagePrivacy, ConfidentialBadge } from "./MailPrivacy";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, Card, Form, Spinner } from "../View/ui";
import { MailMessageData, MailThreadMessage } from "../../Typings/bussinesTypes";
import RepositoryReact from "../React/RepositoryReact";
import { AttachmentPreview } from "./AttachmentPreview";
import { setConfidential, setMessageHidden, attachmentUrl, confirmSent, fetchAttachmentBlob, fetchThread, isPreviewable, LetterOption, mailboxLetters, saveBlob, setMessageCase, setMessageLetter } from "./correspondenceApi";
import { dispatchApi, dispatchError, ReplyKind } from "./dispatchApi";
import { useMailAccess } from "./MailAccess";
import { useOpenDispatch } from "./PanelFrame";
import { FileKind } from "./DispatchAttachments";
import { letterNumber, mailLettersText, messageLetters } from "./feedText";
import { RecordPicker } from "./RecordPicker";
import { ContactSuggestions } from "./ContactSuggestions";
import { buildMailSrcDoc } from "./sanitizeMailHtml";
import { createPortal } from "react-dom";
import { psButtonClass, psStatusBase, psTone } from "../View/psAppearance";

const actions: [ReplyKind, string][] = [["REPLY", "Odpowiedz"], ["REPLY_ALL", "Odpowiedz wszystkim"], ["FORWARD", "Przekaż"]];
type CaseOption = { id: number; name?: string; _typeFolderNumber_TypeName_Number_Name?: string };

const formatDate = (value: string) => new Date(value).toLocaleString("pl-PL", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Warsaw" });
const formatSize = (size: number) => (size >= 1048576 ? `${(size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} kB`);
const caseLabel = (item: CaseOption) => item._typeFolderNumber_TypeName_Number_Name || item.name || "Sprawa bez nazwy";

/** `viewedMailboxId`: skrzynka wybrana na ekranie; pomaga wybrać kopię do propozycji pisma. */
export function MessageView({ messageId, scope, viewedMailboxId, onChanged, panel, needsAction, deliveryAt, olderCardMailboxId }: {
    olderCardMailboxId?: number;
    messageId: number; scope?: MailMessageData["_mailbox"]; viewedMailboxId?: number; onChanged: () => void;
    /** Otwarta wiadomość wypełnia panel obok listy: działania stoją w stopce, starsze wiadomości pod spodem. */
    panel?: { footer: HTMLElement | null; assignCase?: boolean; privacy?: boolean };
    deliveryAt?: string | null;
    /** kontekst folderu ATTENTION dla wiadomosci otwartej z listy */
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

    if (error) return <Alert variant="warning">{error}</Alert>;
    if (!thread) return <div><Spinner animation="border" size="sm" /> Ładuję wiadomość…</div>;
    if (thread.length === 0) return <Alert variant="secondary">Nie ma tej wiadomości albo nie masz do niej dostępu.</Alert>;
    // Najnowsza na górze; kliknięta z listy rozwinięta, starsze zwinięte.
    const ordered = [...thread].sort((a, b) => (panel ? Number(b.id === messageId) - Number(a.id === messageId) : 0) || b.date.localeCompare(a.date));
    return <div>
        {pickError && <Alert variant="warning" className="tw-py-1">{pickError}</Alert>}
        {ordered.map((message, index) => {
            // Kontekst kapsułki kierunku starszej karty, niezależny od skrzynki odpowiedzi.
            const mailboxId = olderCardMailboxId && message.id !== messageId
                ? [olderCardMailboxId, message._mailbox?.id].find(id => message.locations?.some(l => !l.deletedAt && l.mailboxId === id))
                    ?? message.locations?.find(l => !l.deletedAt)?.mailboxId ?? olderCardMailboxId
                : viewedMailboxId;
            return <React.Fragment key={message.id}>
            {panel && index === 1 && <div className="panel-section"><h3>Pozostałe wiadomości w wątku <span>{ordered.length - 1}</span></h3></div>}
            <MessageCard key={`${messageId}:${message.id}`} message={message.id === messageId && deliveryAt ? { ...message, date: deliveryAt } : message} open={message.id === messageId}
            visibility={message.hidden ? "restore" : message.canHide ? "hide" : undefined}
            panel={message.id === messageId ? panel : undefined}
            letters={letters} cases={cases} viewedMailboxId={mailboxId} onChanged={afterChange}
            needsAction={needsAction && message.id === messageId} />
            </React.Fragment>;
        })}
    </div>;
}

function MessageCard({ message, panel, open: initiallyOpen, letters, cases, viewedMailboxId, onChanged, needsAction, visibility }: {
    visibility?: "hide" | "restore";
    panel?: { footer: HTMLElement | null; assignCase?: boolean; privacy?: boolean }; needsAction?: boolean;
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
    const replyFrom = message.replyFrom;
    const mailboxId = viewedMailboxId ?? message._mailbox?.id;
    const available = mailboxId && (!message.locations?.length || message.locations.some(l => l.mailboxId === mailboxId && !l.deletedAt));
    const [confirmPrivacy, setConfirmPrivacy] = useState(!!panel?.privacy);
    const confirmation = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (confirmPrivacy) confirmation.current?.scrollIntoView?.({ block: "nearest" });
    }, [confirmPrivacy]);
    const [replyError, setReplyError] = useState("");
    const [role, setRole] = useState<"CARRIES" | "ABOUT">("CARRIES");
    const linked = messageLetters(message);
    // Kopertą pisma wysłanego z PS zarządza wysyłka.
    const locked = new Set(message._letters?.filter(letter => letter.envelopeLocked).map(letter => letter.id));
    // Kierunek tylko z aktywnych polozen w ogladanej skrzynce i tylko gdy jednoznaczny.
    const directions = new Set((message.locations ?? []).filter(l => !l.deletedAt && (!mailboxId || l.mailboxId === mailboxId)).map(l => l.direction));
    const statusPills = [
        needsAction && ["attention", "Do przejrzenia"],
        directions.size === 1 && directions.has("IN") && ["received", "Odebrana"],
        directions.size === 1 && directions.has("OUT") && ["neutral", "Wychodząca"],
    ].filter((item): item is [keyof typeof psTone, string] => !!item);

    const { refresh } = useMailAccess();
    const openDispatch = useOpenDispatch();
    const opening = useRef<object | null>(null);
    React.useLayoutEffect(() => {
        opening.current = {};
        return () => { opening.current = null; };
    }, [message.id, mailboxId, replyFrom?.mailboxId]);

    async function reply(kind: ReplyKind) {
        if (!replyFrom || busy) return;
        const origin = window.location.hash;
        const token = opening.current;
        setBusy(true);
        setReplyError("");
        try {
            const draft = await dispatchApi.create({ sourceMailId: message.id, mailboxId: replyFrom.mailboxId, kind });
            if (token && opening.current === token && window.location.hash === origin) openDispatch(draft.id);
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

    const canChangeVisibility = !!visibility && (!message.locations?.length ? !!available : message.locations.some(l => !l.deletedAt)) && (visibility === "restore" || !message._letters?.length);
    const changeVisibility = () => void run(async () => {
                            try { await setMessageHidden(message.id, visibility === "hide"); }
                            catch (e) {
                                const status = (e as { status?: number }).status;
                                if (status === 404) throw Error("Wiadomość jest niedostępna. Odśwież listę i sprawdź dostęp do skrzynki.");
                                if (status === 409) throw Error("Stan wiadomości zmienił się albo chroni ją powiązanie z pismem lub kopią wysyłki. Odśwież listę.");
                                throw e;
                            }
                        });
    const content = srcDoc
                    ? <iframe title="Treść wiadomości" sandbox="allow-popups" srcDoc={srcDoc} style={{ width: "100%", height: 480, border: "var(--ps-border-width) solid var(--ps-border)" }} />
                    : <pre style={{ whiteSpace: "pre-wrap" }}>{message.body}</pre>;
    const matchInfo = <>
        {match && (match.level === "HIGH" || match.level === "LOW") && match.letterId !== undefined && match.locationId !== undefined && match.mailboxId !== undefined && !message._letters?.length &&
                        <Alert variant="info" className="tw-mt-2 tw-mb-2">
                            <div>{match.level === "HIGH" ? "Wygląda na to, że" : "Możliwe, że"} pismo {match.letterNumber || "bez numeru"} zostało wysłane tym mailem.
                                {" "}Mail leży w Wysłanych skrzynki projektu - to nie znaczy, że adresat go otrzymał.</div>
                            <div className="tw-text-ps-sm tw-mt-1" aria-label="Adresaci kopii w Wysłanych">
                                <div><strong>Do (wg kopii w Wysłanych):</strong> {match.to}</div>
                                {match.cc && <div><strong>DW (wg kopii w Wysłanych):</strong> {match.cc}</div>}
                            </div>
                            <Button size="sm" className="tw-mt-1" disabled={busy}
                                onClick={() => void run(() => confirmSent(message.id, match.letterId!, match.locationId!, match.mailboxId))}>Potwierdź</Button>
                        </Alert>}
                    {match?.level === "CONFLICT" && <Alert variant="warning" className="tw-mt-2 tw-mb-2">Ten mail może pasować do kilku pism - przypisz właściwe ręcznie poniżej.</Alert>}
    </>;
    const letterLinks = <>
        {linked.length ? <ul className="tw-list-none tw-p-0 tw-m-0 tw-grid tw-gap-ps-4">{linked.filter(letter => letter.role !== "THREAD").map(letter => <li key={letter.id}>
            {mailLettersText([letter])[0]}
            {!locked.has(letter.id) && <Button size="sm" variant="link" disabled={busy} aria-label={`Odepnij pismo ${letterNumber(letter.number)}`}
                onClick={() => void run(() => setMessageLetter(message.id, letter.id, { unlink: true }))}>Odepnij</Button>}
        </li>)}{mailLettersText(linked.filter(letter => letter.role === "THREAD")).map(text => <li key={text}>{text}</li>)}</ul> : <p className="tw-text-ps-text-secondary tw-m-0">Ten mail nie jest powiązany z żadnym pismem.</p>}
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-ps-8 tw-mt-ps-12">
            <Form.Select size="sm" className="tw-w-auto tw-text-ps-sm" aria-label="Jak mail wiąże się z pismem" value={role} disabled={busy}
                onChange={event => setRole(event.target.value as typeof role)}>
                <option value="CARRIES">Mail zawiera pismo</option>
                <option value="ABOUT">Mail dotyczy pisma</option>
            </Form.Select>
            <div className="tw-min-w-0 tw-flex-1"><RecordPicker options={letters} placeholder="Przypisz pismo…" disabled={busy}
                label={item => `${item.number}${item.description ? ` - ${item.description}` : ""}`}
                onPick={item => void run(() => setMessageLetter(message.id, item.id, { role }))} /></div>
        </div>
    </>;
    const casePicker = <RecordPicker options={cases} placeholder="Przypisz sprawę…" disabled={busy} label={caseLabel} autoFocus={panel?.assignCase}
        onPick={item => void run(() => setMessageCase(message.id, item.id))} />;
    const caseLink = <>
        Sprawa: {message._case ? <>
                            <Badge bg="secondary">{caseLabel(message._case)}</Badge>{" "}
                            {message._case.fromLetter
                                ? <small className="tw-text-ps-text-secondary">(z powiązanego pisma - zmienisz ją w piśmie)</small>
                                : <Button size="sm" variant="link" disabled={busy} onClick={() => void run(() => setMessageCase(message.id, null))}>Odepnij</Button>}
                        </> : <span className="tw-text-ps-text-secondary">brak</span>}
                        {casePicker}
    </>;
    const dialogs = preview && <AttachmentPreview {...preview} onClose={() => setPreview(null)} />;

    const privacyPrompt = canManagePrivacy() && confirmPrivacy && <div ref={confirmation} className="tw-my-ps-16">
        <Alert variant="secondary">
            <strong>{message.confidential ? "Zdjąć poufność z całej rozmowy?" : "Oznaczyć całą rozmowę jako poufną?"}</strong>
            <p className="tw-py-ps-8">{message.confidential
                ? "Rozmowę zobaczą także pozostałe osoby z dostępem do skrzynki. Powiązane pisma wrócą do ich rejestru. Przekazania zachowają własne oznaczenia."
                : "Rozmowę zobaczą tylko pracownicy i kierownicy ENVI oraz administratorzy. Dotyczy to też wcześniejszych wiadomości, przyszłych odpowiedzi, kopii w Wysłanych i pism z tej rozmowy. Oznaczymy też wysłane przekazania, dalsze przekazania i ich szkice."}</p>
            <div className="tw-flex tw-gap-2">
                <Button size="sm" disabled={busy} onClick={() => void run(async () => {
                    await setConfidential(message.id, !message.confidential);
                    setConfirmPrivacy(false);
                })}>{message.confidential ? "Zdejmij poufność" : "Oznacz jako poufne"}</Button>
                <Button size="sm" variant="outline-secondary" disabled={busy} onClick={() => setConfirmPrivacy(false)}>Anuluj</Button>
            </div>
        </Alert>
    </div>;

    if (panel) {
        const footer = <>
            {replyFrom && actions.map(([kind, label], index) => <button key={kind} type="button" disabled={busy} title={`Ze skrzynki ${replyFrom.address}`}
                className={index ? "panel-ghost link" : psButtonClass("primary") + " panel-send"} onClick={() => void reply(kind)}>{label}</button>)}
            {canManagePrivacy() && !confirmPrivacy && <button type="button" className="panel-ghost link" disabled={busy}
                onClick={() => setConfirmPrivacy(true)}>{message.confidential ? "Zdejmij poufność" : "Oznacz jako poufne"}</button>}
            {canChangeVisibility && <button type="button" className="panel-ghost push" disabled={busy}
                title={visibility === "hide" ? "Ukryjesz ten mail dla wszystkich w PS. Na serwerze pocztowym nic się nie zmieni." : "Przywrócisz ten mail dla wszystkich w PS."}
                onClick={changeVisibility}>{visibility === "hide" ? "Ukryj" : "Przywróć"}</button>}
        </>;
        return <article>
            {error && <Alert variant="warning" className="tw-py-1">{error}</Alert>}
            {replyError && <Alert variant="warning">{replyError}</Alert>}
            {!message._case && <div className="panel-warn"><b>Ten mail nie ma sprawy.</b> Przypisz do sprawy:{casePicker}</div>}
            <dl className="panel-fields">
                <dt>Od</dt><dd>{message.from}<span className="feed-muted tw-float-right">{formatDate(message.date)}</span></dd>
                <dt>Do</dt><dd>{message.to}</dd>
                {message.cc && <><dt>DW</dt><dd>{message.cc}</dd></>}
                {message._mailbox && <><dt>Skrzynka</dt><dd>{message._mailbox.address}</dd></>}
            </dl>
            <ContactSuggestions key={message.id} messageId={message.id} />
            <h3 className="panel-subject">{message.subject || "(bez tematu)"}</h3>
            <div className="tw-flex tw-flex-wrap tw-gap-ps-6 tw-my-ps-8">
                <ConfidentialBadge confidential={message.confidential} />
                {statusPills.map(([tone, label]) => <span key={label} className={`${psStatusBase} ${psTone[tone]}`}>{label}</span>)}
            </div>
            {deletedFromServer && <Alert variant="secondary" className="tw-py-1">Ta wiadomość została usunięta z serwera poczty. PS zachował jej treść.</Alert>}
            <div className="mail-content">{content}</div>
            {attachments.length > 0 && <>
                <div className="panel-section"><h3>Załączniki <span>{attachments.length}</span></h3></div>
                {attachments.map(item => <div key={item.part} className="panel-file">
                    <FileKind name={item.filename} />
                    <span className="tw-min-w-0 tw-flex-1"><strong>{item.filename}</strong><span className="feed-muted tw-block">{formatSize(item.size)}</span></span>
                    {isPreviewable(item.contentType) && <button type="button" className="panel-ghost link"
                        onClick={() => setPreview({ url: attachmentUrl(message.id, item.part, "preview"), filename: item.filename })}>Podgląd</button>}
                    <button type="button" className="panel-ghost link" onClick={() => void download(item.part, item.filename)}>Pobierz</button>
                </div>)}
            </>}
            <section aria-label="Pisma i sprawa">
                <div className="panel-section"><h3>Pisma i sprawa</h3></div>
                {matchInfo}
                <div className="tw-my-2">{letterLinks}</div>
                {message._case && <div className="tw-my-2">{caseLink}</div>}
            </section>
            {privacyPrompt}
            {panel.footer && createPortal(footer, panel.footer)}
            {dialogs}
        </article>;
    }
    return (
        <Card className="tw-mb-2" style={{ overflowWrap: "anywhere" }}>
            <Card.Header as="button" type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="tw-flex tw-flex-wrap tw-justify-between tw-gap-2 tw-text-left tw-border-0">
                <span><ConfidentialBadge confidential={message.confidential} /> <strong>{message.subject || "(bez tematu)"}</strong><br /><small className="tw-text-ps-text-secondary">{message.from}</small>
                    {statusPills.length > 0 && <span className="tw-mt-ps-4 tw-flex tw-flex-wrap tw-gap-ps-6">
                        {statusPills.map(([tone, text]) => <span key={text} className={`${psStatusBase} ${psTone[tone]}`}>{text}</span>)}
                    </span>}</span>
                <small className="tw-text-ps-text-secondary tw-whitespace-nowrap">{formatDate(message.date)}</small>
            </Card.Header>
            {open && <Card.Body>
                {canManagePrivacy() && !confirmPrivacy && <Button size="sm" variant="outline-secondary" disabled={busy}
                    onClick={() => setConfirmPrivacy(true)}>{message.confidential ? "Zdejmij poufność" : "Oznacz jako poufne"}</Button>}
                {privacyPrompt}
                <div className="tw-text-ps-sm tw-mb-2">
                    <div><strong>Do:</strong> {message.to}</div>
                    {message.cc && <div><strong>DW:</strong> {message.cc}</div>}
                    {message._mailbox && <div><strong>Skrzynka:</strong> {message._mailbox.address}</div>}
                </div>
                {deletedFromServer && <Alert variant="secondary" className="tw-py-1">Ta wiadomość została usunięta z serwera poczty. PS zachował jej treść.</Alert>}
                {canChangeVisibility &&
                    <div className="tw-mb-ps-12">
                        <p className="tw-mb-ps-4">{visibility === "hide"
                            ? "Ukryjesz ten mail dla wszystkich w PS. Możesz go przywrócić: Pisma → Filtry → Ukryte maile. Na serwerze pocztowym nic się nie zmieni."
                            : "Przywrócisz ten mail dla wszystkich w PS."}</p>
                        <Button size="sm" variant="outline-secondary" disabled={busy} onClick={changeVisibility}>{visibility === "hide" ? "Ukryj" : "Przywróć"}</Button>
                    </div>}
                {replyFrom && <div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-2">
                    <div className="tw-w-full tw-text-ps-sm [overflow-wrap:anywhere]">Odpowiesz ze skrzynki: <bdi>{replyFrom.address}</bdi></div>
                    {actions.map(([kind, label]) => <Button key={kind} size="sm" variant="outline-primary"
                        disabled={busy} onClick={() => void reply(kind)}>{label}</Button>)}
                </div>}
                {error && <Alert variant="warning" className="tw-py-1">{error}</Alert>}
                {replyError && <Alert variant="warning">{replyError}</Alert>}
                {content}
                {attachments.length > 0 && <div className="tw-mt-2">
                    <strong>Załączniki</strong>
                    {attachments.map(item => <div key={item.part} className="tw-flex tw-flex-wrap tw-gap-2 tw-items-center">
                        <span>{item.filename}</span><small className="tw-text-ps-text-secondary">{formatSize(item.size)}</small>
                        {isPreviewable(item.contentType) && <Button size="sm" variant="outline-secondary"
                            onClick={() => setPreview({ url: attachmentUrl(message.id, item.part, "preview"), filename: item.filename })}>Podgląd</Button>}
                        <Button size="sm" variant="outline-primary" onClick={() => void download(item.part, item.filename)}>Pobierz</Button>
                    </div>)}
                </div>}
                <section className="tw-mt-4 tw-border-0 tw-border-t-ps tw-border-solid tw-border-ps-border tw-pt-2" aria-label="Pisma i sprawa">
                    <strong>Pisma i sprawa</strong>
                    {matchInfo}
                    <div className="tw-my-2">{letterLinks}</div>
                    <div className="tw-my-2">{caseLink}</div>
                </section>
            </Card.Body>}
            {dialogs}
        </Card>
    );
}
