import React, { useEffect, useState } from "react";
import { Offcanvas } from "react-bootstrap";
import { Link } from "react-router-dom";
import { MailboxSyncStatus } from "./correspondenceApi";
import { Dispatch, dispatchApi, dispatchError, dispatchPath } from "./dispatchApi";
import { DraftSummary, NewMessage, RestoreDraft } from "./DraftActions";
import { fetchLetter, Delivery, FeedRow, LetterRow, rowDelivery, visibleLetterStatus } from "./feed";
import { DeliveryBadges } from "./DeliveryBadges";
import { useMailAccess } from "./MailAccess";
import { SentActions } from "./SentActions";
import { MessageView } from "./MessageView";
import { psButtonClass } from "../View/psAppearance";
import { LetterStatusBadge } from "../View/Resultsets/CommonComponents";

import { DeliveryProof, deliveryTime, formatTime } from "./DeliveryProof";
export { formatTime } from "./DeliveryProof";

function DispatchDetails({ id, inThread, boxes, expected, copyId, proofOnly }: { expected?: Delivery; copyId?: number; id: number; proofOnly?: boolean; inThread?: boolean; boxes?: MailboxSyncStatus[] }) {
    const [item, setItem] = useState<Dispatch>();
    const [error, setError] = useState("");
    useEffect(() => {
        let current = true;
        dispatchApi.get(id).then(data => { if (current) setItem(data); })
            .catch(e => { if (current) setError(dispatchError(e)); });
        return () => { current = false; };
    }, [id]);
    if (error) return <p role="alert">{error}</p>;
    if (!item) return <p role="status">Ładuję wysyłkę…</p>;
    const sameAttempt = expected?.id === item.id && expected.attempt != null && expected.attempt === item.attempt;
    const sameCopy = sameAttempt && copyId != null && item.incomingMailId === copyId;
    if (proofOnly && !sameCopy) return <p role="status">Nie potwierdzono powiązania tej kopii z bieżącą próbą. Odśwież listę.</p>;
    const time = deliveryTime(item) ?? (sameAttempt ? expected?.sentAt : null);
    if (proofOnly) return <DeliveryProof item={item} />;
    return <section className="tw-mb-ps-16 tw-grid tw-gap-ps-12">
        <strong>{item.subject || "(bez tematu)"}</strong>
        <div className="tw-flex tw-flex-wrap tw-gap-ps-8">
            <DeliveryBadges delivery={item} />
            {item.state === "SENT" && <span>Tylko do odczytu</span>}
        </div>
        <dl className="delivery-fields">
            <dt>Od</dt><dd>{item.fromName} {item.fromAddress}</dd>
            <dt>Do</dt><dd>{item.to.map(address => address.address).join(", ") || "Brak adresatów"}</dd>
            {!!item.cc.length && <><dt>DW</dt><dd>{item.cc.map(address => address.address).join(", ")}</dd></>}
            {time && <><dt>{item.state === "SENT" ? "Wysłano" : "Próba"}</dt><dd><time dateTime={time}>{formatTime(time)}</time></dd></>}
        </dl>
        <DeliveryProof item={item} />
        {item.regardingLetter && <div>Dotyczy pisma {item.regardingLetter.number} {item.regardingLetter.description}</div>}
        {item.letter && <div>Pismo formalne {item.letter.number} · {item.letter.description}</div>}
        {item.repliesToLetter && <div>Odpowiedź na pismo {item.repliesToLetter.number}</div>}
        {boxes && <SentActions item={item} allowed={boxes.some(box => box.id === item.mailboxId && box.canDispatch)} />}
        {(!sameCopy || !inThread || item.state === "DRAFT" || item.state === "SENDING") && <p className="delivery-body tw-whitespace-pre-wrap">{item.bodyText}{item.footer}</p>}
        <Link to={dispatchPath(id)}>{item.state === "DRAFT" ? "Otwórz szkic" : item.state === "TO_CLARIFY" ? "Sprawdź wynik i zdecyduj" : "Szczegóły wysyłki"}</Link>
    </section>;
}

