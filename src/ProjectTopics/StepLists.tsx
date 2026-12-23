import React from "react";
import { counted, distance, shortDay, warsawDay, weekRange } from "./boardText";
import { groupByDate, groupByPerson, isLate, Item, Scope, visibleItems } from "./boardView";
import type { Board } from "./topicsApi";
import { box, link, muted, Tag } from "./ui";

type Props = { board: Board; scope: Scope; selected?: number; onOpen: (item: Item) => void };
const GROUPS = { late: "Po terminie", next: "Dalej", undated: "Bez terminu", later: "Po wcześniejszym ruchu" };

function useNames(board: Board) {
    const projects = new Map(board.contracts.map(contract => [contract.id, contract.projectOurId]));
    const topics = new Map(board.topics.map(topic => [topic.id, topic.title]));
    return { project: (item: Item) => projects.get(item.contractId), topic: (item: Item) => topics.get(item.topicId!) ?? "Bez sprawy" };
}
const reminder = (item: Item, today: string) => item.remindedAt && `mail wysłany ${shortDay(warsawDay(item.remindedAt), today)}`;
const Nothing = () => <p className={box + " tw-p-ps-24"}>Żaden krok nie pasuje do filtrów.</p>;
const isSelected = (item: Item, selected?: number) => !!item.topicId && item.topicId === selected;

export function ByDate({ board, scope, selected, onOpen }: Props) {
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
                </div>
                <span className="tw-w-[170px]">{item.who}</span>
                <span className="tw-w-[95px]"><Tag tone={item.ours ? "success" : "warning"}>{item.ours ? "Nasz ruch" : "Czekamy"}</Tag></span>
                <span className={"tw-w-[140px] " + muted}>{reminder(item, today)}</span>
            </li>)}</ul>
        </section>)}
    </div>;
}

export function ByPerson({ board, scope, selected, onOpen }: Props) {
    const { today } = board;
    const names = useNames(board);
    const groups = groupByPerson(visibleItems(board, scope), today);
    return <div className="tw-px-[24px] tw-pb-[32px] tw-pt-ps-20">
        {!groups.length && <Nothing />}
        <div className="tw-grid tw-items-start tw-gap-ps-20 lg:tw-grid-cols-2">{groups.map(group => <section key={group.key} aria-label={group.name} className={box + " tw-min-w-0"}>
            <header className="tw-flex tw-flex-wrap tw-items-center tw-gap-ps-8 tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-px-ps-16 tw-py-ps-12">
                <div><h2 className="tw-text-ps-lg tw-font-ps-semibold">{group.name}</h2><span className={muted}>{group.ours ? "zespół ENVI" : "strona zewnętrzna"}</span></div>
                <span className="push" />{group.late > 0 && <Tag tone="error">{group.late} po terminie</Tag>}<Tag>{counted.open(group.items.length)}</Tag>
            </header>
            <ul className="tw-list-none tw-p-0">{group.items.map(item => <li key={item.key}
                className={"tw-grid tw-grid-cols-[78px_minmax(0,1fr)_auto] tw-gap-ps-10 tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-px-ps-16 tw-py-ps-10 last:tw-border-b-0 " + (isSelected(item, selected) ? "tw-bg-ps-surface-selected" : "")}>
                <b className={isLate(item, today) ? "tw-text-ps-danger" : ""}>{!item.date ? <span className="tw-font-ps-normal tw-text-ps-text-secondary">bez daty</span> : item.date === today ? "Dziś" : shortDay(item.date, today)}</b>
                <div><button type="button" data-topic={item.topicId ?? undefined} className={link} onClick={() => onOpen(item)}>{item.text}</button>
                    <p className={muted}>{names.topic(item)} · {names.project(item)}{item.later && ` · dopiero gdy: ${item.step!.conditionText}`}</p></div>
                <span className={muted}>{reminder(item, today)}</span>
            </li>)}</ul>
        </section>)}</div>
    </div>;
}
