/** Filtry i układ list ekranu. Kolumnę, pilność, termin sprawy i uwagi liczy serwer (boardRules.ts). */
import type { Board, BoardLetter, BoardTopic, Step } from "./topicsApi";

export type Filter = "all" | "mine" | "waiting" | "overdue";
/** Prowadzący: `undefined` = wszyscy, `null` = nikt nie prowadzi. */
export type Lead = number | null | undefined;
export type Scope = { filter: Filter; lead: Lead; me?: number };

/** Otwarty krok albo pismo, na które mamy odpowiedzieć do podanego dnia. */
export type Item = {
    key: string; contractId: number; topicId: number | null;
    /** Jedno pismo bywa w kilku sprawach; `topicId` to ta, którą otwiera kliknięcie w wiersz. */
    topicIds: number[]; date: string | null; text: string;
    who: string; whoKey: string; personId: number | null; ours: boolean;
    /** Krok czeka na wcześniejszy ruch, więc nie ma zaległości. */
    later: boolean;
    remindedAt: string | null; step?: Step; letter?: BoardLetter;
};

const stepItem = (step: Step): Item => ({
    key: "s" + step.id, contractId: step.contractId, topicId: step.topicId, topicIds: step.topicId ? [step.topicId] : [], date: step.dueDate, text: step.action, who: step.performerName,
    whoKey: step.personId ? "p" + step.personId : step.entityId ? "e" + step.entityId : "n" + step.performerName.trim().toLowerCase(),
    personId: step.personId, ours: step.personId !== null, later: step.conditionText !== null, remindedAt: step.remindedAt, step,
});
/** Na pismo odpowiada osoba z kroku założonego z tego pisma, a bez takiego kroku prowadzący sprawę. */
function letterItem(letter: BoardLetter, board: Board): Item {
    const step = board.steps.find(item => item.sourceLetterId === letter.id && item.personId && item.conditionText === null);
    const topic = board.topics.find(item => item.leadPersonId && letter.topicIds.includes(item.id));
    const personId = step?.personId ?? topic?.leadPersonId ?? null;
    return {
        key: "l" + letter.id, contractId: letter.contractId, topicId: letter.topicIds[0] ?? null, topicIds: letter.topicIds, date: letter.responseDueDate,
        text: `Odpowiedź na pismo ${letter.number || "bez numeru"}`, who: (step ? step.performerName : topic?.leadName) || "ENVI, osoba niewskazana",
        whoKey: personId ? "p" + personId : "envi", personId, ours: true, later: false, remindedAt: null, letter,
    };
}
/** Wszystkie otwarte ruchy, także pisma bez terminu odpowiedzi (te widać tylko w sprawie). */
export const allItems = (board: Board): Item[] => [...board.steps.map(stepItem), ...board.replyLetters.map(letter => letterItem(letter, board))];
export const boardItems = (board: Board): Item[] =>
    allItems(board).filter(item => item.step || item.date)
        .sort((a, b) => Number(a.later) - Number(b.later) || (a.date ?? "9999").localeCompare(b.date ?? "9999"));

export const isLate = (item: Item, today: string) => !item.later && !!item.date && item.date < today;
const ledBy = (topic: BoardTopic | undefined, lead: Lead) => lead === undefined || (!!topic && topic.leadPersonId === lead);

export function visibleTopics(board: Board, { filter, lead, me }: Scope): BoardTopic[] {
    const mine = new Set(allItems(board).filter(item => item.personId === me && !item.later).flatMap(item => item.topicIds));
    return board.topics.filter(topic => ledBy(topic, lead) && (filter === "mine" ? mine.has(topic.id)
        : filter === "waiting" ? topic.column === "waiting" || topic.column === "both"
        : filter === "overdue" ? topic.overdue : true));
}
export function visibleItems(board: Board, { filter, lead, me }: Scope): Item[] {
    const topics = new Map(board.topics.map(topic => [topic.id, topic]));
    // Przy wybranym prowadzącym wspólne pismo otwiera jego sprawę, a nie pierwszą z brzegu.
    const own = (item: Item) => lead === undefined ? item : { ...item, topicId: item.topicIds.find(id => ledBy(topics.get(id), lead)) ?? null };
    return boardItems(board).map(own).filter(item => (lead === undefined || item.topicId) && (filter === "mine" ? item.personId === me
        : filter === "waiting" ? !item.ours
        : filter === "overdue" ? isLate(item, board.today) : true));
}

