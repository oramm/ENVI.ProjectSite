import React, { useEffect, useState } from "react";
import { Alert } from "../View/ui";
import { useLetterSignatures } from "../Letters/Signing/letterSignaturesStore";
import { entitiesLabel, formatDate } from "../Letters/LettersList/LetterRowContent";
import MainSetup from "../React/MainSetupReact";
import { SignableFile, SigningApi } from "../Signing/SigningApi";
import { psButtonClass, psStatusBase, psTone } from "../View/psAppearance";
import { DeliveryBadges } from "./DeliveryBadges";
import { DeliveryProof } from "./DeliveryProof";
import { FileKind } from "./DispatchAttachments";
import { Dispatch, dispatchApi, dispatchError, DispatchSummary } from "./dispatchApi";
import { RestoreDraft } from "./DraftActions";
import { Delivery, FeedRow, fetchLetter, LetterRow, rowDelivery } from "./feed";
import { PanelPlace, PlaceFields } from "./FeedContext";
import { documentUrl, FeedActions, folderUrl, LetterStatusEdit, RowPills } from "./FeedItem";
import { eventLabel, formatStamp, isApproved, letterNumber, rowSubject, senderName } from "./feedText";
import { useMailAccess } from "./MailAccess";
import { MessageView } from "./MessageView";
import { PanelFrame } from "./PanelFrame";

/** W panelu tak samo jak na liście: po przeczytaniu nie trzeba wracać do wiersza. */
function ReviewButton({ row, actions }: { row: FeedRow; actions: FeedActions }) {
    return actions.mail && actions.setReviewed && row.kind !== "dispatch" && row.attention
        ? <button type="button" className="panel-ghost link" title="Znika z „Do przejrzenia” wszystkim" onClick={() => actions.setReviewed!(row, true)}>Przejrzane</button> : null;
}

type PreviewProps = { row: FeedRow; actions: FeedActions; relatedCount?: number; onClose: () => void };
const driveUrl = (id: string) => "https://drive.google.com/open?id=" + encodeURIComponent(id);
const primary = () => psButtonClass("primary") + " panel-send";

function Section({ title, count, children }: React.PropsWithChildren<{ title: string; count?: number }>) {
    return <section aria-label={title}><div className="panel-section"><h3>{title}{!!count && <span> {count}</span>}</h3></div>{children}</section>;
}

/** Pliki naszego pisma z Dysku, a gdy ich listy nie ma, dokument i folder. */
function LetterFiles({ row }: { row: LetterRow }) {
    const listed = !!row.letter.isOur && MainSetup.isRoleAllowed(MainSetup.STAFF_ROLES);
    const [files, setFiles] = useState<SignableFile[]>();
    const [failed, setFailed] = useState(false);
    const signed = new Set(useLetterSignatures(listed ? row.id : undefined)?.signatures.map(item => item.signedGdFileId));
    useEffect(() => {
        if (!listed) return;
        let current = true;
        SigningApi.listSignableFiles(row.id).then(result => { if (current) setFiles(result.files ?? []); })
            .catch(() => { if (current) setFailed(true); });
        return () => { current = false; };
    }, [row.id, listed]);
    const document = documentUrl(row);
    const folder = folderUrl(row);
    if (!document && !folder && !files?.length) return null;
    return <Section title="Pliki" count={files?.length}>
        {files?.map(file => <div key={file.gdFileId} className="panel-file">
            <FileKind name={file.kind === "LETTER_DOC" ? "pismo.doc" : file.name} />
            <span className="tw-min-w-0 tw-flex-1"><a href={driveUrl(file.gdFileId)} target="_blank" rel="noopener noreferrer"><strong>{file.name}</strong></a>
                <span className="feed-muted tw-block">{file.kind === "LETTER_DOC" ? "Dokument pisma" : file.folderPath || "Folder pisma"}</span></span>
            {signed.has(file.gdFileId) && <span className={`${psStatusBase} ${psTone.success}`}>podpisane</span>}
        </div>)}
        {listed && !files && !failed && <p role="status" className="feed-muted">Ładuję pliki…</p>}
        {failed && <p className="feed-muted">Nie udało się odczytać listy plików.</p>}
        <div className="feed-line">
            {!files?.length && document && <a href={document} target="_blank" rel="noopener noreferrer">Otwórz dokument</a>}
            {folder && <a href={folder} target="_blank" rel="noopener noreferrer">Otwórz folder</a>}
        </div>
    </Section>;
}

