import { expect, it } from "vitest";
import { counted, distance, eventText, humanDates, shortDay, warsawDay, weekRange } from "./boardText";
import { boardItems, changes, groupByDate, groupByPerson, movers, rebase, visibleItems, visibleTopics, workload } from "./boardView";
import type { Board, BoardTopic, Step } from "./topicsApi";

const today = "2026-12-23";
const step = (id: number, over: Partial<Step>): Step => ({
    id, contractId: 1, topicId: 1, action: `krok ${id}`, personId: null, entityId: null, partyName: null, performerName: "Wodrem", dueDate: null, conditionText: null, dueKind: null,
    sourceText: null, sourceLetterId: null, sourceLetterNumber: null, status: "OPEN", doneAt: null, outcome: null, remindedAt: null, version: 1, ...over,
});
const topic = (id: number, over: Partial<BoardTopic>) => ({ id, contractId: 1, title: `temat ${id}`, leadPersonId: 7, column: "ours", overdue: false, ...over }) as BoardTopic;
const board = {
    today, weekEnd: "2026-12-27",
    topics: [topic(1, { overdue: true }), topic(2, { column: "waiting", leadPersonId: null }), topic(3, { column: "both", leadPersonId: 8, leadName: "Olga" }), topic(4, { column: "check" })],
    steps: [
        step(1, { personId: 7, performerName: "Anna", dueDate: "2026-12-22" }),
        step(2, { topicId: 2, partyName: "Wodrem", dueDate: "2026-12-28" }),
        step(3, { topicId: 3, personId: 7, performerName: "Anna", dueDate: "2026-12-27" }),
        step(4, { topicId: 4, personId: 7, performerName: "Anna", dueDate: "2026-12-01", conditionText: "gmina odpowie" }),
        step(5, { topicId: null, entityId: 5, performerName: "Gmina" }),
    ],
    replyLetters: [{ id: 9, contractId: 1, number: "PZ 1", responseDueDate: today, topicIds: [3] }, { id: 10, contractId: 1, number: "PZ 2", responseDueDate: null, topicIds: [] }],
} as unknown as Board;
const topics = (scope: Parameters<typeof visibleTopics>[1]) => visibleTopics(board, scope).map(item => item.id);
const items = (scope: Parameters<typeof visibleItems>[1]) => visibleItems(board, scope).map(item => item.key);

