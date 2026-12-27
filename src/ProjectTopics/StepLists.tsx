import React, { useEffect, useRef, useState } from "react";
import { useNarrow } from "../Correspondence/splitLayout";
import { counted, distance, shortDay, warsawDay, weekRange } from "./boardText";
import { groupByDate, groupByPerson, isLate, Item, movers, Scope, visibleItems, visibleTopics, workload } from "./boardView";
import { TakeTopic } from "./TopicForms";
import type { Board, BoardTopic } from "./topicsApi";
import { box, link, muted, Tag } from "./ui";

type Props = { board: Board; scope: Scope; selected?: number; onOpen: (item: Item) => void };
const GROUPS = { late: "Po terminie", next: "Dalej", undated: "Bez terminu", later: "Po wcześniejszym ruchu" };

function useNames(board: Board) {
    const projects = new Map(board.contracts.map(contract => [contract.id, contract.projectOurId]));
    const topics = new Map(board.topics.map(topic => [topic.id, topic.title]));
    return { projectOf: (contractId: number) => projects.get(contractId), project: (item: Item) => projects.get(item.contractId), topic: (item: Item) => topics.get(item.topicId!) ?? "Bez tematu" };
}
const reminder = (item: Item, today: string) => item.remindedAt && `mail wysłany ${shortDay(warsawDay(item.remindedAt), today)}`;
const Nothing = () => <p className={box + " tw-p-ps-24"}>Żaden krok nie pasuje do filtrów.</p>;
const isSelected = (item: Item, selected?: number) => !!selected && item.topicIds.includes(selected);
/** Wspólne pismo ma jeden wiersz, więc prowadzi z niego odnośnik do każdego jego tematu. */
function SharedTopics({ item, board, onTopic }: { item: Item; board: Board; onTopic: (id: number) => void }) {
    const topics = item.topicIds.length > 1 ? board.topics.filter(topic => item.topicIds.includes(topic.id)) : [];
    return topics.length < 2 ? null : <p className={"tw-flex tw-flex-wrap tw-gap-x-ps-10 " + muted}>Pismo w {counted.inTopics(topics.length)}: {topics.map(topic =>
        <button key={topic.id} type="button" data-topic={topic.id} className={link + " tw-text-ps-sm"} onClick={() => onTopic(topic.id)}>{topic.title}</button>)}</p>;
}

export function ByDate({ board, scope, selected, onOpen, onTopic }: Props & Pick<Take, "onTopic">) {
    const { today, weekEnd } = board;
    const names = useNames(board);
    const groups = groupByDate(visibleItems(board, scope), today, weekEnd);
    return <div className="tw-px-[24px] tw-pb-[32px]">
        {!groups.length && <div className="tw-pt-ps-16"><Nothing /></div>}
        {groups.map(group => <section key={group.key} className="tw-mt-ps-20">
            <h2 className={"tw-flex tw-items-center tw-gap-ps-8 tw-text-ps-xl tw-font-ps-semibold " + (group.key === "late" ? "tw-text-ps-danger" : "")}>
                {group.key === "week" ? `Ten tydzień · ${weekRange(weekEnd)}` : GROUPS[group.key]} <Tag>{group.items.length}</Tag></h2>
            <ul className={box + " !tw-mt-ps-10 tw-list-none tw-p-0"}>{group.items.map(item => <li key={item.key}
                className={"tw-flex tw-flex-wrap tw-gap-x-ps-18 tw-gap-y-ps-4 tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-px-ps-16 tw-py-ps-12 last:tw-border-b-0 " + (isSelected(item, selected) ? "tw-bg-ps-surface-selected" : "")}>
                <b className={"tw-w-[110px] " + (group.key === "late" ? "tw-text-ps-danger" : "")}>{!item.date ? "bez terminu" : item.date === today ? `Dziś · ${shortDay(item.date)}`
                    : group.key === "late" ? `${shortDay(item.date, today)} · ${distance(item.date, today).replace(" po terminie", "")}` : shortDay(item.date, today)}</b>
                <span className="tw-w-[130px]">{names.project(item)}</span>
                <div className="tw-min-w-[220px] tw-flex-1">
                    <button type="button" data-topic={item.topicId ?? undefined} className={link} onClick={() => onOpen(item)}>{names.topic(item)}</button>
                    <p className={muted}>{item.text}{item.step?.conditionText && ` Dopiero gdy: ${item.step.conditionText}`}</p>
                    <SharedTopics item={item} board={board} onTopic={onTopic} />
                </div>
                <span className="tw-w-[170px]">{item.who}</span>
                <span className="tw-w-[95px]"><Tag tone={item.ours ? "success" : "warning"}>{item.ours ? "Nasz ruch" : "Czekamy"}</Tag></span>
                <span className={"tw-w-[140px] " + muted}>{reminder(item, today)}</span>
            </li>)}</ul>
        </section>)}
    </div>;
}