function LetterDetails({ row, threadBody }: { row: LetterRow; threadBody?: number }) {
    const delivery = rowDelivery(row);
    const status = visibleLetterStatus(row);
    // Przy SENDING serwer może zestawić nową próbę ze starszą kopertą.
    const inThread = threadBody !== undefined && threadBody === row.envelope?.id && delivery?.state !== "SENDING"
        ? delivery?.id : undefined;
    const { revision, refresh } = useMailAccess();
    const initialRevision = React.useRef(revision);
    const [detail, setDetail] = useState<LetterRow>(row);
    const [opened, setOpened] = useState<number>();
    useEffect(() => {
        if (row.drafts && initialRevision.current === revision) return;
        const controller = new AbortController();
        fetchLetter(row.id, controller.signal).then(result => {
            if (!controller.signal.aborted && result.id === row.id) setDetail(result);
        }).catch(e => { if (!controller.signal.aborted) setError(dispatchError(e)); });
        return () => controller.abort();
    }, [row, revision]);
    const [ids, setIds] = useState<number[]>();
    const [error, setError] = useState("");
    useEffect(() => {
        let current = true;
        dispatchApi.list(row.id).then(items => {
            if (current) setIds(items.filter(item => item.state !== "DRAFT").map(item => item.id));
        }).catch(e => { if (current) setError(dispatchError(e)); });
        return () => { current = false; };
    }, [row.id]);
    return <>
        <h3 className="tw-text-base">{row.letter.description}</h3>
        {status && <LetterStatusBadge appearance="ps" status={status} />}
        <div className="tw-my-ps-16"><NewMessage regardingLetterId={row.id} /></div>
        {!!detail.drafts?.length && <>
            <h3 className="tw-text-base">Szkice do tego pisma ({detail.drafts.length})</h3>
            {detail.drafts.map(draft => <div key={draft.id} className="tw-mb-ps-12">
                <Link to={dispatchPath(draft.id)}>{draft.subject || "(bez tematu)"}</Link> · {formatTime(draft.date)}
                <DraftSummary item={draft} />
            </div>)}
        </>}
        {!!detail.regardingMails?.length && <>
            <h3 className="tw-text-base">Maile robocze ({detail.regardingMails.length})</h3>
            {detail.regardingMails.map(mail => <div key={mail.id} className="tw-mb-ps-12">
                <button className={psButtonClass("outline-primary")} aria-expanded={opened === mail.id}
                    onClick={() => setOpened(opened === mail.id ? undefined : mail.id)}>{mail.subject || "(bez tematu)"}</button>
                {" · "}{formatTime(mail.date)}
                {opened === mail.id && <MessageView messageId={mail.id} viewedMailboxId={mail.mailboxId}
                    appearance="ps" onChanged={() => { setOpened(id => id === mail.id ? undefined : id); refresh(); }} />}
            </div>)}
        </>}
        <h3 className="tw-text-base tw-mt-ps-16">Wysyłki formalne</h3>
        {error && <p role="alert">{error}</p>}
        {!ids && !error && <p role="status">Sprawdzam wysyłki…</p>}
        {ids?.length === 0 && !delivery && <p>Brak dostępnych wysyłek z PS.</p>}
        {[...new Set([...(delivery ? [delivery.id] : []), ...(ids ?? []), ...(detail.draft && detail.draftCount == null && !detail.drafts ? [detail.draft.id] : [])])].map(id => <DispatchDetails key={id} id={id} expected={delivery} copyId={row.envelope?.id} inThread={id === inThread} />)}
    </>;
}

