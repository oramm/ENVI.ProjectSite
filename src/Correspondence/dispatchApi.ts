import type { MailAttachmentInfo } from "../../Typings/bussinesTypes";
import MainSetup from "../React/MainSetupReact";
import ToolsFetch from "../React/Tools/ToolsFetch";
import { json } from "./correspondenceApi";

export type ReplyKind = "REPLY" | "REPLY_ALL" | "FORWARD";
export interface DispatchSummary {
    id: number;
    version: number;
    sentAt?: string | null;
    kind: "LETTER" | "NEW" | ReplyKind;
    caseId?: number | null;
    effectiveContractId?: number;
    caseName?: string | null;
    caseNumber?: number | string | null;
    contractNumber?: string | null;
    contractName?: string | null;
    fromAddress?: string;
    letter?: LetterSummary | null;
    contractId?: number | null;
    regardingLetterId?: number | null;
    regardingLetter?: LetterSummary | null;
    isByAgent?: number;
    mailboxId: number;
    letterId: number | null;
    sourceMailId: number | null;
    confidential?: boolean;
    confidentialityLocked?: boolean;
    subject: string;
    state: "DRAFT" | "SENDING" | "SENT" | "TO_CLARIFY";
    clarifyReason: "UNKNOWN" | "PARTIAL" | "REJECTED" | null;
    copyState: "NONE" | "PENDING" | "OK" | "FAILED";
}

export type Pin = {
    kind: "DRIVE"; unavailable?: boolean; source?: "LETTER" | "CASE" | "CONTRACT"; gdFileId: string; name: string; mimeType: string; size: number;
    md5Checksum: string; version: string; modifiedTime: string;
} | {
    kind: "UPLOAD"; uploadId: string; filename: string; contentType: string; size: number;
} | (MailAttachmentInfo & {
    kind: "MAIL"; sourceMailId: number; mailboxId: number; folder: string; uidValidity: string; uid: number;
});

export type LetterSummary = { number: string | number; description?: string | null };
export interface DispatchFiles {
    version: number;
    files: (Pin & { key: string })[];
    repliesTo: (LetterSummary & { id: number })[];
    singleReplyWarning: boolean;
    hint: string;
}

export type Address = { name: string; address: string };
export type AttemptOutcome = NonNullable<DispatchSummary["clarifyReason"]> | "ACCEPTED" | "PRE_FAILURE";
export interface Dispatch extends DispatchSummary {
    letter: LetterSummary | null;
    repliesToLetter: LetterSummary | null;
    attempt: number;
    attempts?: { resolvedByName?: string | null; resolvedAt?: string | null; resolution?: string | null; smtpResponse?: string | null;
        attempt: number; claimedAt: string; finishedAt: string | null; outcome: AttemptOutcome | null;
        acceptedRecipients: string[]; rejectedRecipients: string[]; resolutionNote: string | null }[];
    repliesToLetterId: number | null;
    fromName: string;
    fromAddress: string;
    to: Address[];
    cc: Address[];
    bodyText: string;
    footer: string;
    attachments: Pin[];
    warnings: string[];
    estimatedSize: number;
    pdfOlderToken: string | null;
    pdfOlderAck: string | null;
    /** Formalna wysyłka bez podpisu w PS albo bez podpisanego PDF-a; wymaga potwierdzenia. */
    unsigned?: "NO_SIGNATURE" | "NOT_ATTACHED" | null;
    needsReplyChoice: boolean;
    sentAt: string | null;
    incomingMailId?: number | null;
    smtpResponse?: string | null;
    resolutionNote?: string | null;
    lastError: string | null;
    acceptedRecipients: string[];
    rejectedRecipients: string[];
    copyAttempts: number;
    copyError: string | null;
}