const FIRST = 5;
/** Tematy do wzięcia. Kto kliknie pierwszy, ten prowadzi. */
function Unled({ topics, board, selected, onTopic, onTaken, onStale }: { topics: BoardTopic[]; board: Board; selected?: number } & Take) {
    const [all, setAll] = useState(false);
    // Na telefonie zaczyna zwinięta, żeby pod nią od razu było widać osoby.
    const first = useNarrow() ? 0 : FIRST;
    const title = useRef<HTMLHeadingElement>(null);
    const projects = new Map(board.contracts.map(contract => [contract.id, contract.projectOurId]));
    const sorted = [...topics].sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
    return <section aria-label="Bez prowadzącego" className={box + " tw-mb-ps-20 tw-min-w-0"}>
        <header className="tw-flex tw-items-center tw-gap-ps-8 tw-px-ps-16 tw-py-ps-12"><h2 ref={title} tabIndex={-1} className="tw-text-ps-lg tw-font-ps-semibold">Bez prowadzącego</h2><Tag>{topics.length}</Tag></header>
        <ul className="tw-list-none tw-p-0">{(all ? sorted : sorted.slice(0, first)).map(topic => <li key={topic.id}
            className={"tw-flex tw-flex-wrap tw-items-center tw-gap-x-ps-16 tw-gap-y-ps-8 tw-border-0 tw-border-t tw-border-solid tw-border-ps-border tw-px-ps-16 tw-py-ps-10 " + (topic.id === selected ? "tw-bg-ps-surface-selected" : "")}>
            <div className="tw-min-w-[200px] tw-flex-1"><button type="button" data-topic={topic.id} className={link} onClick={() => onTopic(topic.id)}>{topic.title}</button>
                <p className={muted}>{projects.get(topic.contractId)} · {topic.dueDate ? `termin ${shortDay(topic.dueDate, board.today)}` : "bez terminu"}</p></div>
            <TakeTopic topic={topic} onStale={onStale} onDone={message => { title.current?.focus({ preventScroll: true }); onTaken(message); }} /></li>)}</ul>
        {topics.length > first && <button type="button" aria-expanded={all} className={link + " tw-px-ps-16 tw-py-ps-10"} onClick={() => setAll(!all)}>{all ? "Pokaż mniej" : `Pokaż wszystkie (${topics.length})`}</button>}
    </section>;
}

