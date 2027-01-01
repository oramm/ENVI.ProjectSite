import { MailMessageData, MailThreadMessage } from "../../Typings/bussinesTypes";
import MainSetup from "../React/MainSetupReact";
import RepositoryReact from "../React/RepositoryReact";
import ToolsFetch from "../React/Tools/ToolsFetch";

export type MailFolder = "INBOX" | "SENT" | "ATTENTION";

export interface MailboxSyncStatus {
    id: number; address: string; projectOurId?: string; canDispatch?: boolean;
    /** Skrzynka jest w harmonogramie serwera; pozostałe pobiera dopiero „Odśwież pocztę”. */
    autoSync?: boolean;
    lastAttemptAt: string | null; lastSuccessAt: string | null; error?: string | null; busy?: boolean;
}

/** Godzina, a gdy synchronizacja była innego dnia niż dziś - data i godzina. */
export function formatSyncTime(date: Date, now = new Date()): string {
    const time = date.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
    return date.toDateString() === now.toDateString() ? time : `${date.toLocaleDateString("pl-PL")} ${time}`;
}

/** Jedno zdanie o pobieraniu poczty: to samo przy skrzynce i na ekranie „Pisma”. */
export const syncLabel = ({ autoSync, lastSuccessAt }: MailboxSyncStatus) =>
    (autoSync ? "Poczta pobierana automatycznie" : "Poczta pobierana tylko po kliknięciu „Odśwież pocztę”")
    + (lastSuccessAt ? `, ostatnio ${formatSyncTime(new Date(lastSuccessAt))}` : ", jeszcze nie pobrana w całości");

export const setAutoSync = (mailboxId: number, autoSync: boolean): Promise<unknown> =>
    ToolsFetch.fetchJsonWithSafeError(`${MainSetup.serverUrl}mailboxes/${mailboxId}/autoSync`, json("PUT", { autoSync }));

export interface SyncResult {
    mailboxes: MailboxSyncStatus[];
    remaining: number;
    /** Z `remaining`: skrzynki, w których serwer nie oddał wiadomości - ponowne kliknięcie nic nie da, błąd widać przy skrzynce. */
    held?: number;
}

/** Zawężenie ekranu (skrzynka, projekt, kontrakt): ten sam zakres dla stanu i synchronizacji. */
export type MailboxScope = { mailboxId?: number; projectOurId?: string; contractId?: number; mine?: boolean };

export type LetterOption = { id: number; number: string | number; description?: string; isOur: boolean };
export function mailboxLetters(scope: MailMessageData["_mailbox"]) {
    const filter = scope?.contractId ? { contractId: scope.contractId } : scope?.projectOurId ? { _project: { ourId: scope.projectOurId } } : null;
    return filter ? RepositoryReact.request<LetterOption[]>("contractsLetters", "POST", { orConditions: [filter] }) : Promise.resolve([]);
}

const base = () => `${MainSetup.serverUrl}correspondenceMessages`;
export const json = (method: string, body?: object): RequestInit => ({
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
});

/** Zostawia tylko pola kontraktu API i wyrzuca puste; `_project` z selektora zamienia na `projectOurId`. */
export function normalizeCriteria(criteria: Record<string, any>) {
    const source: Record<string, any> = { ...criteria, projectOurId: criteria.projectOurId || criteria._project?.ourId };
    const result: Record<string, unknown> = {};
    for (const key of ["folder", "mailboxId", "projectOurId", "contractId", "caseId", "searchText", "dateFrom", "dateTo", "toReview"]) {
        const value = typeof source[key] === "string" ? source[key].trim() : source[key];
        if (value !== undefined && value !== null && value !== "" && value !== false) result[key] = value;
    }
    return result;
}

/** Repozytorium listy wątków: sprowadza kryteria formularza do kontraktu i nie zapisuje wyników w sessionStorage. */
export class CorrespondenceRepository extends RepositoryReact<MailMessageData> {
    /** Kryteria ostatniego wyszukania (po normalizacji): projekt wybrany w formularzu zawęża też „Odśwież”. */
    lastCriteria: Record<string, unknown> = {};
    constructor() {
        super({ name: "correspondenceMessages_temp", actionRoutes: { getRoute: "correspondenceMessages", addNewRoute: "", editRoute: "", deleteRoute: "" } });
    }
    override async fetchItemsFromServerPOST(orConditions: any[] = [], specialActionRoute?: string,
        options?: Parameters<RepositoryReact["fetchItemsFromServerPOST"]>[2]) {
        const normalized = orConditions.map(normalizeCriteria);
        this.lastCriteria = normalized.length === 1 ? normalized[0] : {};
        return super.fetchItemsFromServerPOST(normalized, specialActionRoute, options);
    }
    override saveToSessionStorage() {
        // Treści wiadomości nie zapisujemy nawet przy bezpośrednim odczycie repozytorium.
    }
}

