import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Arrows, Target } from "./Arrows";
import { contractName, counted, distance, humanDates, projectPrompt, relationName, shortDay, weekRange, warsawDay } from "./boardText";
import { allItems, boardItems, groupByDate, Item, Scope, visibleTopics } from "./boardView";
import { isRecording, MicButton, useDictation } from "./Dictation";
import type { Board, BoardContract, BoardLetter, BoardTopic } from "./topicsApi";
import { AgentButton, box, button, ContractLink, ContractLinks, link, Move, muted, Outside, Tag, useStored } from "./ui";

export type Open = {
    topic: (id: number, edit?: boolean) => void; item: (item: Item, done?: boolean) => void;
    assign: (letter: BoardLetter) => void; create: () => void;
    /** Pisma i maile całej umowy; notatki projektu. */
    feed: (contractId: number) => void; notes: () => void;
};
const COLUMNS = [["ours", "Nasz ruch", "success"], ["both", "Nasz ruch i czekamy", "neutral"], ["waiting", "Czekamy", "warning"]] as const;
const grid = "tw-grid tw-grid-cols-1 tw-items-start tw-gap-x-[24px] tw-gap-y-[32px] md:tw-grid-cols-3";
const arrow = (folded: boolean) => <span aria-hidden="true" className="tw-inline-block tw-w-[16px] tw-text-ps-text-secondary">{folded ? "▸" : "▾"}</span>;
const surface = "tw-relative tw-z-[1] tw-bg-ps-surface-subtle";
const due = (day: string, today: string) => `${shortDay(day, today)} · ${distance(day, today)}`;

function Card({ topic, project, items, today, selected, related, onOpen }: { topic: BoardTopic; project: string; items: Item[]; today: string; selected: boolean; related: boolean; onOpen: () => void }) {
    const recording = isRecording(useDictation().job, project, "t" + topic.id);
    const active = items.filter(item => !item.later);
    // Osoba z krokiem mówi więcej niż samo pismo do odpowiedzi.
    const ours = active.find(item => item.ours && item.step) ?? active.find(item => item.ours);
    const waiting = active.find(item => !item.ours);
    const rest = active.length - Number(!!ours) - Number(!!waiting);
    const row = (item: Item) => <div>
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-x-ps-8 tw-gap-y-ps-4"><Move ours={item.ours} /><b className="tw-font-ps-semibold">{item.who}</b></div>
        <p className="!tw-mt-ps-4">{item.text}{item.date && item.date !== topic.dueDate && <span className={muted}> · do {shortDay(item.date, today)}</span>}</p>
    </div>;
    return <article data-anchor={"topic-" + topic.id} className={"tw-relative tw-z-[1] tw-flex tw-min-w-0 tw-flex-col tw-gap-ps-8 tw-rounded-ps-md tw-border tw-border-solid tw-p-ps-12 " + (recording ? "" : "hover:tw-border-ps-primary ")
        + (recording ? "tw-border-ps-danger tw-bg-ps-surface tw-shadow-[0_0_0_1px_var(--ps-danger)]" : selected ? "tw-border-ps-primary tw-bg-ps-primary-subtle tw-shadow-[0_0_0_1px_var(--ps-primary)]" : related ? "tw-border-ps-relation tw-bg-ps-surface tw-shadow-[0_0_0_1px_var(--ps-relation)]" : "tw-border-ps-border tw-bg-ps-surface tw-shadow-ps-surface")}>
        <h3 className="tw-text-ps-lg tw-font-ps-semibold tw-leading-ps-tight">
            <button type="button" data-topic={topic.id} aria-expanded={selected} onClick={onOpen}
                className={link + " tw-font-ps-semibold after:tw-absolute after:tw-inset-0 after:tw-content-['']"}>{topic.title}</button></h3>
        {ours && row(ours)}
        {waiting && row(waiting)}
        {rest > 0 && <p className={muted}>i jeszcze {counted.moves(rest)}</p>}
        {!active.length && <p className={muted}>{items.length ? "Wszystkie kroki czekają na wcześniejszy ruch" : "Bez otwartego kroku"}</p>}
        <footer className="tw-mt-ps-4 tw-flex tw-flex-col tw-gap-ps-8">
            {topic.dueDate && <div><Tag tone={topic.overdue ? "error" : "neutral"}>Termin {due(topic.dueDate, today)}</Tag></div>}
            <div className={"tw-flex tw-items-end tw-gap-ps-8 " + muted}><div className="tw-flex tw-min-w-0 tw-flex-1 tw-flex-wrap tw-gap-x-ps-8">
                {topic.leadName ? <span>Prowadzi {topic.leadName}</span> : <span className="tw-font-ps-medium tw-text-ps-danger">Nikt nie prowadzi</span>}
                <span className="push tw-whitespace-nowrap">{topic.noteCount > 0 && <><b className="tw-font-ps-semibold tw-text-ps-text">{counted.notes(topic.noteCount)}</b> · </>}{counted.letters(topic.letterCount)}</span>
                {topic.relationCount > 0 && <span className="tw-whitespace-nowrap tw-font-ps-semibold tw-text-ps-relation-fg" title={counted.relations(topic.relationCount)}>
                    <span aria-hidden="true">↔ {topic.relationCount}</span><span className="tw-sr-only">{counted.relations(topic.relationCount)}</span></span>}
            </div><span className="tw-relative tw-z-[1] tw-my-[-4px] tw-flex"><MicButton project={project} place={"t" + topic.id} label={topic.title} /></span></div>
        </footer>
    </article>;
}

