import { ScreenTitle } from "../React/MainWindow/ScreenTitle";
import React, { useEffect, useMemo, useState } from "react";
import { useScrumboardEvents } from "../Scrumboard/useScrumboardEvents";
import { Arrows } from "./Arrows";
import { contractName, counted, distance, longDay, shortDay } from "./boardText";
import { boardItems, isLate } from "./boardView";
import { Board, Planning, PlanningProject, ReviewState, topicsApi, useSave } from "./topicsApi";
import { ColumnHeads, ContractCards, itemsByTopic, linkTargets, topicLinks, Urgent } from "./TopicsBoard";
import { box, button, link, muted, Tag } from "./ui";
import { useRead } from "./useBoard";

/** Projekt jest omówiony dopiero wtedy, gdy omówiono wszystkie jego umowy. */
export function projectState({ contracts }: PlanningProject): "done" | "later" | "queue" {
    return contracts.every(contract => contract.state === "discussed") ? "done" : contracts.some(contract => contract.state === "later") ? "later" : "queue";
}
/** Kolejny z kolejki za bieżącym, potem pominięte wcześniej, na końcu odłożone. */
export function nextProject(projects: PlanningProject[], current?: string) {
    const at = projects.findIndex(project => project.ourId === current);
    const order = [...projects.slice(at + 1), ...projects.slice(0, Math.max(at, 0))];
    return order.find(project => projectState(project) === "queue") ?? order.find(project => projectState(project) === "later");
}
const nameOf = (project: PlanningProject) => project.alias?.trim() || project.name?.trim() || project.ourId;

