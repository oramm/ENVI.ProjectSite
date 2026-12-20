import React, { useEffect, useState } from "react";
import { Offcanvas } from "react-bootstrap";
import { Link } from "react-router-dom";
import { MailboxSyncStatus } from "./correspondenceApi";
import { Dispatch, dispatchApi, dispatchError, dispatchPath } from "./dispatchApi";
import { FeedRow, LetterRow, rowDelivery, visibleLetterStatus } from "./feed";
import { DeliveryBadges } from "./DeliveryBadges";
import { MessageView } from "./MessageView";
import { psButtonClass } from "../View/psAppearance";
import { LetterStatusBadge } from "../View/Resultsets/CommonComponents";

export function formatTime(value?: string | null, dayOnly = false) {
    if (!value || value.startsWith("0001-01-01")) return "Brak daty";
    return new Date(value).toLocaleString("pl-PL", { dateStyle: "short", timeStyle: dayOnly ? undefined : "short", timeZone: "Europe/Warsaw" });
}

function DispatchDetails({ id, inThread }: { id: number; inThread?: boolean }) {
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
    return <section className="tw-mb-ps-16">
        <strong>{item.subject || "(bez tematu)"}</strong>
        <div className="tw-flex tw-flex-wrap tw-gap-ps-4"><DeliveryBadges delivery={item} /> {item.sentAt && formatTime(item.sentAt)}</div>
        <div>Od: {item.fromAddress}</div>
        <div>Do: {item.to.map(address => address.address).join(", ") || "Brak adresatów"}</div>
        {!!item.cc.length && <div>DW: {item.cc.map(address => address.address).join(", ")}</div>}
        {item.letter && <div>Pismo {item.letter.number} · {item.letter.description}</div>}
        {item.repliesToLetter && <div>Odpowiedź na pismo {item.repliesToLetter.number}</div>}
        {(!inThread || item.state === "DRAFT" || item.state === "SENDING") && <p className="tw-whitespace-pre-wrap">{item.bodyText}</p>}
        <Link to={dispatchPath(id)}>{item.state === "DRAFT" ? "Otwórz szkic" : "Szczegóły wysyłki"}</Link>
    </section>;
}

function LetterDetails({ row, threadBody }: { row: LetterRow; threadBody?: number }) {
    const delivery = rowDelivery(row);
    const status = visibleLetterStatus(row);
    // Przy SENDING serwer może zestawić nową próbę ze starszą kopertą.
    const inThread = threadBody !== undefined && threadBody === row.envelope?.id && delivery?.state !== "SENDING"
        ? delivery?.id : undefined;
    const [ids, setIds] = useState<number[]>();
    const [error, setError] = useState("");
    useEffect(() => {
        let current = true;
        dispatchApi.list(row.id).then(items => {
            if (current) setIds(items.map(item => item.id));
        }).catch(e => { if (current) setError(dispatchError(e)); });
        return () => { current = false; };
    }, [row.id]);
    return <>
        <h3 className="tw-text-base">{row.letter.description}</h3>
        {status && <LetterStatusBadge appearance="ps" status={status} />}
        <h3 className="tw-text-base tw-mt-ps-16">Wysyłki i szkice</h3>
        {error && <p role="alert">{error}</p>}
        {!ids && !error && <p role="status">Sprawdzam wysyłki…</p>}
        {ids?.length === 0 && !delivery && !row.draft && <p>Brak dostępnych wysyłek z PS.</p>}
        {[...new Set([...(delivery ? [delivery.id] : []), ...(ids ?? []), ...(row.draft ? [row.draft.id] : [])])].map(id => <DispatchDetails key={id} id={id} inThread={id === inThread} />)}
    </>;
}

export function FeedDrawer({ row, boxes, needsAction, close, onChanged }: {
    row: FeedRow; boxes: MailboxSyncStatus[]; needsAction?: boolean; close: () => void; onChanged: () => void;
}) {
    const delivery = rowDelivery(row);
    const [threadBody, setThreadBody] = useState<number>();
    const mail = row.kind === "mail" ? { id: row.id, ...row.mail } : row.kind === "letter" ? row.envelope : undefined;
    const title = row.kind === "letter" ? "Pismo " + (row.letter.number ?? "bez numeru") :
        row.kind === "mail" ? "Mail · " + (row.mail.subject || "(bez tematu)") : row.dispatch.state === "DRAFT" ? "Szkic" : "Wysyłka";
    return <Offcanvas show placement="end" onHide={close} aria-labelledby="feed-title" className="feed-drawer tw-font-ps tw-text-ps-base">
        <Offcanvas.Header className="tw-gap-ps-12">
            <Offcanvas.Title as="h2" id="feed-title">{title}</Offcanvas.Title>
            <button type="button" className={psButtonClass("outline-primary")} onClick={close}>Zamknij</button>
        </Offcanvas.Header>
        <Offcanvas.Body>
            {row.kind !== "mail" && <p>{delivery?.state === "SENDING" && "Przejęto do wysyłki · "}{formatTime(row.date, row.kind === "letter" && !mail && !delivery)}</p>}
            {row.kind === "letter" && <LetterDetails row={row} threadBody={threadBody} />}
            {row.kind === "dispatch" && delivery && <DispatchDetails id={delivery.id} />}
            {row.kind === "mail" && delivery && <div className="tw-flex tw-flex-wrap tw-gap-ps-8 tw-mb-ps-12">
                <DeliveryBadges delivery={delivery} />
                <Link to={dispatchPath(delivery.id)}>Szczegóły wysyłki</Link>
            </div>}
            {mail && <>
                {row.kind === "letter" && <h3 className="tw-text-base tw-mt-ps-16">Wiadomość i odpowiedzi</h3>}
                <MessageView onThreadBody={row.kind === "letter" ? setThreadBody : undefined} messageId={mail.id} viewedMailboxId={mail.mailboxId} mailboxes={boxes}
                    appearance="ps" inMailDrawer={row.kind === "mail"} needsAction={needsAction} onChanged={onChanged} />
            </>}
        </Offcanvas.Body>
    </Offcanvas>;
}
