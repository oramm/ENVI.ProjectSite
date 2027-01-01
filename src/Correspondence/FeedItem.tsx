import { canManagePrivacy, ConfidentialBadge } from "./MailPrivacy";
import React, { useState } from "react";
import { Dropdown } from "../View/ui";
import { lettersRepository } from "../Letters/LettersList/LettersController";
import { entitiesLabel, formatDate, isOverdue } from "../Letters/LettersList/LetterRowContent";
import { LetterModalBodyStatus } from "../Letters/LettersList/Modals/LetterModalBodiesPartial";
import { ExportOurLetterContractToPDFButton, LetterEditModalButton, RespondToLetterButton } from "../Letters/LettersList/Modals/LetterModalButtons";
import { LetterSignedBadge } from "../Letters/Signing/LetterSignedBadge";
import { SignOurLetterPdfButton, UploadSignedLetterButton } from "../Letters/Signing/SigningRowActions";
import { GeneralDeleteModalButton, PartialEditTrigger } from "../View/Modals/GeneralModalButtons";
import { LetterStatusBadge } from "../View/Resultsets/CommonComponents";
import { psButtonClass, psStatusBase, psTone } from "../View/psAppearance";
import { DeliveryBadges } from "./DeliveryBadges";
import type { ReplyKind } from "./dispatchApi";
import { DispatchInfo, FeedRow, LetterRow, RegisterLetter, reviewedOf, rowDelivery } from "./feed";
import { RowPlace } from "./FeedContext";
import { eventLabel, formatStamp, isApproved, isSent, letterNumber, mailLettersText, plural, rowName, rowSubject, senderName } from "./feedText";

/** Czynności na pozycji listy. Wykonuje je ekran, bo każda może wymagać zapisania otwartego szkicu. */
export type FeedActions = {
    /** Pracownik z pocztą: widzi maile, szkice i wysyłkę. */
    mail: boolean;
    /** Tylko odczyt pism (użytkownik zewnętrzny). */
    readOnly: boolean;
    canSendFrom: (mailboxId: number) => boolean;
    /** Czy projekt pozycji ma skrzynkę, z której ta osoba wyśle maila; `undefined` = jeszcze nie wiadomo. */
    hasMailbox?: (row: FeedRow) => boolean | undefined;
    select: (row: FeedRow, assignCase?: boolean, privacy?: boolean) => void;
    openDispatch: (id: number, row?: FeedRow) => void;
    /** Bez tej czynności pozycja nie ma „Pokaż powiązane”. */
    related?: (row: FeedRow) => void;
    sendLetter: (row: LetterRow) => void;
    resend: (row: LetterRow) => void;
    writeAbout: (row: LetterRow) => void;
    replyToLetter: (row: LetterRow) => void;
    reply: (row: FeedRow, mailId: number, mailboxId: number, kind: ReplyKind) => void;
    setHidden: (row: FeedRow, hidden: boolean) => void;
    /** Lista „Do przejrzenia”: „Przejrzane” stoi przy każdej pozycji. */
    queue?: boolean;
    setReviewed?: (row: FeedRow, reviewed: boolean) => void;
    removeDraft?: (row: FeedRow) => void;
    changed: (message?: string) => void;
    /** Pozycji już nie ma, więc jej panel się zamyka. */
    removed: (row: FeedRow, message: string) => void;
};