export function PlanningView({ projectId, board, onRetry, selected, onProject, onTopic, onLeave }: {
    projectId: string; board?: Board; selected?: number;
    /** Podane, gdy odczyt spraw projektu się nie udał. */
    onRetry?: () => void;
    onProject: (ourId: string, replace?: boolean) => void; onTopic: (id: number) => void; onLeave: () => void;
}) {
    const { data, error, reload } = useRead<Planning>("planning", topicsApi.planning);
    const [showDone, setShowDone] = useState(false);
    // Kto inny może w tym czasie odhaczać umowy w Scrumboardzie albo w drugim oknie.
    useScrumboardEvents({ "contract-discussed-changed": reload, "discussed-reset": reload }, reload);
    const projects = data?.projects ?? [];
    const current = projects.find(project => project.ourId === projectId);
    const first = nextProject(projects);
    useEffect(() => { if (data && !current && first) onProject(first.ourId, true); }, [data, current, first?.ourId]);

    if (!data) return error ? <div className="feed-empty" role="alert"><h2>Nie udało się wczytać planowania</h2><p>{error.status === 403 ? "Nie masz do niego dostępu." : "Sprawdź połączenie i spróbuj ponownie."}</p>
        <div><button type="button" className={button.primary} onClick={reload}>Ponów</button></div></div> : <p role="status" className="feed-empty">Wczytuję planowanie…</p>;

    const is = (state: ReturnType<typeof projectState>) => projects.filter(project => projectState(project) === state);
    const done = is("done"), later = is("later"), queue = is("queue");
    const item = (project: PlanningProject) => <li key={project.ourId}><button type="button" aria-current={project === current ? "step" : undefined} onClick={() => onProject(project.ourId)} title={`${project.ourId} · ${nameOf(project)}`}
        className={"tw-flex tw-w-full tw-items-baseline tw-gap-ps-8 tw-rounded-ps-field tw-border-0 tw-px-ps-8 tw-py-ps-4 tw-text-left "
            + (project === current ? "tw-bg-ps-primary tw-font-ps-semibold tw-text-ps-on-primary" : "tw-bg-transparent tw-text-ps-text hover:tw-bg-ps-surface-hover")}>
        <span className="tw-w-[24px] tw-shrink-0 tw-opacity-80">{String(projects.indexOf(project) + 1).padStart(2, "0")}</span>
        <span className="tw-min-w-0 tw-flex-1 tw-truncate"><span className="tw-font-ps-medium">{project.ourId}</span> <span className="tw-text-ps-sm tw-opacity-80">{nameOf(project)}</span></span>
        {projectState(project) === "later" && <span className="tw-max-w-[45%] tw-shrink-0 tw-truncate tw-text-ps-sm">{project.contracts.find(contract => contract.state === "later")!.note}</span>}
    </button></li>;
    const group = (title: string, items: PlanningProject[], tone?: "warning") => items.length > 0 && <>
        <h3 className="!tw-mb-ps-4 !tw-mt-ps-16 tw-flex tw-items-center tw-gap-ps-8 tw-px-ps-8 tw-text-ps-base tw-font-ps-semibold">{title} <Tag tone={tone}>{items.length}</Tag></h3>
        <ol className="tw-list-none tw-p-0">{items.map(item)}</ol></>;

    return <div className="tw-pb-[32px]">
        <div className="tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-bg-ps-surface tw-px-[24px] tw-py-ps-16">
            <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-ps-12">
                <ScreenTitle title="Planowanie" parent={<button type="button" className="feed-link" onClick={onLeave}>Sprawy projektów</button>} />
                <span className={muted}>{longDay(data.day)}</span>
                <span className="push" />
                <b className="tw-text-ps-xl tw-font-ps-semibold" role="status">Omówione {done.length} z {projects.length}</b>
                <Tag>{queue.length} w kolejce</Tag>{later.length > 0 && <Tag tone="warning">{later.length} na później</Tag>}
            </div>
            <div aria-hidden="true" className="tw-mt-ps-12 tw-h-[6px] tw-overflow-hidden tw-rounded-ps-pill tw-bg-ps-border"><div className="tw-h-full tw-bg-ps-primary" style={{ width: `${projects.length ? done.length / projects.length * 100 : 0}%` }} /></div>
            {error && <p role="alert" className="feed-due !tw-mt-ps-8">Nie udało się odświeżyć planowania, widzisz poprzedni stan. <button type="button" className="feed-link" onClick={reload}>Ponów</button></p>}
        </div>
        <div className="tw-grid tw-grid-cols-[minmax(0,1fr)] tw-items-start tw-gap-[24px] tw-px-[24px] tw-pt-ps-20 lg:tw-grid-cols-[320px_minmax(0,1fr)]">
            <nav aria-label="Projekty na planowaniu" className={box + " tw-order-last tw-p-ps-12 lg:tw-order-first"}>
                <button type="button" className={link + " tw-flex tw-w-full tw-items-center tw-gap-ps-8 tw-px-ps-8"} aria-expanded={showDone} disabled={!done.length} onClick={() => setShowDone(!showDone)}>
                    <b className="tw-font-ps-semibold tw-text-ps-text">Omówione</b> <Tag tone="success">{done.length}</Tag><span className="push" />{done.length > 0 && (showDone ? "Ukryj" : "Pokaż")}</button>
                {showDone && <ol className="tw-mt-ps-4 tw-list-none tw-p-0">{done.map(item)}</ol>}
                {group("Na koniec spotkania", later, "warning")}
                {group("W kolejce", queue)}
            </nav>
            {current ? <Project key={current.ourId} project={current} number={projects.indexOf(current) + 1} next={nextProject(projects, current.ourId)} board={board} onRetry={onRetry} selected={selected} onTopic={onTopic} onNext={onProject} onSaved={reload} />
                : <p className={box + " tw-p-ps-24"}>{projects.length ? "Wszystkie projekty są omówione." : "Brak umów w trakcie."}</p>}
        </div>
    </div>;
}

