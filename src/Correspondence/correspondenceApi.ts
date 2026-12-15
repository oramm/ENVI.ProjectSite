import { MailMessageData, MailThreadMessage } from "../../Typings/bussinesTypes";
import MainSetup from "../React/MainSetupReact";
import RepositoryReact from "../React/RepositoryReact";
import ToolsFetch from "../React/Tools/ToolsFetch";

export type MailFolder = "INBOX" | "SENT" | "ATTENTION";

export interface SyncResult {
    mailboxes: { id: number; address: string; lastRunAt: string | null; error?: string | null; busy?: boolean }[];
    remaining: number;
}

const base = () => `${MainSetup.serverUrl}correspondenceMessages`;
const json = (method: string, body?: object): RequestInit => ({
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
    constructor(private onLoaded?: (items: MailMessageData[]) => void) {
        super({ name: "correspondenceMessages_temp", actionRoutes: { getRoute: "correspondenceMessages", addNewRoute: "", editRoute: "", deleteRoute: "" } });
    }
    async loadItemsFromServerPOST(orConditions: any[] = [], specialActionRoute?: string) {
        const items = await super.loadItemsFromServerPOST(orConditions.map(normalizeCriteria), specialActionRoute, { skipCache: true });
        this.onLoaded?.(items);
        return items;
    }
}

export async function fetchThread(id: number): Promise<MailThreadMessage[]> {
    const result = await ToolsFetch.fetchJsonWithSafeError(`${base()}/${id}`, { credentials: "include", cache: "no-store" });
    // shortcut: kontrakt nie rozstrzyga kształtu odpowiedzi - przyjmujemy tablicę albo { messages }.
    return Array.isArray(result) ? result : result.messages ?? [];
}

export const setMessageCase = (id: number, caseId: number | null) =>
    ToolsFetch.fetchJsonWithSafeError(`${base()}/${id}/case`, json("PUT", { caseId }));

export const setMessageLetter = (id: number, letterId: number, unlink = false) =>
    ToolsFetch.fetchJsonWithSafeError(`${base()}/${id}/letter`, json("PUT", unlink ? { letterId, unlink: true } : { letterId }));

export const confirmSent = (id: number, letterId: number) =>
    ToolsFetch.fetchJsonWithSafeError(`${base()}/${id}/confirmSent`, json("POST", { letterId }));

export const syncMailboxes = (): Promise<SyncResult> =>
    ToolsFetch.fetchJsonWithSafeError(`${MainSetup.serverUrl}correspondence/sync`, json("POST", {}));

export const attachmentUrl = (messageId: number, part: string, download = false) =>
    `${base()}/${messageId}/attachments/${encodeURIComponent(part)}${download ? "?download=1" : ""}`;

/** Załącznik jako blob z ciasteczkami sesji (API jest na innej domenie niż front - bez <iframe src=API>). */
export async function fetchAttachmentBlob(url: string): Promise<Blob> {
    const response = await fetch(url, { credentials: "include" });
    if (!response.ok) {
        const details = await response.json().catch(() => ({}));
        throw new Error(details.errorMessage || (typeof details.error === "string" ? details.error : details.error?.message) || `Błąd serwera (${response.status})`);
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
