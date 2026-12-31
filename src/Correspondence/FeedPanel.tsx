import React, { useEffect, useMemo, useState } from "react";
import { Alert } from "../View/ui";
import { letterSigningSource } from "../Letters/Signing/letterSigningSource";
import { entitiesLabel, formatDate } from "../Letters/LettersList/LetterRowContent";
import { RespondToLetterButton } from "../Letters/LettersList/Modals/LetterModalButtons";
import MainSetup from "../React/MainSetupReact";
import { SignPdfRowAction, UploadSignedRowAction } from "../Signing/SigningRowActions";
import { psButtonClass, psStatusBase, psTone } from "../View/psAppearance";
import { DeliveryBadges } from "./DeliveryBadges";
import { DeliveryProof } from "./DeliveryProof";
import { Dispatch, dispatchApi, dispatchError, DispatchSummary } from "./dispatchApi";
import { RestoreDraft } from "./DraftActions";
import { Delivery, FeedRow, fetchLetter, LetterRow, MailLetterRole, rowDelivery } from "./feed";
import { PanelPlace, PlaceFields } from "./FeedContext";
import { documentUrl, FeedActions, LetterStatusEdit, RowMenu, RowPills } from "./FeedItem";
import { eventLabel, formatStamp, isApproved, isSent, letterNumber, rowSubject, senderName } from "./feedText";
import { driveUrl, LetterComments, LetterFiles, LetterFilesState, openComments, Section, useLetterFiles } from "./LetterFiles";
import { useMailAccess } from "./MailAccess";
import { MessageView } from "./MessageView";
import { PanelFrame } from "./PanelFrame";

/** W panelu tak samo jak na liście: po przeczytaniu nie trzeba wracać do wiersza. */
function ReviewButton({ row, actions }: { row: FeedRow; actions: FeedActions }) {
    return actions.mail && actions.setReviewed && row.kind !== "dispatch" && row.attention
        ? <button type="button" className="panel-ghost link" title="Znika z „Do przejrzenia” wszystkim" onClick={() => actions.setReviewed!(row, true)}>Przejrzane</button> : null;
}

type PreviewProps = { row: FeedRow; actions: FeedActions; relatedCount?: number; onClose: () => void };
const primary = () => psButtonClass("primary") + " panel-send";

type Entry = { key: string; date?: string | null; subject: string; pill: React.ReactNode; note?: string; open: () => void };

/** Dlaczego mail stoi przy piśmie. */
const reasons: Record<MailLetterRole, string> = { CARRIES: "Zawiera to pismo", ABOUT: "Dotyczy tego pisma", THREAD: "Ta sama rozmowa" };

