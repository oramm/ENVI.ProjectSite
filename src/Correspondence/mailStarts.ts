import { MailboxSyncStatus, setMessageHidden } from "./correspondenceApi";
import { Dispatch, dispatchApi, dispatchError } from "./dispatchApi";
import type { FeedRow, LetterRow } from "./feed";
import { projectOf } from "./FeedContext";
import type { FeedActions } from "./FeedItem";
import type { SendProblem } from "./FeedPanel";
import { isApproved, isSent } from "./feedText";

const unavailable = (e: unknown) => (e as { status?: number }).status === 404;

/** Czynności, które zakładają szkic dla pozycji listy. `start` tworzy go i otwiera; `problem` mówi, dlaczego się nie da. */
export function mailStarts({ boxes, start, problem, openDispatch }: {
    boxes?: MailboxSyncStatus[]; start: (row: FeedRow, create: () => Promise<{ id: number } | undefined>) => void;
    problem: (row: LetterRow, kind: SendProblem) => void; openDispatch: FeedActions["openDispatch"];
}): Pick<FeedActions, "canSendFrom" | "hasMailbox" | "sendLetter" | "resend" | "writeAbout" | "replyToLetter" | "reply"> {
    const senders = (row: FeedRow) => boxes?.filter(box => box.canDispatch && box.projectOurId && box.projectOurId === projectOf(row)) ?? [];
    /** Projekt może mieć kilka skrzynek, a skrzynka może obsługiwać tylko jeden kontrakt, więc bierzemy pierwszą przyjętą przez serwer. */
    async function newMail(row: LetterRow, extra: object = {}) {
        for (const box of senders(row)) {
            try { return await dispatchApi.create({ kind: "NEW", mailboxId: box.id, regardingLetterId: row.id, ...extra }); }
            catch (e) { if (!unavailable(e)) throw e; }
        }
        problem(row, "MAILBOX");
    }
    async function formal(row: LetterRow) {
        try { return await dispatchApi.create({ letterId: row.id }); }
        catch (e) {
            if (!unavailable(e)) throw e;
            problem(row, "MAILBOX");
        }
    }
    return {
        canSendFrom: mailboxId => !!boxes?.some(box => box.id === mailboxId && box.canDispatch),
        hasMailbox: row => boxes && senders(row).length > 0,
        sendLetter: row => {
            const { delivery } = row;
            if (delivery) openDispatch(delivery.id, row);
            else if (!isApproved(row.letter.status) && !isSent(row.letter.status)) problem(row, "UNAPPROVED");
            else if (boxes && !senders(row).length) problem(row, "MAILBOX");
            else start(row, () => formal(row));
        },
        resend: row => start(row, async () => {
            const id = row.delivery?.id ?? (await dispatchApi.list(row.id))[0]?.id;
            // Pismo wysłane poza PS nie ma jeszcze żadnej wysyłki, więc powstaje pierwsza.
            if (!id) return formal(row);
            const last = await dispatchApi.get(id);
            if (last.state !== "SENT") return last;
            const addresses = (items: Dispatch["to"]) => items.map(item => item.address).join(", ");
            return newMail(row, { to: addresses(last.to), cc: addresses(last.cc), subject: last.subject, bodyText: last.bodyText,
                selection: last.attachments.flatMap(pin => pin.kind === "DRIVE" && !pin.unavailable ? [{ key: "DRIVE:" + pin.gdFileId }] : []) });
        }),
        writeAbout: row => start(row, () => newMail(row)),
        replyToLetter: row => start(row, async () => {
            const box = row.envelope && boxes?.some(item => item.id === row.envelope!.mailboxId && item.canDispatch);
            return box ? dispatchApi.create({ sourceMailId: row.envelope!.id, mailboxId: row.envelope!.mailboxId, kind: "REPLY" }) : newMail(row);
        }),
        reply: (row, sourceMailId, mailboxId, kind) => start(row, () => dispatchApi.create({ sourceMailId, mailboxId, kind })),
    };
}

/** Ukrywa mail albo go przywraca; oddaje komunikat dla osoby, a w błędzie jej tekst. */
export async function hideMail(id: number, hidden: boolean) {
    try { await setMessageHidden(id, hidden); }
    catch (e) { throw new Error((e as { status?: number }).status === 409 ? "Tego maila nie można ukryć, bo jest powiązany z pismem lub wysyłką." : dispatchError(e)); }
    return hidden ? "Ukryto mail dla wszystkich w PS. Znajdziesz go w: Filtry, Ukryte maile." : "Przywrócono mail.";
}