const paths = {
    out: "M21 3L10 14M21 3l-7 18-4-7-7-4z",
    in: "M12 3v11M7 10l5 5 5-5M4 20h16",
    mail: "M3 6h18v12H3zM3 7l9 7 9-7",
};
function RowIcon({ row }: { row: FeedRow }) {
    const name = row.kind !== "letter" ? "mail" : row.letter.isOur ? "out" : "in";
    return <svg className="feed-icon" aria-hidden="true" data-icon={name} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

const Pill = ({ tone = "neutral", children }: React.PropsWithChildren<{ tone?: keyof typeof psTone }>) =>
    <span className={`${psStatusBase} ${psTone[tone]}`}>{children}</span>;

/** Formularze pisma pracują na bieżącym elemencie rejestru, więc wskazujemy im pismo z tego wiersza. */
function pickLetter(item: RegisterLetter) {
    lettersRepository.publishItems([item], true);
    lettersRepository.addToCurrentItems(item.id);
}

export function LetterStatusEdit({ item, status = item.status, onChanged, children }: React.PropsWithChildren<{
    item: RegisterLetter; status?: string; onChanged: () => void;
}>) {
    return <span onClickCapture={event => { if (event.currentTarget.contains(event.target as Node)) pickLetter(item); }}>
        <PartialEditTrigger lazy modalProps={{
            initialData: { ...item, status } as RegisterLetter,
            modalTitle: `Edycja statusu pisma ${item.number}`,
            modalSubtitle: `Dotyczy: ${item.description}`,
            repository: lettersRepository,
            ModalBodyComponent: LetterModalBodyStatus,
            onEdit: onChanged,
            fieldsToUpdate: ["status"],
        }}>{children as JSX.Element}</PartialEditTrigger>
    </span>;
}

export function RowPills({ row, actions }: { row: FeedRow; actions: Pick<FeedActions, "readOnly" | "changed" | "queue"> }) {
    const delivery = rowDelivery(row);
    if (row.kind === "letter") {
        const { item, letter } = row;
        const status = <LetterStatusBadge status={letter.status || ""} />;
        return <>
            {item && letter.status && !actions.readOnly
                ? <LetterStatusEdit item={item} onChanged={() => actions.changed()}>
                    <button type="button" className="feed-status" title="Zmień status">{status}</button>
                </LetterStatusEdit> : status}
            {!!letter.isOur && <LetterSignedBadge letterId={row.id} />}
            {item?.addedToApprovedDocumentation && <Pill>Dokumentacja zatwierdzona</Pill>}
            {delivery && delivery.state !== "DRAFT" && (delivery.state !== "SENT" || delivery.copyState === "FAILED") && <DeliveryBadges delivery={delivery} />}
            {(!!row.draftCount || !!row.draft) && <Pill tone="draft">Szkice ({row.draftCount || 1})</Pill>}
        </>;
    }
    if (row.kind === "dispatch") {
        if (row.dispatch.deletedAt) return <Pill>W koszu</Pill>;
        return row.dispatch.state === "DRAFT" ? <Pill tone="draft">Roboczy</Pill> : <DeliveryBadges delivery={delivery!} />;
    }
    return <>
        {delivery ? <DeliveryBadges delivery={delivery} /> : <Pill>{row.mail.direction === "IN" ? "Odebrany" : "Wychodzący"}</Pill>}
        {row.attention && !actions.queue && <Pill tone="attention">Do przejrzenia</Pill>}
        {row.hiddenAt && <Pill>Ukryty</Pill>}
    </>;
}

/** „Do: … · DW: …” albo „Od: …”. */
export function rowPeople(row: FeedRow) {
    if (row.kind === "letter") {
        const main = entitiesLabel(row.item?._entitiesMain);
        const cc = entitiesLabel(row.item?._entitiesCc);
        return [main && `${row.letter.isOur ? "Do" : "Od"}: ${main}`, cc && `DW: ${cc}`].filter(Boolean).join(" · ");
    }
    if (row.kind === "mail") return row.mail.direction === "IN" ? "Od: " + senderName(row.mail.from) : "Do: " + (row.mail.to || "brak adresatów");
    const list = (items?: { address: string }[]) => items?.map(item => item.address).join(", ");
    return `Do: ${list(row.dispatch.to) || "brak adresatów"}${row.dispatch.cc?.length ? " · DW: " + list(row.dispatch.cc) : ""}`;
}

const person = (data?: { name?: string; surname?: string }) => [data?.name, data?.surname].filter(Boolean).join(" ");

function aboutLetter({ letterId, letterNumber: number, regardingLetterId, regardingLetterNumber }: Pick<DispatchInfo, "letterId" | "letterNumber" | "regardingLetterId" | "regardingLetterNumber">) {
    return letterId ? "Pismo formalne " + letterNumber(number) : regardingLetterId ? "Dotyczy pisma " + letterNumber(regardingLetterNumber) : "";
}

/** Daty, autor i powiązania pod tytułem. */
function RowMeta({ row }: { row: FeedRow }) {
    const parts: React.ReactNode[] = [];
    const delivery = rowDelivery(row);
    if (row.kind === "letter") {
        const { item } = row;
        const event = item?._lastEvent;
        const due = item?.responseDueDate;
        if (item?.creationDate) parts.push("Utworzono " + formatDate(item.creationDate));
        if (delivery?.state === "SENT" && delivery.sentAt) parts.push(<b>Wysłano mailem {formatStamp(delivery.sentAt)}</b>);
        else if (item?.registrationDate) parts.push(`${!item.isOur ? "Wpłynęło" : isSent(item.status) ? "Wysłano" : "Data wysłania"} ${formatDate(item.registrationDate)}`);
        if (due) parts.push(<span className={isOverdue(due) ? "feed-due" : undefined}>Odpowiedź do {formatDate(due)}</span>);
        if (event) parts.push(`${eventLabel(event.eventType)} ${formatStamp(event._lastUpdated)}`, person(event._editor));
        if (item?._isCreatedByAgent) parts.push("wpis założył agent");
        if (item?.relatedLetterNumber) parts.push(<b>odpowiedź na {item.relatedLetterNumber}</b>);
        if (item?.responseIKNumber) parts.push("odpowiedź IK: " + item.responseIKNumber);
    } else if (row.kind === "mail") {
        const { mail, context, messagesInThread, hiddenAt, hiddenByName } = row;
        const files = context?.attachmentCount;
        parts.push(formatStamp(delivery?.sentAt ?? row.date), files ? plural(files, "załącznik", "załączniki", "załączników") : "bez załączników",
            messagesInThread > 1 && plural(messagesInThread, "wiadomość", "wiadomości", "wiadomości") + " w wątku",
            ...mailLettersText(mail.letters),
            hiddenAt && `Ukryto ${formatStamp(hiddenAt)}${hiddenByName ? ", " + hiddenByName : ""}`);
    } else {
        const { dispatch } = row;
        const { deletedAt } = dispatch;
        parts.push(deletedAt ? `Usunięto ${formatStamp(deletedAt)}${dispatch.deletedByName ? ", " + dispatch.deletedByName : ""}`
            : dispatch.state === "DRAFT" ? "Zmieniono " + formatStamp(row.date) : formatStamp(delivery?.sentAt ?? row.date),
            deletedAt && "Przywróć do " + formatStamp(new Date(Date.parse(deletedAt) + 30 * 86400000).toISOString()),
            aboutLetter(dispatch), dispatch.author, dispatch.isByAgent ? "przygotował agent" : "");
    }
    const { reviewedAt, reviewedByName } = reviewedOf(row);
    if (reviewedAt) parts.push(`Przejrzane ${formatStamp(reviewedAt)}${reviewedByName ? ", " + reviewedByName : ""}`);
    return <div className="feed-muted">{parts.filter(Boolean).map((part, index) =>
        <React.Fragment key={index}>{index > 0 && " · "}{part}</React.Fragment>)}</div>;
}

export const documentUrl = (row: FeedRow) => row.kind === "letter" ? row.item?._documentOpenUrl : undefined;
export const folderUrl = (row: FeedRow) => row.kind === "letter" ? row.item?._gdFolderUrl : undefined;

const Item = ({ onClick, danger, children }: React.PropsWithChildren<{ onClick: () => void; danger?: boolean }>) =>
    <Dropdown.Item as="button" type="button" className={danger ? "danger" : undefined} onClick={onClick}>{children}</Dropdown.Item>;
const Open = ({ url, children }: React.PropsWithChildren<{ url?: string }>) =>
    url ? <Dropdown.Item href={url} target="_blank" rel="noopener noreferrer">{children}</Dropdown.Item> : null;

const Related = ({ row, actions }: { row: FeedRow; actions: FeedActions }) => actions.related ? <Item onClick={() => actions.related!(row)}>Pokaż powiązane</Item> : null;

/** Cofnąć może każdy, kto widzi pozycję: decyzja jest wspólna. */
function ReviewItem({ row, actions }: { row: Extract<FeedRow, { kind: "letter" | "mail" }>; actions: FeedActions }) {
    const { setReviewed } = actions;
    if (!actions.mail || !setReviewed) return null;
    if (row.attention) return <Item onClick={() => setReviewed(row, true)}>Przejrzane</Item>;
    return reviewedOf(row).reviewedAt ? <Item onClick={() => setReviewed(row, false)}>Cofnij „Przejrzane”</Item> : null;
}

function LetterMenu({ row, actions, refreshFiles }: { row: LetterRow; actions: FeedActions; refreshFiles?: () => void }) {
    const { item } = row;
    const isOur = !!row.letter.isOur;
    const sent = isSent(row.letter.status) || row.delivery?.state === "SENT";
    const edit = item && !actions.readOnly ? item : undefined;
    const common = edit && { dataObject: edit, layout: "menu" as const };
    // Okno edycji dodaje też pliki, więc panel pisma czyta je od nowa.
    const changed = () => { actions.changed(); refreshFiles?.(); };
    const write = actions.mail && <Item onClick={() => actions.writeAbout(row)}>Napisz o piśmie</Item>;
    return <>
        {isOur && (sent ? write : actions.mail && <Item onClick={() => actions.sendLetter(row)}>Wyślij mailem</Item>)}
        {!isOur && common && <RespondToLetterButton {...common} onAdded={letter => actions.changed(`Dodano pismo ${letterNumber(letter.number)}.`)} />}
        {!isOur && actions.mail && <Item onClick={() => actions.replyToLetter(row)}>Odpowiedz mailem</Item>}
        <ReviewItem row={row} actions={actions} />
        <Related row={row} actions={actions} />
        <Open url={documentUrl(row)}>Otwórz dokument</Open>
        {(!isOur || !sent) && write}
        {isOur && sent && actions.mail && <Item onClick={() => actions.resend(row)}>Wyślij ponownie mailem</Item>}
        {isOur && common && <SignOurLetterPdfButton {...common} />}
        {edit && <LetterEditModalButton modalProps={{ onEdit: changed, initialData: edit }} buttonProps={{ layout: "menu" }} />}
        <Open url={folderUrl(row)}>Otwórz folder</Open>
        {isOur && common && <>
            <RespondToLetterButton {...common} onAdded={letter => actions.changed(`Dodano pismo ${letterNumber(letter.number)}.`)} />
            <ExportOurLetterContractToPDFButton {...common} onExported={refreshFiles} />
            <UploadSignedLetterButton {...common} />
        </>}
        {edit && <div className="danger"><GeneralDeleteModalButton<RegisterLetter> buttonProps={{ layout: "menu" }} modalProps={{
            onDelete: () => actions.removed(row, `Usunięto pismo ${letterNumber(edit.number)}.`), modalTitle: `Usuwanie pisma ${letterNumber(edit.number)}`,
            initialData: edit, repository: lettersRepository,
        }} /></div>}
    </>;
}

function MailMenu({ row, actions }: { row: Extract<FeedRow, { kind: "mail" }>; actions: FeedActions }) {
    const reply = (kind: ReplyKind) => actions.reply(row, row.id, row.mail.mailboxId, kind);
    return <>
        {actions.canSendFrom(row.mail.mailboxId) && <>
            <Item onClick={() => reply("REPLY")}>Odpowiedz</Item>
            <Item onClick={() => reply("REPLY_ALL")}>Odpowiedz wszystkim</Item>
            <Item onClick={() => reply("FORWARD")}>Przekaż</Item>
        </>}
        <ReviewItem row={row} actions={actions} />
        <Related row={row} actions={actions} />
        {!row.context?.case && <Item onClick={() => actions.select(row, true)}>Przypisz do sprawy</Item>}
        {row.delivery && <Item onClick={() => actions.openDispatch(row.delivery!.id, row)}>Szczegóły wysyłki</Item>}
        {canManagePrivacy() && <Item onClick={() => actions.select(row, false, true)}>
            {row.mail.confidential ? "Zdejmij poufność" : "Oznacz jako poufne"}
        </Item>}
        <Item onClick={() => actions.setHidden(row, !row.hiddenAt)}>{row.hiddenAt ? "Przywróć" : "Ukryj"}</Item>
    </>;
}

function DispatchMenu({ row, actions }: { row: Extract<FeedRow, { kind: "dispatch" }>; actions: FeedActions }) {
    if (row.dispatch.deletedAt) return <Item onClick={() => actions.select(row)}>Przywróć</Item>;
    const draft = row.dispatch.state === "DRAFT";
    return <>
        <Item onClick={() => actions.openDispatch(row.id, row)}>{draft ? "Edytuj szkic" : "Szczegóły wysyłki"}</Item>
        <Related row={row} actions={actions} />
        {draft && row.dispatch.version != null && actions.removeDraft && <Item danger onClick={() => actions.removeDraft!(row)}>Usuń szkic</Item>}
    </>;
}

/** Menu „•••” pozycji, to samo na liście i w nagłówku panelu. */
export function RowMenu({ row, actions, inPanel, refreshFiles }: { row: FeedRow; actions: FeedActions; inPanel?: boolean; refreshFiles?: () => void }) {
    const [menu, setMenu] = useState(false);
    const [opened, setOpened] = useState(false);
    const name = `${rowName(row)}: ${rowSubject(row)}`;
    function toggle(show: boolean) {
        if (show) {
            if (row.kind === "letter" && row.item) pickLetter(row.item);
            setOpened(true);
        }
        setMenu(show);
    }
    return <Dropdown align="end" show={menu} onToggle={toggle} className={inPanel ? "feed-actions" : undefined}>
        <Dropdown.Toggle as="button" type="button" className={inPanel ? "panel-ghost" : "feed-button"} aria-label={(inPanel ? "Działania: " : "Akcje: ") + name}>•••</Dropdown.Toggle>
        <Dropdown.Menu className="feed-menu" popperConfig={{ strategy: "fixed" }}>
            {opened && (row.kind === "letter" ? <LetterMenu row={row} actions={actions} refreshFiles={refreshFiles} />
                : row.kind === "mail" ? <MailMenu row={row} actions={actions} /> : <DispatchMenu row={row} actions={actions} />)}
        </Dropdown.Menu>
    </Dropdown>;
}

/** Klawisz albo kliknięcie w oknie otwartym z wiersza przechodzi przez drzewo Reacta, ale nie leży w wierszu. */
const inside = (event: React.SyntheticEvent) => event.currentTarget.contains(event.target as Node);

export function FeedItem({ row, selected, relatedCount, actions, timeline, place }: {
    row: FeedRow; selected: boolean; relatedCount?: number; actions: FeedActions; timeline?: boolean;
    /** Zastępuje kontrakt i sprawę rejestrową tam, gdzie całą listę otwarto z jednej umowy. */
    place?: React.ReactNode;
}) {
    const name = `${rowName(row)}: ${rowSubject(row)}`;
    const delivery = rowDelivery(row);
    const document = documentUrl(row);
    return <li className={"feed-row" + (selected ? " selected" : "") + (timeline ? " timeline" : "")}
        onContextMenu={event => {
            if (!inside(event) || (event.target as Element).closest("a")) return;
            event.preventDefault();
            // Strzałki i Escape działają w menu tylko przy fokusie na jego przycisku.
            const toggle = event.currentTarget.querySelector<HTMLElement>(".feed-actions [aria-expanded]");
            toggle?.focus({ preventScroll: true });
            if (toggle?.getAttribute("aria-expanded") !== "true") toggle?.click();
        }}
        onClick={event => {
            if (!inside(event) || (event.target as Element).closest("a, button, .feed-actions") || window.getSelection()?.toString()) return;
            actions.select(row);
        }}>
        {timeline ? <span className="feed-dot" aria-hidden="true" /> : <RowIcon row={row} />}
        <div className="feed-main">
            <div className="feed-line">
                <strong>{rowName(row)}</strong>
                <RowPills row={row} actions={actions} />
                <ConfidentialBadge confidential={row.kind === "mail" ? row.mail.confidential : row.kind === "letter" ? row.letter.confidential : row.dispatch.confidential} />
                <span className="feed-muted">{rowPeople(row)}</span>
            </div>
            <button type="button" className="feed-title" data-row-key={row.key} aria-pressed={selected} onClick={() => actions.select(row)}>{rowSubject(row)}</button>
            {place ?? <RowPlace row={row} />}
            <RowMeta row={row} />
            {selected && (!timeline || document) && <div className="feed-line feed-below">
                {!timeline && actions.related && <button type="button" className={psButtonClass("outline-primary")} onClick={() => actions.related!(row)}>
                    Pokaż powiązane{relatedCount != null && ` (${relatedCount})`}</button>}
                {document && <a className="feed-button" href={document} target="_blank" rel="noopener noreferrer">Otwórz dokument</a>}
            </div>}
        </div>
        <div className="feed-actions">
            {actions.queue && actions.setReviewed && !timeline && row.kind !== "dispatch" && row.attention &&
                <button type="button" className={psButtonClass("outline-primary")} aria-label={"Przejrzane: " + name} title="Znika z „Do przejrzenia” wszystkim" onClick={() => actions.setReviewed!(row, true)}>Przejrzane</button>}
            {row.kind === "letter" && !!row.letter.isOur && actions.mail && (delivery?.state === "TO_CLARIFY"
                ? <button type="button" className={psButtonClass("outline-primary")} onClick={() => actions.openDispatch(delivery.id, row)}>Sprawdź wynik</button>
                : isApproved(row.letter.status) && (!delivery || delivery.state === "DRAFT") &&
                    <button type="button" className={psButtonClass("outline-primary")} onClick={() => actions.sendLetter(row)}>Wyślij mailem</button>)}
            <RowMenu row={row} actions={actions} />
        </div>
    </li>;
}