/** Szkice, wysyłki i wiadomości związane z pismem. */
function useLetterMails(row: LetterRow, actions: FeedActions) {
    const { revision } = useMailAccess();
    const [detail, setDetail] = useState<LetterRow>();
    const [sent, setSent] = useState<DispatchSummary[]>();
    const [error, setError] = useState("");
    useEffect(() => {
        if (!actions.mail) return;
        const controller = new AbortController();
        const { signal } = controller;
        setError("");
        Promise.all([fetchLetter(row.id, signal), dispatchApi.list(row.id)]).then(([letter, items]) => {
            if (signal.aborted) return;
            setDetail(letter);
            setSent(items.filter(item => item.state !== "DRAFT"));
        }).catch(e => { if (!signal.aborted) setError(dispatchError(e)); });
        return () => controller.abort();
    }, [row.id, row.delivery?.state, actions.mail, revision]);
    const source = detail ?? row;
    const delivery = source.delivery ?? row.delivery;
    const envelope = source.envelope;
    // Przy SENDING serwer może zestawić nową próbę ze starszą kopertą, więc pokazujemy je osobno.
    const merged = envelope && delivery?.state !== "SENDING" ? delivery : undefined;
    const mailRow = (mail: NonNullable<LetterRow["envelope"]>, proof?: Delivery): FeedRow =>
        ({ kind: "mail", key: "mail:" + mail.id, id: mail.id, date: mail.date, mail, messagesInThread: 1, delivery: proof,
            context: { projectOurId: row.item?._project?.ourId, contract: row.item?._cases?.[0]?._parent?._contract, case: row.item?._cases?.[0] } });
    const drafts = source.drafts ?? (source.draft ? [source.draft] : []);
    const entries: Entry[] = actions.mail ? [
        ...drafts.map(item => ({ key: "draft:" + item.id, date: item.date, subject: item.subject,
            pill: <span className={`${psStatusBase} ${psTone.draft}`}>Roboczy</span>, open: () => actions.openDispatch(item.id, row) })),
        ...(sent ?? []).filter(item => item.id !== merged?.id).map(item => ({ key: "dispatch:" + item.id, date: item.sentAt, subject: item.subject,
            pill: <DeliveryBadges delivery={item} />, open: () => actions.openDispatch(item.id, row) })),
        ...[...(envelope ? [{ ...envelope, role: "CARRIES" as const }] : []), ...(source.regardingMails ?? [])].map((mail, index) => {
            const proof = envelope && !index ? merged : undefined;
            return { key: "mail:" + mail.id, date: proof?.sentAt ?? mail.date, subject: mail.subject,
                pill: proof ? <DeliveryBadges delivery={proof} /> : <span className={`${psStatusBase} ${psTone.neutral}`}>{mail.direction === "IN" ? "Odebrany" : "Wychodzący"}</span>,
                note: [reasons[mail.role], mail.direction === "IN" ? "Od: " + senderName(mail.from) : [mail.to && "Do: " + mail.to, mail.cc && "DW: " + mail.cc].filter(Boolean).join(" · ")].filter(Boolean).join(" · "),
                open: () => actions.select(mailRow(mail, proof)) };
        }),
    ] : [];
    return { entries, drafts, delivery, error, loading: actions.mail && !detail && !error };
}

/** Podpisuje program ENVI Podpis z czytnikiem kart, a on działa tylko w Windows. */
const signsHere = () => /Windows/.test(navigator.userAgent);

function Unsigned({ files, canWrite, hasDraft }: { files: LetterFilesState; canWrite: boolean; hasDraft: boolean }) {
    const { data: comments, failed } = files.comments ?? {};
    return <div className="panel-warn tw-grid tw-gap-ps-6" role="note">
        <p>To pismo nie jest jeszcze podpisane. {signsHere() ? `Podpisz je, a PDF dołączy się sam${hasDraft ? " także do szkicu" : ""}.`
            : "Podpis kartą działa tylko na komputerze z Windows. Plik podpisany gdzie indziej możesz wgrać tutaj."}</p>
        {canWrite && <p>Możesz też wysłać projekt bez podpisu w mailu roboczym. Wybierz „Napisz o piśmie”.</p>}
        {!!comments?.length && <p><b>{openComments(comments.length)}. W PDF-ie do podpisu ich nie widać.</b></p>}
        {failed && <p><b>Nie sprawdzono komentarzy w dokumencie.</b></p>}
    </div>;
}

