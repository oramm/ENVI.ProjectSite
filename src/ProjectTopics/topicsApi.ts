import { useRef, useState } from "react";
import { json } from "../Correspondence/correspondenceApi";
import MainSetup from "../React/MainSetupReact";
import ToolsFetch from "../React/Tools/ToolsFetch";

/** Kształt odpowiedzi serwera: PS-nodeJS/src/topics (topicTypes.ts, boardRules.ts, TopicController.details). */
export type RelationKind = "odpowiedz-na" | "wymaga" | "czeka-na-odpowiedz" | "warunek-dla" | "blokuje" | "zastapiony-przez" | "wspolne-pismo";
export type DueKind = "umowny" | "zadany" | "ustalony" | "deklarowany";
export type Relation = { topicId: number; kind: RelationKind; direction: "out" | "in" };
type TopicFields = {
    id: number; contractId: number; title: string; summary: string | null; leadPersonId: number | null; noteInfo: string | null;
    checkedAt: string | null; closedAt: string | null; closedBasis: string | null; version: number; createdAt: string; updatedAt: string;
};
export type TopicRecord = TopicFields & { caseIds: number[]; letterIds: number[]; mailIds: number[]; relations: Relation[] };
export type TopicRow = TopicFields & { leadName: string | null };
export type BoardTopic = TopicRow & {
    column: "ours" | "waiting" | "both" | "check";
    dueDate: string | null; overdue: boolean; letterCount: number; noteCount: number; relationCount: number; replyLetterIds: number[];
};
export type Step = {
    id: number; contractId: number; topicId: number | null; action: string; personId: number | null; entityId: number | null; partyName: string | null;
    performerName: string; dueDate: string | null; conditionText: string | null; dueKind: DueKind | null; sourceText: string | null;
    sourceLetterId: number | null; sourceLetterNumber: string | null; status: "OPEN" | "DONE" | "VOID"; doneAt: string | null;
    outcome: string | null; remindedAt: string | null; version: number;
};
export type BoardContract = {
    id: number; projectOurId: string; ourId: string | null; number: string | null; name: string; alias: string | null; gdFolderUrl: string | null;
    fidmanUrl: string | null; chatUrl: string | null;
    urgent: { count: number; date: string; label: string; topicId: number | null } | null;
};
export type BoardLetter = {
    id: number; contractId: number; number: string | null; description: string; registrationDate: string | null; responseDueDate: string | null;
    documentUrl: string | null; folderUrl: string | null; topicIds: number[];
};
export type BoardTask = { id: number; contractId: number; name: string; deadline: string | null; ownerId: number | null; ownerName: string | null };
export type BoardRelation = { fromTopicId: number; toTopicId: number; kind: RelationKind; fromTitle: string; toTitle: string };
export type Notice = { kind: string; contractId: number; topicId: number | null; letterId: number | null; stepId: number | null; documentUrl: string | null; message: string };
export type Board = {
    today: string; weekEnd: string; projects: { ourId: string; name: string; alias: string | null }[]; contracts: BoardContract[]; topics: BoardTopic[];
    steps: Step[]; relations: BoardRelation[]; replyLetters: BoardLetter[]; tasks: BoardTask[]; closedTopics: TopicRow[]; olderClosedCount: number; notices: Notice[];
};
export type TopicLetter = {
    id: number; isOur: boolean; number: string | null; description: string; status: string; registrationDate: string | null; creationDate: string | null;
    responseDueDate: string | null; sentAt: string | null; responseIKNumber: string | null; needsReply: boolean; replyToLetterId: number | null;
    documentUrl: string | null; folderUrl: string | null;
};
export type TopicEvent = { id: number; kind: string; personName: string | null; isByAgent: boolean; createdAt: string; before: any; after: any };
export type TopicDetails = {
    topic: TopicRecord & { leadName: string | null };
    contract: Omit<BoardContract, "urgent">;
    steps: Step[];
    letters: TopicLetter[];
    cases: { id: number; displayNumber: string | null; name: string | null; typeName: string | null; status: string; folderUrl: string | null }[];
    relations: (Relation & { title: string })[];
    history: TopicEvent[];
};

/** Ustalenie z wydanej notatki ze spotkania w FIDmanie (PS-nodeJS/src/topics/topicMeetings.ts). */
export type MeetingArrangement = {
    id: string; number: string; meetingNumber: number; meetingAt: string; kind: string; text: string; side: string | null; person: string;
    due: string | null; doneOn: string | null; closes: boolean; withdrawn: boolean; url: string | null;
};

/** Omówienie umowy na planowaniu w tym tygodniu; null = jeszcze nie. */
export type ReviewState = "discussed" | "later" | null;
export type PlanningProject = {
    ourId: string; name: string; alias: string | null;
    contracts: (Pick<BoardContract, "id" | "ourId" | "number" | "name" | "alias"> & { state: ReviewState; note: string | null; lastDiscussed: string | null;
        topicCount: number; coordinatorId: number | null; personIds: number[] })[];
};
export type Planning = { day: string; people: { id: number; name: string }[]; projects: PlanningProject[] };

export type TopicInput = Partial<Pick<TopicRecord, "title" | "summary" | "leadPersonId" | "caseIds" | "letterIds" | "relations">>;
export type StepInput = Partial<Pick<Step, "topicId" | "action" | "personId" | "entityId" | "partyName" | "dueDate" | "conditionText" | "dueKind" | "sourceText"
    | "sourceLetterId" | "status" | "doneAt" | "outcome">>;

