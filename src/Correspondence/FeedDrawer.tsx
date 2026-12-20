import React, { useEffect, useState } from "react";
import { Offcanvas } from "react-bootstrap";
import { Link } from "react-router-dom";
import { MailboxSyncStatus } from "./correspondenceApi";
import { Dispatch, dispatchApi, dispatchError, dispatchPath } from "./dispatchApi";
import { FeedRow, LetterRow, rowDelivery } from "./feed";
import { DeliveryBadges } from "./DeliveryBadges";
import { MessageView } from "./MessageView";
import { LetterStatusBadge } from "../View/Resultsets/CommonComponents";

export function formatTime(value?: string | null, dayOnly = false) {
    if (!value || value.startsWith("0001-01-01")) return "Brak daty";
    return new Date(value).toLocaleString("pl-PL", { dateStyle: "short", timeStyle: dayOnly ? undefined : "short", timeZone: "Europe/Warsaw" });
}

function DispatchDetails({ id }: { id: number }) {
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
        <p className="tw-whitespace-pre-wrap">{item.bodyText}</p>
        <Link to={dispatchPath(id)}>{item.state === "DRAFT" ? "Otwórz szkic" : "Szczegóły wysyłki"}</Link>
    </section>;
}

function LetterDetails({ row }: { row: LetterRow }) {
    const delivery = rowDelivery(row);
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
        {row.letter.status && <LetterStatusBadge appearance="ps" status={row.letter.status} />}
        <h3 className="tw-text-base tw-mt-ps-16">Wysyłki i szkice</h3>
        {error && <p role="alert">{error}</p>}
        {!ids && !error && <p role="status">Sprawdzam wysyłki…</p>}
        {ids?.length === 0 && !delivery && !row.draft && <p>Brak dostępnych wysyłek z PS.</p>}
        {[...new Set([...(delivery ? [delivery.id] : []), ...(ids ?? []), ...(row.draft ? [row.draft.id] : [])])].map(id => <DispatchDetails key={id} id={id} />)}
    </>;
}

export function FeedDrawer({ row, boxes, needsAction, close, onChanged }: {
    row: FeedRow; boxes: MailboxSyncStatus[]; needsAction?: boolean; close: () => void; onChanged: () => void;
}) {
    const delivery = rowDelivery(row);
    const mail = row.kind === "mail" ? { id: row.id, ...row.mail } : row.kind === "letter" ? row.envelope : undefined;
    const title = row.kind === "letter" ? "Pismo " + (row.letter.number ?? "bez numeru") :
        row.kind === "mail" ? "Wiadomość" : row.dispatch.state === "DRAFT" ? "Szkic" : "Wysyłka";
    return <Offcanvas show placement="end" onHide={close} aria-labelledby="feed-title" className="feed-drawer tw-font-ps tw-text-ps-base">
        <Offcanvas.Header closeButton closeLabel="Zamknij"><Offcanvas.Title as="h2" id="feed-title">{title}</Offcanvas.Title></Offcanvas.Header>
        <Offcanvas.Body>
            <p>{delivery?.state === "SENDING" && "Przejęto do wysyłki · "}{formatTime(row.date, row.kind === "letter" && !mail && !delivery)}</p>
            {row.kind === "letter" && <LetterDetails row={row} />}
            {row.kind !== "letter" && delivery && <DispatchDetails id={delivery.id} />}
            {mail && <>
                <h3 className="tw-text-base tw-mt-ps-16">Wiadomość i odpowiedzi</h3>
                <MessageView messageId={mail.id} viewedMailboxId={mail.mailboxId} mailboxes={boxes}
                    appearance="ps" needsAction={needsAction} onChanged={onChanged} />
            </>}
        </Offcanvas.Body>
    </Offcanvas>;
}