function Project({ project, number, next, board, onRetry, selected, onTopic, onNext, onSaved }: {
    project: PlanningProject; number: number; next?: PlanningProject; board?: Board; onRetry?: () => void; selected?: number;
    onTopic: (id: number) => void; onNext: (ourId: string) => void; onSaved: () => void;
}) {
    const { busy, error, save } = useSave(onSaved);
    const [reason, setReason] = useState<string>();
    // Umowy zaczynają zwinięte: najpierw przegląd projektu, potem karty tej, o której rozmawiamy.
    const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
    const fold = (id: number) => setExpanded(now => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; });
    const byTopic = useMemo(() => board ? itemsByTopic(board) : new Map(), [board]);
    const topic = board?.topics.find(item => item.id === selected);
    const links = board ? topicLinks(board, topic?.id) : [];
    const { contracts } = project;
    const open = contracts.filter(contract => contract.state !== "discussed");
    async function mark(contractIds: number[], state: ReviewState, move = false, note?: string) {
        if (contractIds.length && !await save(() => topicsApi.review({ contractIds, state, note }))) return;
        setReason(undefined);
        onSaved();
        if (move && next) onNext(next.ourId);
    }
    const last = contracts.map(contract => contract.lastDiscussed).filter(Boolean).sort().pop();
    const items = board ? boardItems(board).filter(item => !item.later) : [];
    const filled = contracts.map(contract => contract.id).filter(id => board?.topics.some(item => item.contractId === id) || items.some(item => item.contractId === id && !item.topicId));
    const allOpen = filled.every(id => expanded.has(id));
    return <article aria-label={nameOf(project)} className="tw-min-w-0 tw-text-ps-md">
        <div className={box + " tw-p-[24px]"}>
            <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-ps-10"><Tag>Projekt {number}</Tag><b>{project.ourId}</b><span className="push" /><span>Omówione umowy <b>{contracts.length - open.length} z {contracts.length}</b></span>
                {filled.length > 0 && <button type="button" className={link} onClick={() => setExpanded(new Set(allOpen ? [] : filled))}>{allOpen ? "Zwiń wszystkie" : "Rozwiń wszystkie"}</button>}</div>
            <h2 className="!tw-mt-ps-8 tw-text-ps-2xl tw-font-ps-semibold">{nameOf(project)}</h2>
            {project.alias && <p className={muted}>{project.name}</p>}
            <p className={"!tw-mt-ps-4 " + muted}>{last ? `Ostatnio omawiany ${shortDay(last, board?.today)}` : "Nie ma zapisu wcześniejszego omówienia"}</p>
            {!board && (onRetry ? <p role="alert" className="feed-due !tw-mt-ps-8">Nie udało się wczytać spraw projektu. <button type="button" className="feed-link" onClick={onRetry}>Ponów</button></p> : <p className={"!tw-mt-ps-8 " + muted}>Wczytuję sprawy…</p>)}
            <div className="tw-relative">
                {contracts.map(contract => {
                    const own = board?.topics.filter(topic => topic.contractId === contract.id) ?? [];
                    const loose = items.filter(item => item.contractId === contract.id && !item.topicId);
                    const onBoard = board?.contracts.find(item => item.id === contract.id);
                    const isOpen = expanded.has(contract.id);
                    return <section key={contract.id} aria-label={contractName(contract)} className="tw-mt-ps-16 tw-border-0 tw-border-t tw-border-solid tw-border-ps-border tw-pt-ps-16">
                        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-x-ps-10 tw-gap-y-ps-4">
                            <h3 data-anchor={"contract-" + contract.id} className="tw-min-w-0 tw-flex-1 tw-text-ps-lg tw-font-ps-semibold">{own.length + loose.length > 0
                                ? <button type="button" className="tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-font-ps-semibold tw-text-ps-text" aria-expanded={isOpen} onClick={() => fold(contract.id)}>
                                    <span aria-hidden="true" className="tw-inline-block tw-w-[16px] tw-text-ps-text-secondary">{isOpen ? "▾" : "▸"}</span>{contractName(contract)}</button>
                                : contractName(contract)}</h3>
                            {contract.state === "discussed" ? <><Tag tone="success">✓ Omówiona</Tag><button type="button" className={link + " tw-text-ps-sm"} aria-label={`Cofnij omówienie: ${contractName(contract)}`} disabled={busy} onClick={() => void mark([contract.id], null)}>Cofnij</button></>
                                : <>{contract.state === "later" && <Tag tone="warning">Na później{contract.note && ` · ${contract.note}`}</Tag>}
                                    <button type="button" className={button.plain} aria-label={`Oznacz omówioną: ${contractName(contract)}`} disabled={busy} onClick={() => void mark([contract.id], "discussed")}>Oznacz omówioną</button></>}
                        </div>
                        {board && <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-x-ps-10 tw-gap-y-ps-4">
                            <span className={muted}>{own.length ? counted.topics(own.length) : "Brak prowadzonych spraw"}{loose.length > 0 && ` · bez sprawy: ${loose.length}`}</span>
                            {onBoard && <Urgent contract={onBoard} today={board.today} onOpen={onTopic} />}
                        </div>}
                        {board && isOpen && <>
                            {own.length > 0 && <div className="tw-mt-ps-16"><ColumnHeads topics={own} /><ContractCards topics={own} byTopic={byTopic} today={board.today} selected={selected} links={links} onOpen={onTopic} /></div>}
                            {loose.length > 0 && <ul aria-label="Bez sprawy" className="tw-mt-ps-16 tw-list-none tw-p-0">{loose.map(item => <li key={item.key} className="tw-mt-ps-8"><b>{item.ours ? "" : "czekamy na: "}{item.who}</b> · {item.text}
                                {item.date && <span className={isLate(item, board.today) ? "tw-text-ps-danger" : muted}> · do {shortDay(item.date, board.today)}, {distance(item.date, board.today)}</span>}</li>)}</ul>}
                        </>}
                    </section>;
                })}
                {board && topic && expanded.has(topic.contractId) && <Arrows from={"topic-" + topic.id} targets={linkTargets(board, links)} />}
            </div>
        </div>
        {error && <p role="alert" className="panel-warn !tw-mt-ps-12">{error.retry ? "Nie udało się zapisać. Spróbuj ponownie." : error.message}</p>}
        {reason === undefined ? <div className="tw-mt-ps-16 tw-flex tw-flex-wrap tw-justify-between tw-gap-ps-10">
            {open.length > 0 ? <button type="button" className={button.plain} disabled={busy} onClick={() => setReason("")}>Wróć do niego później</button> : <span />}
            <button type="button" className={button.primary} disabled={busy || (!open.length && !next)} onClick={() => void mark(open.map(contract => contract.id), "discussed", true)}>{!open.length ? "Następny" : next ? "Omówione, następny" : "Omówione"} →</button>
        </div> : <form className="tw-mt-ps-16 tw-flex tw-flex-wrap tw-items-end tw-gap-ps-10" onSubmit={event => { event.preventDefault(); void mark(open.map(contract => contract.id), "later", true, reason); }}>
            <label className="tw-min-w-[220px] tw-flex-1"><span className="tw-font-ps-semibold">Dlaczego później?</span> <span className={muted}>opcjonalnie</span>
                <input className="form-control tw-mt-ps-4" maxLength={255} autoFocus placeholder="np. brak decyzji" value={reason} onChange={event => setReason(event.target.value)} /></label>
            <button type="button" className={button.plain} disabled={busy} onClick={() => setReason(undefined)}>Anuluj</button>
            <button type="submit" className={button.primary} disabled={busy}>Odłóż na koniec</button>
        </form>}
        {next && <p className={"!tw-mt-ps-8 tw-text-right " + muted}>Następny: {next.ourId} · {nameOf(next)}</p>}
    </article>;
}