function LetterPreview({ row, actions, relatedCount, onClose }: PreviewProps & { row: LetterRow }) {
    const { item, letter } = row;
    const isOur = !!letter.isOur;
    const { entries, drafts, delivery, error, loading } = useLetterMails(row, actions);
    const files = useLetterFiles(row, () => actions.changed());
    const signing = useMemo(() => letterSigningSource(row.id, letter.number), [row.id, letter.number]);
    const { access } = useMailAccess();
    const event = item?._lastEvent;
    const document = documentUrl(row);
    const approved = isApproved(letter.status);
    const history = [
        item?.creationDate && "utworzono " + formatDate(item.creationDate),
        !isOur && item?.registrationDate && "wpłynęło " + formatDate(item.registrationDate),
        event && [`${eventLabel(event.eventType).toLowerCase()} ${formatStamp(event._lastUpdated)}`, event._editor?.name && `${event._editor.name} ${event._editor.surname ?? ""}`.trim()].filter(Boolean).join(", "),
        delivery?.state === "SENT" && delivery.sentAt && "wysłano mailem " + formatStamp(delivery.sentAt),
    ].filter(Boolean).join(" · ");

    const waits = !isSent(letter.status) && (!delivery || delivery.state === "DRAFT");
    const toSign = files.canSign && waits && files.signed === false;
    /** Z PS nie da się wysłać maila w tym projekcie. */
    const noMailbox = files.listed && (access === "denied" || actions.mail && actions.hasMailbox?.(row) === false);
    const canWrite = actions.mail && !noMailbox;
    const toMark = isOur && approved && waits && noMailbox && !!item && !actions.readOnly;
    const shown = [
        toSign && (signsHere() ? "sign" : "upload"),
        !isOur && files.listed && !actions.readOnly && !!item?._cases?.length && "respond",
        actions.mail && delivery?.state === "TO_CLARIFY" && "clarify",
        drafts.length > 0 && "draft",
        isOur && canWrite && approved && !delivery && !drafts.length && "send",
        toMark && "mark",
        !isOur && canWrite && "reply",
        !actions.mail && document && !files.listed && "document",
        canWrite && "write",
    ].filter(Boolean);
    // Główny jest pierwszy. Zanim wiadomo, czy pismo ma podpis, nie wyróżniamy żadnego, żeby przycisk nie zmienił się pod palcem.
    const main = files.canSign && waits && files.signed === undefined ? undefined : shown[0];
    const button = (key: string, label: string, onClick: () => void) => shown.includes(key)
        && <button type="button" className={key === main ? primary() : "panel-ghost link"} onClick={onClick}>{label}</button>;

    return <PanelFrame title={"Pismo " + letterNumber(letter.number)} context={<PanelPlace row={row} />} onClose={onClose} tools={<RowMenu row={row} actions={actions} inPanel refreshFiles={files.refresh} />} footer={<>
        {/* Okna podpisu zostają zamontowane także po podpisie, żeby osoba zobaczyła jego wynik. */}
        {files.canSign && <SignPdfRowAction source={signing} trigger={open => button("sign", "Podpisz", open)} />}
        {files.canSign && <UploadSignedRowAction source={signing} trigger={open => button("upload", "Wgraj podpisany", open)} />}
        {!isOur && item && <RespondToLetterButton dataObject={item} trigger={open => button("respond", "Odpowiedz pismem", open)}
            onAdded={added => actions.changed(`Dodano pismo ${letterNumber(added.number)}.`)} />}
        {button("clarify", "Sprawdź wynik", () => actions.openDispatch(delivery!.id, row))}
        {button("draft", "Otwórz szkic", () => actions.openDispatch(drafts[0].id, row))}
        {button("send", "Wyślij mailem", () => actions.sendLetter(row))}
        {toMark && <LetterStatusEdit item={item} status={MainSetup.OurLetterStatus.SENT} onChanged={() => actions.changed()}>
            <button type="button" className={main === "mark" ? primary() : "panel-ghost link"}>Oznacz jako wysłane</button></LetterStatusEdit>}
        {button("reply", "Odpowiedz mailem", () => actions.replyToLetter(row))}
        {shown.includes("document") && <a className={primary()} href={document} target="_blank" rel="noopener noreferrer">Otwórz dokument</a>}
        {button("write", "Napisz o piśmie", () => actions.writeAbout(row))}
        <ReviewButton row={row} actions={actions} />
        {actions.related && <button type="button" className="panel-ghost link push" onClick={() => actions.related!(row)}>Pokaż powiązane{relatedCount != null && ` (${relatedCount})`}</button>}
    </>}>
        {toSign && <Unsigned files={files} canWrite={canWrite} hasDraft={drafts.length > 0} />}
        {toMark && !toSign && <div className="panel-warn tw-grid tw-gap-ps-6" role="note">
            <p><b>W tym projekcie nie wyślesz maila z PS.</b> Projekt nie ma jeszcze skrzynki w PS albo nie masz do niej dostępu.</p>
            <p>Pobierz {files.signedFile ? "podpisany PDF" : "pismo"} z Dysku i wyślij z Outlooka. Potem wróć tutaj i wybierz „Oznacz jako wysłane”.</p>
            {files.signedFile && <p><a href={driveUrl(files.signedFile.gdFileId)} target="_blank" rel="noopener noreferrer">Otwórz podpisany PDF na Dysku</a></p>}
        </div>}
        <div className="feed-line"><span className={`${psStatusBase} ${psTone.neutral}`}>{isOur ? "Nasze pismo" : "Pismo przychodzące"}</span><RowPills row={row} actions={actions} /></div>
        <h3 className="panel-subject">{rowSubject(row)}</h3>
        <dl className="panel-fields">
            <dt>{isOur ? "Do" : "Od"}</dt><dd>{entitiesLabel(item?._entitiesMain) || "brak"}</dd>
            {!!item?._entitiesCc?.length && <><dt>DW</dt><dd>{entitiesLabel(item._entitiesCc)}</dd></>}
            {item?.relatedLetterNumber && <><dt>Odpowiedź na</dt><dd>Pismo {item.relatedLetterNumber}</dd></>}
            {item?.responseIKNumber && <><dt>Odpowiedź IK</dt><dd>Pismo {item.responseIKNumber}</dd></>}
            {item?.responseDueDate && <><dt>Odpowiedź do</dt><dd>{formatDate(item.responseDueDate)}</dd></>}
            <PlaceFields row={row} />
        </dl>
        <LetterFiles row={row} state={files} />
        <LetterComments row={row} state={files} />
        {actions.mail && <Section title="Maile tego pisma" count={entries.length}>
            {error && <p role="alert">{error}</p>}
            {loading && <p role="status" className="feed-muted">Sprawdzam maile…</p>}
            {!loading && !error && !entries.length && <p className="feed-muted">Nie ma maili ani szkiców do tego pisma.</p>}
            {entries.map(({ key, pill, date, subject, note, open }) => <button type="button" key={key} className="panel-mail" onClick={open}>
                <span className="feed-line">{pill}<span className="feed-muted">{formatStamp(date)}</span></span>
                <strong>{subject?.trim() || "(bez tematu)"}</strong>
                {note && <span className="feed-muted">{note}</span>}
            </button>)}
        </Section>}
        {history && <Section title="Historia"><p className="feed-muted">{history}</p></Section>}
    </PanelFrame>;
}