export function FeedDrawer({ row, boxes, needsAction, close, onChanged }: {
    row: FeedRow; boxes: MailboxSyncStatus[]; needsAction?: boolean; close: () => void; onChanged: (notice?: string) => void;
}) {
    const delivery = rowDelivery(row);
    const { refreshFailed, refresh } = useMailAccess();
    const [threadBody, setThreadBody] = useState<number>();
    const mail = row.kind === "mail" ? { id: row.id, ...row.mail } : row.kind === "letter" ? row.envelope : undefined;
    const title = row.kind === "letter" ? "Pismo " + (row.letter.number ?? "bez numeru") :
        row.kind === "mail" ? "Mail · " + (row.mail.subject || "(bez tematu)") : row.dispatch.deletedAt ? "Kosz" : row.dispatch.state === "DRAFT" ? "Szkic" : "Wysyłka";
    return <Offcanvas show placement="end" onHide={close} aria-labelledby="feed-title" className="feed-drawer tw-font-ps tw-text-ps-base">
        <Offcanvas.Header className="tw-gap-ps-12">
            <Offcanvas.Title as="h2" id="feed-title">{title}</Offcanvas.Title>
            <button type="button" className={psButtonClass("outline-primary")} onClick={close}>Zamknij</button>
        </Offcanvas.Header>
        <Offcanvas.Body>
            {refreshFailed && <p role="alert">Nie udało się odświeżyć licznika szkiców. <button className={psButtonClass("outline-primary")} onClick={refresh}>Ponów</button></p>}
            {row.kind !== "mail" && !(row.kind === "dispatch" && row.dispatch.deletedAt) && !delivery?.sentAt && <p>{delivery?.state === "SENDING" && "Przejęto do wysyłki · "}{formatTime(row.date, row.kind === "letter" && !mail && !delivery)}</p>}
            {row.kind === "letter" && <LetterDetails row={row} threadBody={threadBody} />}
            {row.kind === "dispatch" && row.dispatch.deletedAt && <RestoreDraft id={row.id} item={row.dispatch} onChanged={onChanged} />}
            {row.kind === "dispatch" && !row.dispatch.deletedAt && delivery && <DispatchDetails id={delivery.id} boxes={boxes} expected={delivery} />}
            {row.kind === "mail" && delivery && <div className="tw-flex tw-flex-wrap tw-items-start tw-gap-ps-8 tw-mb-ps-12">
                <DeliveryBadges delivery={delivery} />
                {delivery.sentAt && <time dateTime={delivery.sentAt}>{formatTime(delivery.sentAt)}</time>}
                {(delivery.state === "SENT" || delivery.state === "TO_CLARIFY") && <DispatchDetails id={delivery.id} expected={delivery} copyId={row.id} proofOnly />}
                <div className="tw-w-full"><Link className={delivery.state === "TO_CLARIFY" ? psButtonClass("primary") : undefined} to={dispatchPath(delivery.id)}>{delivery.state === "TO_CLARIFY" ? "Sprawdź wynik i zdecyduj" : "Szczegóły wysyłki"}</Link></div>
            </div>}
            {mail && <>
                {row.kind === "letter" && <h3 className="tw-text-base tw-mt-ps-16">Wiadomość i odpowiedzi</h3>}
                {row.kind === "mail" && row.hiddenAt && <p>{row.hiddenByName && <>Ukrył(a): {row.hiddenByName}, </>}{formatTime(row.hiddenAt)}</p>}
                <MessageView deliveryAt={delivery?.state === "SENDING" ? undefined : delivery?.sentAt}
                    onThreadBody={row.kind === "letter" ? setThreadBody : undefined} messageId={mail.id} viewedMailboxId={delivery?.state !== "SENDING" ? delivery?.mailboxId ?? mail.mailboxId : mail.mailboxId}
                    olderCardMailboxId={delivery && delivery.state !== "SENDING" ? mail.mailboxId : undefined}
                    appearance="ps" inMailDrawer={row.kind === "mail"} needsAction={needsAction} onChanged={onChanged} />
            </>}
        </Offcanvas.Body>
    </Offcanvas>;
}