/** Kroki i pisma przy każdym temacie. Pismo bez terminu odpowiedzi też jest naszym ruchem w temacie. */
function itemsByTopic(board: Board) {
    const map = new Map<number, Item[]>();
    for (const item of [...boardItems(board), ...allItems(board).filter(item => item.letter && !item.date)])
        for (const id of item.letter ? item.letter.topicIds : [item.topicId]) if (id) map.set(id, [...map.get(id) ?? [], item]);
    return map;
}
function topicLinks(board: Board, id?: number) {
    return !id ? [] : board.relations.filter(relation => relation.fromTopicId === id || relation.toTopicId === id).map(relation => {
        const out = relation.fromTopicId === id;
        return { id: out ? relation.toTopicId : relation.fromTopicId, kind: relation.kind, name: relationName({ kind: relation.kind, direction: out ? "out" : "in" }) };
    });
}
/** Końce strzałek do powiązanych tematów; temat ze zwiniętej umowy jest reprezentowany przez nagłówek umowy. */
function linkTargets(board: Board, links: ReturnType<typeof topicLinks>): Target[] {
    const contractOf = new Map(board.topics.map(item => [item.id, item.contractId]));
    return links.map(item => ({ to: "topic-" + item.id, or: contractOf.has(item.id) ? "contract-" + contractOf.get(item.id) : undefined, label: item.name, dashed: item.kind === "wspolne-pismo" }));
}

function Urgent({ contract, today, onOpen }: { contract: BoardContract; today: string; onOpen: (id: number) => void }) {
    const { urgent } = contract;
    return urgent && <button type="button" data-anchor={"urgent-" + contract.id} disabled={!urgent.topicId} onClick={() => onOpen(urgent.topicId!)}
        className="tw-relative tw-z-[1] tw-flex tw-min-w-0 tw-max-w-full tw-items-center tw-gap-ps-8 tw-rounded-ps-field tw-border-0 tw-bg-[inherit] tw-p-ps-2 tw-text-left tw-text-ps-sm tw-text-ps-text enabled:hover:tw-underline">
        <Tag tone="error">Pilne · {urgent.count}</Tag>
        <span className="tw-min-w-0"><b className={urgent.date < today ? "tw-text-ps-danger" : ""}>{due(urgent.date, today)}</b> · {urgent.label}</span></button>;
}

