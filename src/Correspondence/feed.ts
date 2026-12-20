import MainSetup from "../React/MainSetupReact";
import ToolsFetch from "../React/Tools/ToolsFetch";
import { json } from "./correspondenceApi";
import type { DispatchSummary } from "./dispatchApi";

export const mailRoles = MainSetup.CONTRACT_SCOPED_ROLES.filter(role => !MainSetup.NO_PROJECT_MAIL_ROLES.includes(role));
export const filters = {
    ALL: "Wszystko", LETTERS: "Pisma", MAIL: "Maile", DRAFTS: "Szkice", ATTENTION: "Wymagające reakcji",
};
export type FeedFilter = Exclude<keyof typeof filters, "LETTERS">;
export type Criteria = { filter: FeedFilter; searchText?: string; projectOurId?: string; contractId?: number; caseId?: number };
type Mail = { subject: string; from: string; snippet: string; direction: "IN" | "OUT"; mailboxId: number };
type DispatchInfo = Pick<DispatchSummary, "state" | "copyState" | "mailboxId" | "letterId" | "subject"> & { author?: string | null };
type Delivery = Pick<DispatchSummary, "id" | "state" | "copyState">;
type Identity = { id: number; date: string };
export type LetterRow = Identity & {
    key: string; kind: "letter";
    letter: { number: string | number | null; description?: string | null; status?: string | null; isOur: boolean | number };
    delivery?: Delivery;
    envelope?: Mail & Identity;
    draft?: DispatchInfo & Identity;
};
export type FeedRow = LetterRow | (Identity & { key: string } & (
    { kind: "mail"; delivery?: Delivery; mail: Mail; messagesInThread: number } | { kind: "dispatch"; dispatch: DispatchInfo }
));
export type Cursor = Identity & { kind: FeedRow["kind"] };
export type FeedPage = { rows: FeedRow[]; nextCursor: Cursor | null; myDraftCount?: number };

export function fetchFeed(criteria: Partial<Omit<Criteria, "filter">> & { cursor?: Cursor; filter?: keyof typeof filters } = {}, signal?: AbortSignal): Promise<FeedPage> {
    return ToolsFetch.fetchJsonWithSafeError(MainSetup.serverUrl + "correspondenceFeed", {
        ...json("POST", criteria), cache: "no-store", signal,
    });
}

export function visibleLetterStatus(row: LetterRow) {
    const status = row.letter.status;
    return row.delivery?.state === "SENT" && status === MainSetup.OurLetterStatus.SENT ? undefined : status;
}

export function rowDelivery(row: FeedRow): Delivery | undefined {
    if (row.kind !== "dispatch") return row.delivery;
    return { id: row.id, state: row.dispatch.state, copyState: row.dispatch.copyState };
}