export type TextChanges = Partial<Record<"to" | "cc" | "subject" | "bodyText", string>>;
export type Selection = { key: string; version?: string; refresh?: boolean }[];
export type DraftChanges = TextChanges & Pick<DispatchSummary, "contractId" | "caseId" | "regardingLetterId"> & {
    letterId?: number | null;
    repliesToLetterId?: number | null;
    pdfOlderAck?: string | null;
    confidential?: boolean;
    selection?: Selection;
};
export type Resolution = { action: "BACK_TO_DRAFT"; confirmPossibleDuplicate?: true } | { action: "RESEND"; confirmPossibleDuplicate: true }
    | { action: "CONFIRM_SENT"; basis: string; sentAt: string };
export type DispatchBox = { id: number; address: string; projectId: number; project: string; contractId: number | null };
type NewDispatch = { kind: "NEW"; mailboxId: number; regardingLetterId?: number; caseId?: number } | { letterId: number } | { sourceMailId: number; mailboxId: number; kind: ReplyKind };

export const stateLabel = { DRAFT: "szkic", SENDING: "wysyła się", SENT: "wysłana", TO_CLARIFY: "wymaga wyjaśnienia" };
export const dispatchPath = (id: number) => `/correspondence/dispatch/${id}`;
export const attachmentPath = (d: Dispatch, index: number, mode: "preview" | "download") =>
    `${MainSetup.serverUrl}mailDispatches/${d.id}/attachments/${index}/content?version=${d.version}&${mode}=1`;

export function dispatchError(error: unknown) {
    const status = (error as { status?: number })?.status;
    if (status === 404) return "Wysyłka lub powiązane dane są niedostępne. Sprawdź dostęp do skrzynki i pisma.";
    if (status === 403) return "Nie masz uprawnień do tej czynności.";
    if (status === 503 && error instanceof Error && error.message.startsWith("Nie udało się połączyć ze skrzynką ")) return error.message;
    if (error instanceof Error && status && status < 500 && !error.message.startsWith("Błąd serwera")) return error.message;
    return "Nie udało się połączyć z PS. Sprawdź stan wysyłki.";
}

const request = <T>(path: string, method = "GET", data?: object): Promise<T> =>
    ToolsFetch.fetchJsonWithSafeError(MainSetup.serverUrl + path, { ...json(method, data), cache: "no-store" });

/** Adres z PS albo z poczty; `boxes` = ile razy wystąpił w której skrzynce. */
export type BookEntry = Address & { note: string; boxes: Record<number, number> };

export const dispatchApi = {
    addresses: () => request<BookEntry[]>("mailDispatchAddresses"),
    boxes: () => request<DispatchBox[]>("mailDispatchBoxes"),
    restore: (id: number, version: number) => request<Dispatch>(`mailDispatches/${id}/restore`, "POST", { version }),
    list: (letterId?: number) => request<DispatchSummary[]>("mailDispatches", "POST", { letterId }),
    create: (input: NewDispatch) => request<Dispatch>("mailDispatch", "POST", input),
    get: (id: number) => request<Dispatch>(`mailDispatches/${id}`),
    files: (id: number) => request<DispatchFiles>(`mailDispatches/${id}/files`),
    save: ({ id, version }: Dispatch, changes: DraftChanges) =>
        request<Dispatch>(`mailDispatches/${id}`, "PUT", { version, ...changes }),
    send: ({ id, version, unsigned }: Dispatch) =>
        request<Pick<Dispatch, "version" | "attempt"> & { state: "SENDING" }>(`mailDispatches/${id}/send`, "POST", { version, ...(unsigned && { unsignedConfirmed: unsigned }) }),
    resolve: ({ id, version }: Dispatch, choice: Resolution) =>
        request<Dispatch>(`mailDispatches/${id}/resolve`, "POST", { version, ...choice }),
    copy: (id: number) => request<{ copyState: "PENDING" }>(`mailDispatches/${id}/copy`, "POST", {}),
    remove: ({ id, version }: Dispatch) => request<{ deleted: true }>(`mailDispatches/${id}?version=${version}`, "DELETE"),
};