export type Take = { onTopic: (id: number) => void; onTaken: (message: string) => void; onStale: () => void };
export function ByPerson({ board, scope, selected, onOpen, ...take }: Props & Take) {
    const { today } = board;
    const names = useNames(board);
    const topics = visibleTopics(board, scope);
    const unled = topics.filter(topic => !topic.leadPersonId);
    const items = visibleItems(board, scope);
    const shown = new Set(items.flatMap(item => item.topicIds));
    // Wybrany filtr pyta o ruchy; bez wiersza zostaje w „Mój ruch” tylko temat z odpowiedzią bez terminu.
    const groups = groupByPerson(items, today, scope.filter === "all" ? topics : scope.filter === "mine" ? topics.filter(topic => !shown.has(topic.id)) : []);
    // Po wzięciu ostatniego tematu sekcja znika razem z fokusem, więc przejmuje go cały widok.
    const root = useRef<HTMLDivElement>(null);
    const hadUnled = useRef(false);
    useEffect(() => {
        if (hadUnled.current && !unled.length && document.activeElement === document.body) root.current?.focus({ preventScroll: true });
        hadUnled.current = unled.length > 0;
    }, [unled.length]);
    const load = (id: number) => {
        const { led, moves, tasks } = workload(board, id);
        return <>prowadzi {counted.leads(led)} · ma ruch w {counted.inTopics(moves)}{tasks > 0 && <> · <a className={link} href="#/tasksGlobal">{counted.tasks(tasks)}</a></>}</>;
    };
    return <div ref={root} tabIndex={-1} role="group" aria-label="Tematy według osób" className="tw-px-[24px] tw-pb-[32px] tw-pt-ps-20 tw-outline-none">
        {unled.length > 0 && <Unled topics={unled} board={board} selected={selected} {...take} />}
        {!groups.length && !unled.length && <Nothing />}
        <div className="tw-grid tw-grid-cols-[repeat(auto-fit,minmax(min(100%,400px),1fr))] tw-items-start tw-gap-ps-20">{groups.map(group => <section key={group.key} aria-label={group.name} className={box + " tw-min-w-0"}>
            <header className="tw-flex tw-flex-wrap tw-items-center tw-gap-ps-8 tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-px-ps-16 tw-py-ps-12">
                <div><h2 className="tw-text-ps-lg tw-font-ps-semibold">{group.name}</h2><span className={muted}>{group.personId ? load(group.personId) : group.ours ? "zespół ENVI" : "strona zewnętrzna"}</span></div>
                <span className="push" />{group.late > 0 && <Tag tone="error">{group.late} po terminie</Tag>}{group.items.length > 0 && <Tag>{counted.items(group.items.length)}</Tag>}
            </header>
            <ul className="tw-list-none tw-p-0">{group.items.map(item => <li key={item.key}
                className={"tw-grid tw-grid-cols-[78px_minmax(0,1fr)_auto] tw-gap-ps-10 tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-px-ps-16 tw-py-ps-10 last:tw-border-b-0 " + (isSelected(item, selected) ? "tw-bg-ps-surface-selected" : "")}>
                <b className={isLate(item, today) ? "tw-text-ps-danger" : ""}>{!item.date ? <span className="tw-font-ps-normal tw-text-ps-text-secondary">bez daty</span> : item.date === today ? "Dziś" : shortDay(item.date, today)}</b>
                <div><button type="button" data-topic={item.topicId ?? undefined} className={link} onClick={() => onOpen(item)}>{item.text}</button>
                    <p className={muted}>{names.topic(item)} · {names.project(item)}{item.later && ` · dopiero gdy: ${item.step!.conditionText}`}</p>
                    <SharedTopics item={item} board={board} onTopic={take.onTopic} /></div>
                <span className={muted}>{reminder(item, today)}</span>
            </li>)}
            {group.led.map(topic => <li key={"t" + topic.id} className={"tw-grid tw-grid-cols-[78px_minmax(0,1fr)] tw-gap-ps-10 tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-px-ps-16 tw-py-ps-10 last:tw-border-b-0 " + (topic.id === selected ? "tw-bg-ps-surface-selected" : "")}>
                <span className="tw-text-ps-text-secondary">prowadzi</span>
                <div><button type="button" data-topic={topic.id} className={link} onClick={() => take.onTopic(topic.id)}>{topic.title}</button>
                    <p className={muted}>{names.projectOf(topic.contractId)} · {movers(board, topic.id).length ? `ruch: ${movers(board, topic.id).join(", ")}` : "nikt nie ma teraz ruchu"}</p></div>
            </li>)}</ul>
        </section>)}</div>
    </div>;
}