/** `mailboxId`: skrzynka wybrana na ekranie - z jej kopii w Wysłanych serwer liczy propozycję pisma. */
export async function fetchThread(id: number, mailboxId?: number): Promise<MailThreadMessage[]> {
    const query = mailboxId ? `?mailboxId=${mailboxId}` : "";
    const result = await ToolsFetch.fetchJsonWithSafeError(`${base()}/${id}${query}`, { credentials: "include", cache: "no-store" });
    // shortcut: kontrakt nie rozstrzyga kształtu odpowiedzi - przyjmujemy tablicę albo { messages }.
    return Array.isArray(result) ? result : result.messages ?? [];
}

export const setConfidential = (id: number, confidential: boolean) =>
    ToolsFetch.fetchJsonWithSafeError(`${base()}/${id}/confidential`, json("PUT", { confidential }));

export const setMessageCase = (id: number, caseId: number | null) =>
    ToolsFetch.fetchJsonWithSafeError(`${base()}/${id}/case`, json("PUT", { caseId }));

export const setMessageLetter = (id: number, letterId: number, change: { unlink: true } | { role: "CARRIES" | "ABOUT" }) =>
    ToolsFetch.fetchJsonWithSafeError(`${base()}/${id}/letter`, json("PUT", { letterId, ...change }));

/** `locationId` = kopia w Wysłanych z propozycji; serwer odmawia, gdy sam wskazałby inną. */
export const confirmSent = (id: number, letterId: number, locationId: number, mailboxId?: number) =>
    ToolsFetch.fetchJsonWithSafeError(`${base()}/${id}/confirmSent`, json("POST", mailboxId ? { letterId, locationId, mailboxId } : { letterId, locationId }));

const scopeBody = ({ mailboxId, projectOurId, contractId, mine }: MailboxScope) => ({ mailboxId, projectOurId, contractId, mine });

/** Pobiera nową pocztę tylko skrzynek widocznych w zawężeniu ekranu. */
export const syncMailboxes = (scope: MailboxScope = {}): Promise<SyncResult> =>
    ToolsFetch.fetchJsonWithSafeError(`${MainSetup.serverUrl}correspondence/sync`, json("POST", scopeBody(scope)));

/** Stan synchronizacji skrzynek w zawężeniu ekranu - niezależny od wyników listy, bez synchronizowania. */
export const fetchSyncStatus = (scope: MailboxScope = {}): Promise<{ mailboxes: MailboxSyncStatus[] }> =>
    ToolsFetch.fetchJsonWithSafeError(`${MainSetup.serverUrl}correspondence/status`, json("POST", scopeBody(scope)));

/** `preview`: serwer odrzuca (415) plik, którego bajty nie są PDF ani obrazem - decyzja o podglądzie należy do backendu. */
export const attachmentUrl = (messageId: number, part: string, mode: "preview" | "download") =>
    `${base()}/${messageId}/attachments/${encodeURIComponent(part)}?${mode === "preview" ? "preview=1" : "download=1"}`;

/** Załącznik jako blob z ciasteczkami sesji (API jest na innej domenie niż front - bez <iframe src=API>). */
export async function fetchAttachmentBlob(url: string): Promise<Blob> {
    const response = await fetch(url, { credentials: "include" });
    if (!response.ok) {
        const details = await response.json().catch(() => ({}));
        throw new Error(details.errorMessage || (typeof details.error === "string" ? details.error : details.error?.message) || "Nie udało się pobrać załącznika.");
    }
    return response.blob();
}

export function saveBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
}

export const isPreviewable = (contentType: string) => /^(application\/pdf|image\/(png|jpeg|gif|webp))$/i.test(contentType);

export const setMessageHidden = (id: number, hidden: boolean) =>
    ToolsFetch.fetchJsonWithSafeError(`${base()}/${id}/${hidden ? "hide" : "restore"}`, json("POST"));