it("filtry tematów: mój ruch, czekamy, po terminie i prowadzący, także nikt", () => {
    expect(topics({ filter: "all", lead: undefined })).toEqual([1, 2, 3, 4]);
    // Krok czekający na warunek nie jest jeszcze moim ruchem.
    expect(topics({ filter: "mine", lead: undefined, me: 7 })).toEqual([1, 3]);
    expect(topics({ filter: "waiting", lead: undefined })).toEqual([2, 3]);
    expect(topics({ filter: "overdue", lead: undefined })).toEqual([1]);
    expect(topics({ filter: "all", lead: null })).toEqual([2]);
    expect(topics({ filter: "mine", lead: 8, me: 7 })).toEqual([3]);
});
it("filtry kroków: krok z warunkiem nie jest zaległy, krok bez tematu znika przy wybranym prowadzącym", () => {
    expect(items({ filter: "overdue", lead: undefined })).toEqual(["s1"]);
    expect(items({ filter: "waiting", lead: undefined })).toEqual(["s2", "s5"]);
    expect(items({ filter: "all", lead: null })).toEqual(["s2"]);
});
it("odpowiedź na pismo ma osoba z kroku z tego pisma, potem prowadzący, a bez nich nikt wskazany", () => {
    const reply = (over: Partial<Board>) => { const { who, personId } = boardItems({ ...board, ...over }).find(item => item.key === "l9")!; return [who, personId]; };
    const led = [topic(3, { leadPersonId: 8, leadName: "Olga" })];
    expect(reply({ topics: led })).toEqual(["Olga", 8]);
    expect(reply({ topics: led, steps: [step(6, { topicId: 3, personId: 7, performerName: "Anna", sourceLetterId: 9 })] })).toEqual(["Anna", 7]);
    expect(reply({ topics: [topic(3, { leadPersonId: null })] })).toEqual(["ENVI, osoba niewskazana", null]);
    // Pismo bez terminu odpowiedzi też jest ruchem prowadzącego.
    const undated = { ...board, topics: led, steps: [], replyLetters: board.replyLetters.map(letter => ({ ...letter, topicIds: [3], responseDueDate: null })) };
    expect(visibleTopics(undated, { filter: "mine", lead: undefined, me: 8 }).map(item => item.id)).toEqual([3]);
});
it("grupuje po dacie z granicą w niedzielę i po osobach z zespołem na początku", () => {
    expect(groupByDate(boardItems(board), today, board.weekEnd).map(group => [group.key, group.items.map(item => item.key)]))
        .toEqual([["late", ["s1"]], ["week", ["l9", "s3"]], ["next", ["s2"]], ["undated", ["s5"]], ["later", ["s4"]]]);
    expect(groupByPerson(boardItems(board), today).map(group => [group.name, group.ours, group.late]))
        .toEqual([["Anna", true, 1], ["Olga", true, 0], ["Gmina", false, 0], ["Wodrem", false, 0]]);
});
it("obciążenie liczy tematy prowadzone i te z ruchem osobno, a temat bez kroku i daty zostaje u prowadzącego", () => {
    const full = { ...board, tasks: [{ id: 1, ownerId: 7 }, { id: 2, ownerId: 8 }] } as Board;
    // Anna prowadzi 1 i 4, ruch ma w 1 i 3; krok z warunkiem w 4 to jeszcze nie ruch.
    expect(workload(full, 7)).toEqual({ led: 2, moves: 2, tasks: 1 });
    expect(workload(full, 8)).toEqual({ led: 1, moves: 1, tasks: 1 });
    const led = [...board.topics, topic(5, { column: "check", leadPersonId: 9, leadName: "Jan" })];
    const groups = groupByPerson(boardItems(board), today, led);
    expect(groups.map(group => [group.name, group.led.map(item => item.id)])).toEqual([["Anna", []], ["Jan", [5]], ["Olga", []], ["Gmina", []], ["Wodrem", []]]);
    expect([movers(board, 3), movers(board, 4)]).toEqual([["Anna", "Olga"], []]);
});
it("wspólne pismo ma jeden wiersz, ale filtr prowadzącego i ruch widzą każdy jego temat", () => {
    const shared = { ...board, steps: [], topics: [topic(1, { leadName: "Anna" }), topic(3, { leadPersonId: 8, leadName: "Olga" })],
        replyLetters: [{ ...board.replyLetters[0], topicIds: [1, 3] }] } as Board;
    const rows = (lead?: number) => visibleItems(shared, { filter: "all", lead }).map(item => [item.key, item.topicId]);
    expect([rows(), rows(7), rows(8), rows(9)]).toEqual([[["l9", 1]], [["l9", 1]], [["l9", 3]], []]);
    expect(visibleTopics(shared, { filter: "mine", lead: undefined, me: 7 }).map(item => item.id)).toEqual([1, 3]);
});
it("odmienia liczby i podaje daty po polsku, w czasie polskim", () => {
    expect([1, 2, 5, 12, 22, 0].map(counted.letters)).toEqual(["1 pismo", "2 pisma", "5 pism", "12 pism", "22 pisma", "0 pism"]);
    expect([1, 3, 9].map(counted.openTopics)).toEqual(["1 otwarty temat", "3 otwarte tematy", "9 otwartych tematów"]);
    expect(["2026-12-22", today, "2026-12-24", "2027-01-04", "2026-12-20"].map(day => distance(day, today))).toEqual(["1 dzień po terminie", "dziś", "za 1 dzień", "za 12 dni", "3 dni po terminie"]);
    expect([shortDay("2027-01-04", today), shortDay("2025-01-04", today)]).toEqual(["4 sty", "4 sty 2025"]);
    expect([weekRange("2026-12-27"), weekRange("2027-01-03")]).toEqual(["21–27 grudnia", "28 grudnia – 3 stycznia"]);
    // 23:30 UTC to w Polsce już następny dzień.
    expect(warsawDay("2026-12-22T23:30:00Z")).toBe(today);
    expect(humanDates("Termin minął 2026-12-22.", today)).toBe("Termin minął 22 gru.");
});
it("historia mówi zdaniami, bez nazw pól", () => {
    const event = (kind: string, before: object | null, after: object) => eventText({ id: 1, kind, personName: null, isByAgent: false, createdAt: today, before, after }, today);
    const one = step(1, { performerName: "Anna", dueDate: "2026-12-22" });
    expect(event("STEP_UPDATED", one, { ...one, dueDate: "2026-12-30" })).toBe("Poprawiono krok „krok 1”: termin 30 gru zamiast 22 gru");
    expect(event("STEP_DONE", one, { ...one, outcome: "Gmina się zgadza" })).toBe("Gmina się zgadza");
    expect(event("STEP_DONE", one, one)).toBe("Wykonano: krok 1");
    const record = { title: "A", summary: null, leadPersonId: null, letterIds: [1], caseIds: [], relations: [] };
    expect(event("TOPIC_UPDATED", record, { ...record, letterIds: [1, 2, 3] })).toBe("Dodano 2 pisma");
});
it("po konflikcie zostawia zmiany osoby, bierze cudze i wskazuje pola zmienione przez obie strony", () => {
    const base = { title: "A", summary: "x", lead: 1 };
    const { values, clash } = rebase({ ...base, title: "Moje" }, base, { title: "Cudze", summary: "nowy", lead: 1 });
    expect(values).toEqual({ title: "Moje", summary: "nowy", lead: 1 });
    expect(clash).toEqual(["title"]);
    expect(changes(values, { title: "Cudze", summary: "nowy", lead: 1 })).toEqual({ title: "Moje" });
});
