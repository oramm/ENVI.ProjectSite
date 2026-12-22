import MainSetup from "../React/MainSetupReact";
import type { MailboxRecord } from "../Mailboxes/mailboxesService";

export interface SbLevels {
    repos: "none" | "read" | "write";
    psDb: "none" | "ro" | "rw";
    mail: string[];
}
export interface SbEntry {
    id: number;
    personId: number;
    statusCode: "INVITED" | "ACTIVE" | "BLOCKED" | "REVOKED";
    githubLogin: string | null;
    githubInvitationId: number | null;
    drivePermissionId: string | null;
    isGrantedManually: boolean;
    levels?: SbLevels;
    canManageSb?: boolean;
    /** Klucz publiczny komputera pracownika (instalator SB); null = brak klucza. */
    publicKeyJwk?: SbPublicKeyJwk | null;
    keyThumbprint?: string | null;
    keyFingerprint?: string | null;
    /** Nazwy haseł, które wynikają z uprawnień (reguła w PS) i które już udostępniono. */
    secretsExpected?: string[];
    secretsGiven?: string[];
    /** Ostatni raport instalatora z komputera pracownika (SBD-4); null = nie było raportu. */
    health?: SbHealth | null;
    healthRefreshRequestedAt?: string | null;
    createdAt: string;
    updatedAt: string;
    name: string;
    surname: string;
    systemEmail: string | null;
}
export interface SbHealthTool { name: string; ok: boolean; error?: string }
/** `stale` (starszy niż 7 dni) rozstrzyga PS - to jedyne miejsce tej reguły. */
export interface SbHealth {
    reportedAt: string;
    state: "ok" | "fail";
    stale: boolean;
    refreshRequested: boolean;
    sbVersion: string | null;
    installerVersion: string | null;
    tools: SbHealthTool[];
    events: string[];
}
export interface SbPublicKeyJwk { kty: "RSA"; n: string; e: "AQAB" }
export interface SbCandidate {
    personId: number;
    name: string;
    surname: string;
    systemEmail: string | null;
    systemRoleName: string | null;
    statusCode: null | "REVOKED";
}
export interface SbEvent {
    id: number;
    personId: number;
    actionCode: string;
    actionName: string;
    resultCode: "OK" | "PARTIAL" | "FAILED";
    note: string | null;
    createdAt: string;
    requestedByName: string | null;
    requestedBySurname: string | null;
}
export interface SbUnlinkedMember { login: string; profileUrl: string }
export type SbAction = "invite" | "block" | "unblock" | "revoke" | "assign";
export type SbFailure = { ok: false; status: number; message: string };
export type SbFetchResult<T> = { ok: true; data: T } | SbFailure;
export type SbOperationResult = { ok: true; result: "OK" | "PARTIAL"; note: string } | SbFailure;

async function request<T>(route: string, init: RequestInit = {}, prefix = "sbAccess/"): Promise<SbFetchResult<T>> {
    let response: Response;
    try {
        response = await fetch(`${MainSetup.serverUrl}${prefix}${route}`, { ...init, credentials: "include" });
    } catch { return { ok: false, status: 0, message: "" }; }
    try {
        const body = await response.json();
        return response.ok ? { ok: true, data: body } : {
            ok: false, status: response.status, message: typeof body?.errorMessage === "string" ? body.errorMessage : "",
        };
    } catch {
        // Odpowiedź bez JSON zachowuje kod HTTP, a nie udaje braku sieci.
        return { ok: false, status: response.status, message: "" };
    }
}
export const fetchSbEntries = () => request<SbEntry[]>("entries");
export const fetchSbCandidates = () => request<SbCandidate[]>("candidates");
/** Spis skrzynek poczty z bazy PS (plan MBX); bez haseł. `passwordVersion` różny od null = hasło wydaje PS (SKO). */
export type SbMailbox = MailboxRecord;
export const fetchSbMailboxes = () => request<SbMailbox[]>("mailboxes");
const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export interface EagAccess {
    personId: number;
    label: string;
    mode: "inherit" | "grant" | "deny";
    allowed: boolean;
    defaultAllowed: boolean;
    revision: number;
    reason: string | null;
    updatedAt: string | null;
    updatedBy: string | null;
}
export const fetchEagAccess = () => request<EagAccess[]>("eag");
export const setEagAccess = (personId: number, mode: EagAccess["mode"], revision: number, reason: string) =>
    request<unknown>(`eag/${personId}`, { ...json({ mode, revision, reason: reason.trim() }), method: "PUT" });
/** Skrzynki firmy (SKO): trasy /mailboxes, ta sama obsługa błędów co Dostępy SB. */
export const addSbGeneralMailbox = (address: string) => request<SbMailbox>("general", json({ address }), "mailboxes/");
export const setSbMailboxAllEmployees = (id: number, allEmployees: boolean) =>
    request<SbMailbox>(`${id}/allEmployees`, { ...json({ allEmployees }), method: "PUT" }, "mailboxes/");