/** Dowód wysłania maila, którego kopię ze skrzynki właśnie widać. */
function MailDelivery({ delivery, mailId, open }: { delivery: Delivery; mailId: number; open: () => void }) {
    const [item, setItem] = useState<Dispatch>();
    const [error, setError] = useState("");
    const checked = delivery.state === "SENT" || delivery.state === "TO_CLARIFY";
    useEffect(() => {
        if (!checked) return;
        let current = true;
        setError("");
        dispatchApi.get(delivery.id).then(data => { if (current) setItem(data); }).catch(e => { if (current) setError(dispatchError(e)); });
        return () => { current = false; };
    }, [delivery.id, delivery.attempt, checked]);
    const same = item && item.incomingMailId === mailId && (delivery.attempt == null || delivery.attempt === item.attempt);
    return <div className="panel-box">
        <div className="feed-line"><DeliveryBadges delivery={delivery} />
            {delivery.sentAt && <time className="feed-muted" dateTime={delivery.sentAt}>{formatStamp(delivery.sentAt)}</time>}
            <button type="button" className="panel-ghost link" onClick={open}>{delivery.state === "TO_CLARIFY" ? "Sprawdź wynik i zdecyduj" : "Szczegóły wysyłki"}</button></div>
        {error && <p role="alert">{error}</p>}
        {item && (same ? <DeliveryProof item={item} /> : <p role="status">Nie potwierdzono powiązania tej kopii z bieżącą próbą. Odśwież listę.</p>)}
    </div>;
}