export type DateGroup = { key: "late" | "week" | "next" | "undated" | "later"; items: Item[] };
export function groupByDate(items: Item[], today: string, weekEnd: string): DateGroup[] {
    const groups: DateGroup[] = [{ key: "late", items: [] }, { key: "week", items: [] }, { key: "next", items: [] }, { key: "undated", items: [] }, { key: "later", items: [] }];
    for (const item of items)
        groups[item.later ? 4 : !item.date ? 3 : item.date < today ? 0 : item.date <= weekEnd ? 1 : 2].items.push(item);
    return groups.filter(group => group.items.length);
}

/** Obciążenie osoby w całym wczytanym zakresie, niezależnie od filtrów. */
export const workload = (board: Board, me: number) => ({
    led: board.topics.filter(topic => topic.leadPersonId === me).length,
    moves: visibleTopics(board, { filter: "mine", lead: undefined, me }).length,
    tasks: board.tasks.filter(task => task.ownerId === me).length,
});
/** Kto ma teraz ruch w sprawie. */
export const movers = (board: Board, topicId: number) =>
    [...new Set(allItems(board).filter(item => !item.later && item.topicIds.includes(topicId)).map(item => item.who))];

/**
 * Najpierw zespół ENVI, potem strony zewnętrzne; w obu od największej liczby zaległości.
 * `led`: sprawy pokazane także wtedy, gdy ich prowadzący nie ma w nich żadnego wiersza, np. bez kroku i daty.
 */
export function groupByPerson(items: Item[], today: string, led: BoardTopic[] = []) {
    const groups = new Map<string, { key: string; name: string; ours: boolean; personId: number | null; late: number; items: Item[]; led: BoardTopic[] }>();
    const group = (key: string, name: string, ours: boolean, personId: number | null) => {
        if (!groups.has(key)) groups.set(key, { key, name, ours, personId, late: 0, items: [], led: [] });
        return groups.get(key)!;
    };
    for (const item of items) {
        const own = group(item.whoKey, item.who, item.ours, item.personId);
        own.items.push(item);
        own.late += Number(isLate(item, today));
    }
    for (const topic of led) {
        if (!topic.leadPersonId) continue;
        const own = group("p" + topic.leadPersonId, topic.leadName ?? "", true, topic.leadPersonId);
        if (!own.items.some(item => item.topicIds.includes(topic.id))) own.led.push(topic);
    }
    return [...groups.values()].sort((a, b) => Number(b.ours) - Number(a.ours) || Number(a.key === "envi") - Number(b.key === "envi") || b.late - a.late || a.name.localeCompare(b.name, "pl"));
}

/**
 * Po konflikcie: pole nieruszane przez osobę dostaje wartość z serwera, zmienione zostaje.
 * `clash` = pola, które zmieniły obie strony.
 */
export function rebase<T extends object>(values: T, base: T, current: T) {
    const next = { ...values };
    const clash: (keyof T)[] = [];
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    for (const key of Object.keys(values) as (keyof T)[]) {
        if (same(values[key], base[key])) next[key] = current[key];
        else if (!same(current[key], base[key]) && !same(current[key], values[key])) clash.push(key);
    }
    return { values: next, clash };
}
/** Tylko zmienione pola: cudza zmiana w innym polu nie zostanie cofnięta. */
export const changes = <T extends object>(values: T, base: T) =>
    Object.fromEntries(Object.entries(values).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(base[key as keyof T]))) as Partial<T>;