const ColumnHeads = ({ topics }: { topics: BoardTopic[] }) => <div className={"tw-hidden md:tw-grid " + grid}>{COLUMNS.map(([column, name, tone]) =>
    <h3 key={column} className="tw-flex tw-items-center tw-gap-ps-8 tw-text-ps-base tw-font-ps-semibold">{name}<Tag tone={tone}>{topics.filter(item => item.column === column).length}</Tag></h3>)}</div>;

/** Kafelki tematów jednej umowy. */
function ContractCards({ topics, project, byTopic, today, selected, links, onOpen }: {
    topics: BoardTopic[]; project: string; byTopic: Map<number, Item[]>; today: string; selected?: number; links: { id: number }[]; onOpen: (id: number) => void;
}) {
    const card = (item: BoardTopic) => <Card key={item.id} topic={item} project={project} items={byTopic.get(item.id) ?? []} today={today} selected={item.id === selected}
        related={links.some(other => other.id === item.id)} onOpen={() => onOpen(item.id)} />;
    const check = topics.filter(item => item.column === "check");
    return <>
        {check.length < topics.length && <div data-grid className={grid + " tw-mt-[32px]"}>
            {COLUMNS.map(([column, name]) => <div key={column} role="group" aria-label={name} className="tw-grid tw-min-w-0 tw-gap-[32px]">{topics.filter(item => item.column === column).map(card)}</div>)}
        </div>}
        {check.length > 0 && <div className="tw-mt-ps-20">
            <p className="tw-relative tw-z-[1] tw-inline-flex tw-items-center tw-gap-ps-8 tw-pr-ps-8"><b>Do sprawdzenia</b><Tag tone="warning">{check.length}</Tag><span className={muted}>bez kroku, który ktoś teraz wykonuje</span></p>
            <div data-grid className={grid + " tw-mt-[32px]"}>{check.map(card)}</div>
        </div>}
    </>;
}

const TERM_GROUPS = { late: "Po terminie", next: "Dalej", undated: "Bez terminu", later: "Po naszym ruchu" };
function Terms({ board, items, selected, open, onHide }: { board: Board; items: Item[]; selected?: number; open: Open; onHide: () => void }) {
    const titles = new Map(board.topics.map(topic => [topic.id, topic.title]));
    return <section data-terms aria-label="Terminy" className={box + " tw-z-[1] tw-max-h-[240px] tw-w-full tw-shrink-0 md:tw-sticky md:tw-top-ps-12 md:tw-max-h-[calc(100dvh-var(--feed-top)-24px)] md:tw-w-[270px] tw-self-start tw-overflow-y-auto"}>
        <header className="tw-sticky tw-top-0 tw-z-[1] tw-flex tw-items-center tw-gap-ps-8 tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-bg-ps-surface tw-px-ps-12 tw-py-ps-8">
            <h3 className="tw-text-ps-lg tw-font-ps-semibold">Terminy</h3><Tag>{items.length}</Tag>
            <button type="button" className={button.plain + " push"} onClick={onHide}>Ukryj</button>
        </header>
        {!items.length && <p className={"tw-p-ps-12 " + muted}>Brak kroków z terminem.</p>}
        {groupByDate(items, board.today, board.weekEnd).map(group => <div key={group.key}>
            <h4 className={"tw-m-0 tw-bg-ps-surface-muted tw-px-ps-12 tw-py-ps-6 tw-text-ps-sm tw-font-ps-semibold " + (group.key === "late" ? "tw-text-ps-danger" : "")}>
                {group.key === "week" ? `Ten tydzień · ${weekRange(board.weekEnd)}` : TERM_GROUPS[group.key]}</h4>
            {group.items.map(item => <button key={item.key} type="button" data-anchor={"term-" + item.key} title={item.text} onClick={() => open.item(item)}
                className={"tw-block tw-w-full tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-px-ps-12 tw-py-ps-6 tw-text-left tw-text-ps-sm hover:tw-bg-ps-surface-hover "
                    + (item.topicId && item.topicId === selected ? "tw-bg-ps-surface-selected tw-shadow-[inset_4px_0_var(--ps-primary)]" : "tw-bg-ps-surface")}>
                <span className="tw-block"><b>{shortDay(item.date!, board.today)}</b> <span className={group.key === "late" ? "tw-text-ps-danger" : "tw-text-ps-text-secondary"}>· {distance(item.date!, board.today)}</span></span>
                <span className="tw-block tw-truncate"><b className="tw-font-ps-semibold">{item.who}</b> · {item.text}</span>
                <span className="tw-block tw-truncate tw-text-ps-text-secondary">{[titles.get(item.topicId!) ?? "bez tematu", item.step?.dueKind].filter(Boolean).join(" · ")}</span>
            </button>)}
        </div>)}
    </section>;
}