function MailPreview({ row, actions, assignCase, privacy, onClose }: PreviewProps & { row: Extract<FeedRow, { kind: "mail" }>; assignCase?: boolean; privacy?: boolean }) {
    const [footer, setFooter] = useState<HTMLElement | null>(null);
    const { mail, delivery } = row;
    return <PanelFrame title={mail.direction === "IN" ? "Mail od: " + senderName(mail.from) : "Mail wychodzący"} context={<PanelPlace row={row} />} onClose={onClose}
        footer={<><div className="panel-actions" ref={setFooter} /><ReviewButton row={row} actions={actions} /></>}>
        {row.hiddenAt && <p className="feed-muted">Ukryto {formatStamp(row.hiddenAt)}{row.hiddenByName && `, ${row.hiddenByName}`}</p>}
        {delivery && <MailDelivery delivery={delivery} mailId={row.id} open={() => actions.openDispatch(delivery.id, row)} />}
        <MessageView messageId={row.id} viewedMailboxId={delivery?.state !== "SENDING" ? delivery?.mailboxId ?? mail.mailboxId : mail.mailboxId}
            olderCardMailboxId={delivery && delivery.state !== "SENDING" ? mail.mailboxId : undefined}
            deliveryAt={delivery?.state === "SENDING" ? undefined : delivery?.sentAt}
            panel={{ footer, assignCase, privacy }} needsAction={row.attention} onChanged={() => actions.changed()} />
    </PanelFrame>;
}

export function RowPreview({ assignCase, privacy, ...props }: PreviewProps & { assignCase?: boolean; privacy?: boolean }) {
    const { row, actions, onClose } = props;
    if (row.kind === "letter") return <LetterPreview {...props} row={row} />;
    if (row.kind === "mail") return <MailPreview {...props} row={row} assignCase={assignCase} privacy={privacy} />;
    return <PanelFrame title="Szkic w koszu" context={<PanelPlace row={row} />} onClose={onClose}>
        <RestoreDraft id={row.id} item={row.dispatch} onChanged={message => { actions.changed(message); onClose(); }} />
    </PanelFrame>;
}

export type SendProblem = "UNAPPROVED" | "MAILBOX";

/** Pismo, którego nie da się od razu wysłać formalnie z PS (plansza „Sytuacje szczególne”). */
export function SendNotice({ row, problem, actions, onClose }: { row: LetterRow; problem: SendProblem; actions: FeedActions; onClose: () => void }) {
    const number = letterNumber(row.letter.number);
    const document = documentUrl(row);
    const project = row.item?._project?.ourId;
    return <PanelFrame title={"Wysyłka pisma " + number} context={<PanelPlace row={row} />} onClose={onClose}>
        {problem === "UNAPPROVED" ? <>
            <Alert variant="warning">Pismo {number} nie jest zatwierdzone. Możesz wysłać je roboczo, ale mail nie zmieni jego statusu.</Alert>
            <div className="feed-line">
                <button type="button" className={primary()} onClick={() => actions.writeAbout(row)}>Wyślij roboczo</button>
                <button type="button" className="feed-button" onClick={onClose}>Anuluj</button>
            </div>
        </> : <>
            <Alert variant="warning">{project ? `Skrzynka projektu ${project} nie wysyła` : "Skrzynka tego projektu nie wysyła"} jeszcze maili z PS albo nie masz do niej dostępu. Otwórz dokument i wyślij go z Outlooka.</Alert>
            <div className="feed-line">
                {document && <a className={psButtonClass("outline-primary")} href={document} target="_blank" rel="noopener noreferrer">Otwórz dokument</a>}
                {row.item && row.letter.isOur && !actions.readOnly && <LetterStatusEdit item={row.item} status={MainSetup.OurLetterStatus.SENT} onChanged={() => { actions.changed(); onClose(); }}>
                    <button type="button" className="feed-button">Oznacz jako wysłane</button>
                </LetterStatusEdit>}
            </div>
        </>}
    </PanelFrame>;
}