export const takeOverSbMailbox = (id: number) => request<SbMailbox>(`${id}/takeOver`, { method: "POST" }, "mailboxes/");
export interface SbRotationBatch { rotated: string[]; failed: { address: string; error: string }[]; afterId: number; remaining: number }
export const rotateSbMailboxPasswords = (afterId: number) => request<SbRotationBatch>("passwords/rotateAll", json({ afterId }), "mailboxes/");
export const fetchSbUnlinkedMembers = () => request<SbUnlinkedMember[]>("githubMembers/unlinked");
export const fetchSbEvents = (personId: number) => request<SbEvent[]>(`${personId}/events`);
export async function performSbAction(personId: number, action: SbAction, githubLogin?: string): Promise<SbOperationResult> {
    const response = await request<{ result: "OK" | "PARTIAL"; note: string }>(
        `${personId}/${action === "assign" ? "githubAccount" : action}`,
        action === "assign" ? {
            method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ githubLogin }),
        } : { method: "POST" },
    );
    if (!response.ok) return response;
    if ((response.data?.result !== "OK" && response.data?.result !== "PARTIAL") || typeof response.data.note !== "string")
        return { ok: false, status: 200, message: "Nieprawidłowa odpowiedź serwera PS." };
    return { ok: true, result: response.data.result, note: response.data.note };
}
/** `expected` = poziomy, które ekran widział przy wyborze osoby; PS odmawia (409), gdy ktoś je w międzyczasie zmienił. */
export async function setSbLevels(personId: number, levels: SbLevels, expected?: SbLevels): Promise<SbFetchResult<SbEntry>> {
    return request<SbEntry>(`${personId}/levels`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...levels, expected }),
    });
}
/** Wysyła wyłącznie szyfrogram i odcisk klucza, którym szyfrowano; jawne hasło nie opuszcza przeglądarki. */
export function giveSbSecret(personId: number, name: string, ciphertext: string, keyThumbprint: string) {
    return request<{ name: string; given: true }>(`${personId}/secrets/${encodeURIComponent(name)}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ciphertext, keyThumbprint }),
    });
}
export const takeSbSecret = (personId: number, name: string) =>
    request<{ name: string; given: false }>(`${personId}/secrets/${encodeURIComponent(name)}`, { method: "DELETE" });
export type SbAgentState = "ma" | "nie ma" | "agent tego nie robi";
export interface SbAgentSystem { system: string; label: string; state: SbAgentState; sentence: string; askWhom: string[] }
export interface SbAgentRoute { method: string; path: string; access: "odczyt" | "zapis" | "zamkniete"; reason: string; allowed: boolean }
/** Mapa dostępów agenta osoby - ta sama, którą PS daje agentowi; liczby i zdania liczy PS. */
export interface SbAgentAccess {
    personId: number;
    systems: SbAgentSystem[];
    psRoutes: { counts: { odczyt: number; zapis: number; zamkniete: number }; allowed: number; routes: SbAgentRoute[] };
}
export const fetchSbAgentAccess = (personId: number) => request<SbAgentAccess>(`${personId}/agentAccess`);
/** Prośba o świeży raport z komputera pracownika; instalator dośle go przy najbliższym sprawdzeniu. */
export const requestSbHealth = (personId: number) =>
    request<{ requested: true; alreadyPending: boolean }>(`${personId}/healthRequest`, { method: "POST" });
/** Ostatni raport jako plik JSON; nazwę (z nazwiskiem i datą) nadaje PS w Content-Disposition. */
export async function fetchSbHealthReport(personId: number): Promise<SbFetchResult<{ blob: Blob; fileName: string }>> {
    let response: Response;
    try {
        response = await fetch(`${MainSetup.serverUrl}sbAccess/${personId}/healthReport`, { credentials: "include" });
    } catch { return { ok: false, status: 0, message: "" }; }
    if (!response.ok) {
        let message = "";
        try { const body = await response.json(); if (typeof body?.errorMessage === "string") message = body.errorMessage; } catch { /* bez JSON */ }
        return { ok: false, status: response.status, message };
    }
    const fileName = /filename="([^"]+)"/.exec(response.headers?.get("Content-Disposition") ?? "")?.[1] ?? "raport-sb.json";
    return { ok: true, data: { blob: await response.blob(), fileName } };
}

export type ConflictChoice = "mine" | "theirs";
export interface SbConflict {
    id: string;
    personId: number;
    createdAt: string;
    state: "pending" | "decided";
    items: { key: string; mine: string; theirs: string; hint: string }[];
}
export const fetchSbConflicts = () => request<{ conflicts: SbConflict[] }>("conflicts", { cache: "no-store" });
export const decideSbConflict = (id: string, choices: { key: string; choice: ConflictChoice }[]) =>
    request<{ state: "decided" }>(`conflicts/${encodeURIComponent(id)}/decision`, json({ choices }));
