import MainSetup from "../React/MainSetupReact";
import ToolsFetch from "../React/Tools/ToolsFetch";
import type { Case, IncomingLetterContract, OtherContract, OurContract, OurLetterContract } from "../../Typings/bussinesTypes";
import { json } from "./correspondenceApi";
import type { DispatchSummary } from "./dispatchApi";

export const mailRoles = MainSetup.CONTRACT_SCOPED_ROLES.filter(role => !MainSetup.NO_PROJECT_MAIL_ROLES.includes(role));
export type FeedFilter = "ALL" | "LETTERS" | "MAIL" | "DRAFTS" | "ATTENTION" | "HIDDEN" | "TRASH";
export type RelatedMode = "CASE" | "DIRECT";
export type Criteria = {
    filter?: FeedFilter; searchText?: string; projectOurId?: string; contractId?: number; caseId?: number;
    direction?: "IN" | "OUT"; dateFrom?: string; dateTo?: string; withoutLetter?: boolean;
    /** „Moje projekty”: przypisane i ulubione, listę zna serwer. */
    mine?: boolean; onlyLetters?: boolean;
    statuses?: string[]; entityIds?: number[]; documentation?: "APPROVED" | "REMAINING";
    related?: { kind: FeedRow["kind"]; id: number; mode: RelatedMode };
    /** Tematy z tablicy: jeden temat albo stan przypisania. Wiersze niosą wtedy `topics`. */
    topicId?: number; topics?: "ALL" | "ANY" | "NONE";
};
/** Pismo w postaci z rejestru: na nim działają edycja, podpis, eksport i usuwanie. */
export type RegisterLetter = OurLetterContract | IncomingLetterContract;
export type RowContext = { projectOurId?: string | null; contract?: OurContract | OtherContract; case?: Case; attachmentCount?: number };
/** Kto i kiedy zdjął pozycję z „Do przejrzenia” wszystkim. */
type Reviewed = { confidential?: boolean; reviewedAt?: string | null; reviewedByName?: string | null };
/** CARRIES: mail zawiera pismo, ABOUT: dotyczy pisma, THREAD: jest w tej samej rozmowie co powiązany mail (liczy to serwer). */
export type MailLetterRole = "CARRIES" | "ABOUT" | "THREAD";
export type MailLetter = { id: number; number?: string | number | null; role: MailLetterRole };
type Mail = Reviewed & { to?: string | null; cc?: string | null; letters?: MailLetter[]; subject: string; from: string; snippet: string; direction: "IN" | "OUT"; mailboxId: number };
export type DispatchInfo = Pick<DispatchSummary, "state" | "copyState" | "mailboxId" | "letterId" | "subject"> & {
    confidential?: boolean; fromAddress?: string; caseName?: string | null; caseNumber?: number | string | null;
    contractNumber?: string | null; contractName?: string | null;
    letterDescription?: string | null; regardingLetterDescription?: string | null;
    author?: string | null; editor?: string | null; createdBy?: number; updatedBy?: number; isByAgent?: number;
    to?: { address: string }[]; cc?: { address: string }[]; version?: number;
    caseId?: number | null; regardingLetterId?: number | null; regardingLetterNumber?: string | null; letterNumber?: string | null;
    deletedAt?: string | null; deletedBy?: number; deletedByName?: string | null;
};
export type Delivery = { attempt?: number; mailboxId?: number } & Pick<DispatchSummary, "id" | "state" | "copyState" | "sentAt">;
/** Dlaczego pozycja jest w temacie: przypisana wprost, dotyczy jego pisma, ta sama rozmowa, odpowiedź na jego pismo, wspólna sprawa rejestrowa. */
export type RowTopic = { id: number; title: string; contractId: number; closed: boolean; by: "DIRECT" | "LETTER" | "THREAD" | "REPLY" | "CASE" };
type Identity = { id: number; date: string; topics?: RowTopic[] };
export type LetterRow = Identity & {
    key: string; kind: "letter";
    attention?: true;
    letter: Reviewed & { number: string | number | null; description?: string | null; status?: string | null; isOur: boolean | number };
    delivery?: Delivery;
    envelope?: Mail & Identity;
    draftCount?: number;
    drafts?: (DispatchInfo & Identity)[];
    /** Maile pisma poza kopertą. */
    regardingMails?: (Mail & Identity & { role: MailLetterRole })[];
    draft?: DispatchInfo & Identity;
    item?: RegisterLetter;
};
export type FeedRow = LetterRow | (Identity & { key: string; context?: RowContext } & (
    { kind: "mail"; attention?: true; hiddenByName?: string | null; hiddenBy?: number; hiddenAt?: string; delivery?: Delivery; mail: Mail; messagesInThread: number } | { kind: "dispatch"; delivery?: Delivery; dispatch: DispatchInfo }
));
export type Cursor = Pick<Identity, "id" | "date"> & { kind: FeedRow["kind"] };
export type FeedPage = {
    rows: FeedRow[]; nextCursor: Cursor | null; total: number; myDraftCount?: number; draftCount?: number;
    attentionCount?: number;
    /** Osoba nie ma własnych projektów, więc „Moje projekty” pokazały wszystkie. */
    mineEmpty?: true; relatedCounts?: Record<RelatedMode, number>;
};

export function fetchFeed(criteria: Criteria & { cursor?: Cursor } = {}, signal?: AbortSignal): Promise<FeedPage> {
    return ToolsFetch.fetchJsonWithSafeError(MainSetup.serverUrl + "correspondenceFeed", {
        ...json("POST", criteria), cache: "no-store", signal,
    });
}

function detail<T>(path: string, signal: AbortSignal): Promise<T> {
    return ToolsFetch.fetchJsonWithSafeError(MainSetup.serverUrl + "correspondenceFeed/" + path,
        { ...json("GET"), cache: "no-store", signal });
}

export const fetchAccess = (signal: AbortSignal) => detail<{ myDraftCount?: number; draftCount?: number }>("access", signal);
export const fetchLetter = (id: number, signal: AbortSignal) => detail<LetterRow>("letters/" + id, signal);

export const reviewedOf = (row: FeedRow): Reviewed => row.kind === "letter" ? row.letter : row.kind === "mail" ? row.mail : {};

/** „Przejrzane” działa dla wszystkich; mail obejmuje cały wątek do tej wiadomości. */
export const setReviewed = (row: FeedRow, reviewed: boolean): Promise<unknown> => ToolsFetch.fetchJsonWithSafeError(
    `${MainSetup.serverUrl}${row.kind === "letter" ? "correspondenceFeed/letters" : "correspondenceMessages"}/${row.id}/${reviewed ? "review" : "unreview"}`, json("POST"));

export function rowDelivery(row: FeedRow): Delivery | undefined {
    if (row.kind !== "dispatch" || row.delivery) return row.delivery;
    return { id: row.id, state: row.dispatch.state, copyState: row.dispatch.copyState };
}