const LIMIT = 5;
function Queue<T>({ title, items, tone, action, empty, children }: { title: string; items: T[]; tone?: "warning"; action?: React.ReactNode; empty: string; children: (item: T) => React.ReactNode }) {
    const [all, setAll] = useState(false);
    return <section aria-label={title} className={box + " tw-min-w-0 tw-px-ps-16 tw-py-ps-12"}>
        <div className="tw-flex tw-items-center tw-gap-ps-8"><h3 className="tw-text-ps-base tw-font-ps-semibold">{title}</h3><Tag tone={items.length ? tone : undefined}>{items.length}</Tag><span className="push" />{action}</div>
        {!items.length && <p className={"!tw-mt-ps-8 " + muted}>{empty}</p>}
        <ul className="tw-list-none tw-p-0">{items.slice(0, all ? undefined : LIMIT).map((item, index) => <li key={index} className="tw-mt-ps-8 tw-flex tw-items-start tw-justify-between tw-gap-ps-12 tw-text-ps-sm">{children(item)}</li>)}</ul>
        {items.length > LIMIT && <button type="button" className={link + " tw-mt-ps-8 tw-text-ps-sm"} onClick={() => setAll(!all)}>{all ? "Pokaż mniej" : `Pokaż wszystkie (${items.length})`}</button>}
    </section>;
}

/** Tablica w trybie planowania: umowy zaczynają zwinięte, a w ich nagłówku jest odhaczanie omówienia. */
export type PlanningMode = { contractIds: number[]; actions: (contractId: number) => React.ReactNode; coordinator: (contractId: number) => React.ReactNode; jump?: { contractId: number } };

/** Poniżej tej szerokości trzy kolumny i terminy obok nich są nieczytelne. */
const ROOM_FOR_TERMS = 1000;