type Entry = { key: string; date?: string | null; subject: string; pill: React.ReactNode; note?: string; open: () => void };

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
        ...[...(envelope ? [envelope] : []), ...(source.regardingMails ?? [])].map(mail => {
            const proof = mail === envelope ? merged : undefined;
            return { key: "mail:" + mail.id, date: proof?.sentAt ?? mail.date, subject: mail.subject,
                pill: proof ? <DeliveryBadges delivery={proof} /> : <span className={`${psStatusBase} ${psTone.neutral}`}>{mail.direction === "IN" ? "Odebrany" : "Wychodzący"}</span>,
                note: mail.direction === "IN" ? "Od: " + senderName(mail.from) : [mail.to && "Do: " + mail.to, mail.cc && "DW: " + mail.cc].filter(Boolean).join(" · "),
                open: () => actions.select(mailRow(mail, proof)) };
        }),
    ] : [];
    return { entries, drafts, delivery, error, loading: actions.mail && !detail && !error };
}

function LetterPreview({ row, actions, relatedCount, onClose }: PreviewProps & { row: LetterRow }) {
    const { item, letter } = row;
    const isOur = !!letter.isOur;
    const { entries, drafts, delivery, error, loading } = useLetterMails(row, actions);
    const event = item?._lastEvent;
    const document = documentUrl(row);
    const history = [
        item?.creationDate && "utworzono " + formatDate(item.creationDate),
        !isOur && item?.registrationDate && "wpłynęło " + formatDate(item.registrationDate),
        event && [`${eventLabel(event.eventType).toLowerCase()} ${formatStamp(event._lastUpdated)}`, event._editor?.name && `${event._editor.name} ${event._editor.surname ?? ""}`.trim()].filter(Boolean).join(", "),
        delivery?.state === "SENT" && delivery.sentAt && "wysłano mailem " + formatStamp(delivery.sentAt),
    ].filter(Boolean).join(" · ");
    const main = !actions.mail ? document && <a className={primary()} href={document} target="_blank" rel="noopener noreferrer">Otwórz dokument</a>
        : delivery?.state === "TO_CLARIFY" ? <button type="button" className={primary()} onClick={() => actions.openDispatch(delivery.id, row)}>Sprawdź wynik</button>
        : drafts.length ? <button type="button" className={primary()} onClick={() => actions.openDispatch(drafts[0].id, row)}>Otwórz szkic</button>
        : isOur && isApproved(letter.status) && !delivery ? <button type="button" className={primary()} onClick={() => actions.sendLetter(row)}>Wyślij mailem</button>
        : !isOur ? <button type="button" className={primary()} onClick={() => actions.replyToLetter(row)}>Odpowiedz mailem</button> : null;
    return <PanelFrame title={"Pismo " + letterNumber(letter.number)} context={<PanelPlace row={row} />} onClose={onClose} footer={<>
        {main}
        {actions.mail && <button type="button" className={main ? "panel-ghost link" : primary()} onClick={() => actions.writeAbout(row)}>Napisz o piśmie</button>}
        <ReviewButton row={row} actions={actions} />
        {actions.related && <button type="button" className="panel-ghost link push" onClick={() => actions.related!(row)}>Pokaż powiązane{relatedCount != null && ` (${relatedCount})`}</button>}
    </>}>
        <div className="feed-line"><RowPills row={row} actions={actions} /></div>
        <h3 className="panel-subject">{rowSubject(row)}</h3>
        <dl className="panel-fields">
            <dt>{isOur ? "Do" : "Od"}</dt><dd>{entitiesLabel(item?._entitiesMain) || "brak"}</dd>
            {!!item?._entitiesCc?.length && <><dt>DW</dt><dd>{entitiesLabel(item._entitiesCc)}</dd></>}
            {item?.relatedLetterNumber && <><dt>Odpowiedź na</dt><dd>Pismo {item.relatedLetterNumber}</dd></>}
            {item?.responseIKNumber && <><dt>Odpowiedź IK</dt><dd>Pismo {item.responseIKNumber}</dd></>}
            {item?.responseDueDate && <><dt>Odpowiedź do</dt><dd>{formatDate(item.responseDueDate)}</dd></>}
            <PlaceFields row={row} />
        </dl>
        <LetterFiles row={row} />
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