const request = <T,>(path: string, method = "GET", body?: object, signal?: AbortSignal): Promise<T> =>
    ToolsFetch.fetchJsonWithSafeError(MainSetup.serverUrl + path, { ...json(method, body), cache: "no-store", signal });

type Write = { requestId: string };
type Edit = Write & { version: number };
export const topicsApi = {
    board: (projects: string[], allClosed: boolean, signal?: AbortSignal) =>
        request<Board>(`v2/topics/board?projects=${projects.map(encodeURIComponent).join(",")}${allClosed ? "&closed=all" : ""}`, "GET", undefined, signal),
    details: (id: number, signal?: AbortSignal) => request<TopicDetails>(`v2/topics/${id}`, "GET", undefined, signal),
    meetings: (id: number, signal?: AbortSignal) => request<{ available: boolean; arrangements: MeetingArrangement[] }>(`v2/topics/${id}/meetings`, "GET", undefined, signal),
    createTopic: (input: TopicInput & Write & { contractId: number }) => request<TopicRecord>("v2/topics", "POST", input),
    updateTopic: (id: number, input: TopicInput & Edit) => request<TopicRecord>(`v2/topics/${id}`, "PUT", input),
    /** Jedno pismo albo mail; nie wymaga wersji, bo niczego nie nadpisuje. */
    setItem: (id: number, item: { kind: "letter" | "mail"; id: number; assigned: boolean }) => request<TopicRecord>(`v2/topics/${id}/items`, "PUT", item),
    closeTopic: (id: number, input: Edit & { basis: string }) => request<TopicRecord>(`v2/topics/${id}/close`, "POST", input),
    reopenTopic: (id: number, input: Edit) => request<TopicRecord>(`v2/topics/${id}/reopen`, "POST", input),
    planning: (signal?: AbortSignal) => request<Planning>("v2/planning", "GET", undefined, signal),
    review: (input: { contractIds: number[]; state: ReviewState; note?: string }) => request<Planning>("v2/planning", "PUT", input),
    createStep: (input: StepInput & Write & { contractId: number }) => request<Step>("v2/topic-steps", "POST", input),
    updateStep: (id: number, input: StepInput & Edit) => request<Step>(`v2/topic-steps/${id}`, "PUT", input),
};

export type PersonOption = { id: number; name: string; surname: string };
export type EntityOption = { id: number; name: string };
export type CaseOption = { id: number; name?: string | null; _displayNumber?: string | null; _type?: { name?: string } };
export type LetterOption = { id: number; number?: string | number | null; description?: string | null };
/** Listy do pól wyboru, czytane dopiero po otwarciu formularza. */
export const lookups = {
    people: () => request<PersonOption[]>("persons", "POST", { orConditions: [{ systemRoleName: [...MainSetup.STAFF_ROLES, "ENVI_COOPERATOR"].join("|") }] }),
    parties: async (contractId: number) => {
        const [contract] = await request<{ _employers?: EntityOption[]; _contractors?: EntityOption[]; _engineers?: EntityOption[] }[]>("contracts", "POST", { orConditions: [{ id: contractId }] });
        const all = [...contract?._employers ?? [], ...contract?._contractors ?? [], ...contract?._engineers ?? []];
        return [...new Map(all.map(item => [item.id, item])).values()];
    },
    cases: (projectId: string) => request<CaseOption[]>("cases", "POST", { orConditions: [{ projectId }] }),
    letters: (ourId: string) => request<LetterOption[]>("contractsLetters", "POST", { orConditions: [{ _project: { ourId } }] }),
};

export type SaveError = { message: string; retry: boolean; current?: any };
type HttpError = Error & { status?: number; details?: { current?: unknown; step?: unknown } };

/**
 * Jeden zapis naraz. Gdy nie wiadomo, czy serwer zapisał (brak odpowiedzi, 5xx), zostaje ten sam requestId:
 * ponowienie oddaje wtedy wynik pierwszej próby zamiast zapisać drugi raz.
 */
export function useSave(onStale: () => void) {
    const requestId = useRef<string>();
    const running = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<SaveError>();
    async function save<T>(send: (requestId: string) => Promise<T>): Promise<T | undefined> {
        if (running.current) return;
        running.current = true;
        setBusy(true);
        setError(undefined);
        requestId.current ??= crypto.randomUUID();
        try {
            const result = await send(requestId.current);
            requestId.current = undefined;
            return result;
        } catch (e) {
            const { status, details, message } = e as HttpError;
            const retry = !status || status >= 500;
            if (!retry) requestId.current = undefined;
            const current = details?.current;
            if (status === 409) onStale();
            setError({
                retry, current,
                message: retry ? "Nie udało się potwierdzić zapisu. Wpisany tekst został. Ponów, a zapis nie powtórzy się dwa razy."
                    : status === 409 && !current && !details?.step ? "Poprzednia próba jednak się zapisała. Wczytano aktualny stan. Sprawdź go, zanim zapiszesz ponownie."
                    : status === 403 ? "Nie masz uprawnień do tej czynności." : message,
            });
        } finally {
            running.current = false;
            setBusy(false);
        }
    }
    return { busy, error, save };
}