export function TopicsBoard({ board, scope, selected, letterOpen, open, allClosed, onAllClosed, planning }: {
    board: Board; scope: Scope; selected?: number; open: Open; allClosed: boolean; onAllClosed: () => void; planning?: PlanningMode;
    /** Obok otwarte jest pismo albo mail w szerszym panelu. */
    letterOpen?: boolean;
}) {
    const { today } = board;
    const { total } = useDictation();
    const [termsOn, setTerms] = useStored("ps-topics-deadlines", "");
    const [folded, setFolded] = useState<ReadonlySet<number>>(() => new Set(planning && board.contracts.map(contract => contract.id)));
    const root = useRef<HTMLDivElement>(null);
    // Przy piśmie terminy składają się do przycisku, a wracają same; zapamiętany wybór osoby się nie zmienia.
    const [tight, setTight] = useState(false);
    const [peek, setPeek] = useState(false);
    useLayoutEffect(() => {
        if (!letterOpen) return;
        const measure = () => setTight(root.current!.clientWidth < ROOM_FOR_TERMS);
        const observer = new ResizeObserver(measure);
        observer.observe(root.current!);
        measure();
        return () => { observer.disconnect(); setTight(false); setPeek(false); };
    }, [letterOpen]);
    const tucked = tight && !peek;
    const jump = planning?.jump;
    useEffect(() => {
        if (!jump) return;
        setFolded(now => { const next = new Set(now); next.delete(jump.contractId); return next; });
        root.current?.querySelector(`[data-anchor="contract-${jump.contractId}"]`)?.scrollIntoView({ block: "center" });
    }, [jump]);
    const topics = visibleTopics(board, scope);
    const shown = new Set(topics.map(topic => topic.id));
    const byTopic = useMemo(() => itemsByTopic(board), [board]);
    // Panel terminów idzie za filtrem tematów, więc kafelek i jego terminy znikają razem.
    const dated = boardItems(board).filter(item => item.date && !item.later && (item.topicId ? shown.has(item.topicId) : scope.filter === "all" && scope.lead === undefined));
    // Najpierw nasza umowa (ma oznaczenie ENVI), potem umowy wykonawców.
    const contracts = board.contracts.filter(contract => topics.some(topic => topic.contractId === contract.id) || contract.urgent || planning?.contractIds.includes(contract.id)).sort((a, b) => Number(!a.ourId) - Number(!b.ourId));
    const quiet = board.contracts.filter(contract => !contracts.includes(contract));
    const allFolded = contracts.length > 0 && contracts.every(contract => folded.has(contract.id));
    const project = board.projects[0];

    const topic = topics.find(item => item.id === selected);
    // W planowaniu miejsce zajmuje lista projektów; przy otwartym temacie jego terminy są w panelu obok.
    const terms = planning && topic || tucked ? "" : termsOn;
    const links = topicLinks(board, topic?.id);
    const targets: Target[] = !topic ? [] : [
        ...linkTargets(board, links.filter(item => shown.has(item.id))),
        ...(terms ? dated.filter(item => item.topicId === topic.id || item.letter?.topicIds.includes(topic.id)).map(item => ({ to: "term-" + item.key, label: "termin" }))
            : topic.dueDate && topic.dueDate <= board.weekEnd ? [{ to: "urgent-" + topic.contractId, label: "termin tematu" }] : []),
    ];
    const fold = (id: number) => setFolded(now => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; });

    const section = (contract: BoardContract) => {
        const own = topics.filter(item => item.contractId === contract.id);
        const isFolded = folded.has(contract.id);
        const urgent = <span className={surface + " tw-min-w-0 tw-max-w-full"}><Urgent contract={contract} today={today} onOpen={open.topic} /></span>;
        return <section key={contract.id} aria-label={contractName(contract)} className="tw-mt-ps-20">
            <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-x-ps-10 tw-gap-y-ps-4">
                <h3 data-anchor={"contract-" + contract.id} className={surface + " tw-min-w-0 tw-pr-ps-8 tw-text-ps-md tw-font-ps-semibold"}>
                    {planning ? <button type="button" className="tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-font-ps-semibold tw-text-ps-text" aria-expanded={!isFolded} onClick={() => fold(contract.id)}>
                        {arrow(isFolded)}{contractName(contract)}</button>
                        : <><button type="button" className="tw-border-0 tw-bg-transparent tw-p-0" aria-expanded={!isFolded} aria-label={`${isFolded ? "Rozwiń" : "Zwiń"} umowę ${contractName(contract)}`} onClick={() => fold(contract.id)}>{arrow(isFolded)}</button>
                            <ContractLink id={contract.id} className="tw-font-ps-semibold tw-text-ps-text tw-no-underline hover:tw-text-ps-link hover:tw-underline">{contractName(contract)}</ContractLink></>}</h3>
                <span className={surface + " tw-flex tw-gap-ps-10 tw-pr-ps-8"}>{planning && <Outside href={`#/contract/${contract.id}`}>Kontrakt w PS</Outside>}<button type="button" className={link + " tw-whitespace-nowrap tw-text-ps-sm"} aria-label={`Pisma i maile umowy ${contractName(contract)}`} onClick={() => open.feed(contract.id)}>Pisma i maile</button><ContractLinks contract={contract} /></span>
                <i className="tw-h-[1px] tw-min-w-[12px] tw-flex-1 tw-bg-ps-border" />
                {!planning && urgent}
                <span className={surface + " tw-pl-ps-8 " + muted}>{counted.topics(own.length)}</span>
                {planning && <span className={surface + " tw-flex tw-flex-wrap tw-items-center tw-gap-ps-10 tw-pl-ps-8"}>{planning.actions(contract.id)}</span>}
                {planning && <div className="tw-flex tw-basis-full tw-flex-wrap tw-items-center tw-gap-x-ps-10 tw-gap-y-ps-4 tw-pl-[16px]"><span className={surface + " " + muted}>{planning.coordinator(contract.id)}</span>{urgent}</div>}
            </div>
            {!isFolded && planning && !own.length && <p className={"!tw-mt-ps-8 tw-pl-[16px] " + muted}>Brak otwartych tematów w tej umowie.</p>}
            {!isFolded && <ContractCards topics={own} project={contract.projectOurId} byTopic={byTopic} today={today} selected={topic?.id} links={links} onOpen={open.topic} />}
        </section>;
    };
    const loose = board.steps.filter(step => !step.topicId);
    const unassigned = board.replyLetters.filter(letter => !letter.topicIds.length);
    const noProjectTopics = !board.topics.length;

    return <div ref={root} className="tw-px-[24px] tw-pb-[32px] tw-pt-ps-16">
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-ps-10">
            {!planning && <h2 className="tw-text-ps-xl tw-font-ps-semibold">{project?.alias || project?.name}</h2>}
            <span className="push" />
            {project && <MicButton wide project={project.ourId} place="p" label="Cały projekt" />}
            {total !== undefined && <button type="button" className={button.outline} onClick={open.notes}>Notatki · {total}</button>}
            {!planning && <button type="button" className={button.primary} onClick={open.create}>+ Nowy temat</button>}
            {project && <AgentButton small label="Przejrzyj projekt" prompt={projectPrompt(project)} />}
            {(!termsOn || tucked && !(planning && topic)) && <button type="button" className={button.plain} onClick={() => { setTerms("1"); setPeek(tight); }}>Pokaż terminy · {dated.length}</button>}
            {contracts.length > 0 && <button type="button" className={link} onClick={() => setFolded(new Set(allFolded ? [] : contracts.map(contract => contract.id)))}>{allFolded ? "Rozwiń wszystkie" : "Zwiń wszystkie"}</button>}
        </div>
        <div className={"tw-relative tw-mt-ps-16 tw-flex tw-flex-col md:tw-flex-row " + (terms && topic ? "tw-gap-[64px]" : "tw-gap-[24px]")}>
            {terms && <Terms board={board} items={dated} selected={topic?.id} open={open} onHide={() => { if (tight) setPeek(false); else setTerms(""); }} />}
            <div className="tw-min-w-0 tw-flex-1">
                {topics.length > 0 && <ColumnHeads topics={topics} />}
                {!topics.length && <div className={box + " tw-grid tw-justify-items-start tw-gap-ps-8 tw-p-ps-24"}>
                    <h3 className="tw-text-ps-xl tw-font-ps-semibold">{noProjectTopics ? "Brak otwartych tematów" : "Żaden temat nie pasuje do filtrów"}</h3>
                    <p>{!noProjectTopics ? "Zmień filtr albo osobę prowadzącą." : unassigned.length ? "Są jednak pisma, które czekają na odpowiedź. Przypisz je poniżej do nowego tematu." : "Nie ma też pism wymagających odpowiedzi."}</p>
                    {noProjectTopics && <a className={button.outline + " tw-no-underline"} href="#/projects">Pokaż projekty w PS</a>}
                </div>}
                {contracts.map(section)}
                {quiet.length > 0 && topics.length > 0 && <p className={"!tw-mt-ps-20 " + muted}>Bez {scope.filter === "all" && scope.lead === undefined ? "otwartych tematów" : "tematów w tym filtrze"}: {quiet.map(contractName).join("; ")}</p>}
                <div className="tw-relative tw-z-[1] tw-mt-[32px] tw-grid tw-gap-ps-16 min-[1024px]:tw-grid-cols-2">
                    <Queue title="Pisma jeszcze nie na tablicy" items={unassigned} empty="Wszystkie pisma do odpowiedzi mają swój temat.">{letter => <>
                        <span><b>{letter.number || "bez numeru"}</b> · {letter.description}{letter.registrationDate && ` · wpłynęło ${shortDay(letter.registrationDate, today)}`}{letter.responseDueDate && ` · odpowiedź do ${shortDay(letter.responseDueDate, today)}`}</span>
                        <span className="tw-flex tw-shrink-0 tw-gap-ps-10"><Outside href={letter.documentUrl}>Otwórz pismo</Outside>
                            <button type="button" className={link + " tw-text-ps-sm"} aria-label={`Przypisz pismo ${letter.number || letter.description}`} onClick={() => open.assign(letter)}>Przypisz</button></span></>}</Queue>
                    <Queue title="Zadania PS w trakcie" items={board.tasks} empty="Brak zadań w trakcie." action={<a className={link + " tw-text-ps-sm"} href="#/tasksGlobal">Otwórz zadania</a>}>{task => <>
                        <span><b>{task.ownerName || "nikt nie wskazany"}</b> · {task.name}</span>{task.deadline && <Tag tone={task.deadline < today ? "error" : "neutral"}>do {shortDay(task.deadline, today)}</Tag>}</>}</Queue>
                    <Queue title="Uwagi" items={board.notices} tone="warning" empty="Brak uwag.">{notice => <>
                        <span>{humanDates(notice.message, today)}</span>
                        <span className="tw-flex tw-shrink-0 tw-gap-ps-10"><Outside href={notice.documentUrl}>Otwórz pismo</Outside>
                            {notice.topicId && <button type="button" className={link + " tw-text-ps-sm"} onClick={() => open.topic(notice.topicId!, notice.kind === "no-lead")}>{notice.kind === "no-lead" ? "Wskaż osobę" : "Otwórz temat"}</button>}</span></>}</Queue>
                    <Queue title={allClosed ? "Zamknięte" : "Zamknięte w 14 dni"} items={board.closedTopics} empty="Żadnego nie zamknięto." action={!allClosed && board.olderClosedCount > 0 &&
                        <button type="button" className={link + " tw-text-ps-sm"} onClick={onAllClosed}>Pokaż starsze ({board.olderClosedCount})</button>}>{closed => <span>
                        <b>{shortDay(warsawDay(closed.closedAt!), today)}</b> · <button type="button" data-topic={closed.id} className={link + " tw-text-ps-sm"} onClick={() => open.topic(closed.id)}>{closed.title}</button> · {closed.closedBasis}</span>}</Queue>
                    {loose.length > 0 && <Queue title="Kroki umów bez tematu" items={boardItems(board).filter(item => item.step && !item.topicId)} empty="">{item => <>
                        <span><b>{item.who}</b> · {item.text}{item.date && ` · ${due(item.date, today)}`}</span>
                        <span className="tw-flex tw-shrink-0 tw-gap-ps-10"><button type="button" className={link + " tw-text-ps-sm"} onClick={() => open.item(item)}>Zmień</button>
                            <button type="button" className={link + " tw-text-ps-sm"} onClick={() => open.item(item, true)}>Wykonane</button></span></>}</Queue>}
                </div>
            </div>
            {topic && !folded.has(topic.contractId) && <Arrows from={"topic-" + topic.id} targets={targets} />}
        </div>
    </div>;
}
