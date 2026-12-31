import React, { useContext, useEffect, useRef, useState } from "react";
import { formatStamp, letterNumber } from "../Correspondence/feedText";
import { PanelFrame } from "../Correspondence/PanelFrame";
import { contractName, distance, eventText, relationName, shortDay, topicPrompt, warsawDay } from "./boardText";
import { ItemList, Items } from "./ItemList";
import { ActionButton, CloseForm, DoneForm, StepForm, TakeTopic, TopicForm } from "./TopicForms";
import { Board, Step, StepInput, topicsApi } from "./topicsApi";
import { Meetings, useMeetings } from "./Meetings";
import { Notes } from "./Notes";
import { AgentButton, button, ContractLink, ContractLinks, DirtyContext, link, Move, muted, Outside, Tag, UNSAVED } from "./ui";
import { useTopic } from "./useBoard";

type Edit = { kind: "topic" } | { kind: "close"; basis?: string } | { kind: "done"; step: Step } | { kind: "step"; step?: Step; start?: StepInput };
const HISTORY = 10;
const Section = ({ title, action, children }: React.PropsWithChildren<{ title: string; action?: React.ReactNode }>) =>
    <section aria-label={title} className="tw-border-0 tw-border-t tw-border-solid tw-border-ps-border tw-py-ps-16">
        <div className="tw-flex tw-min-h-ps-compact tw-items-center tw-justify-between"><h3 className="tw-text-ps-md tw-font-ps-semibold">{title}</h3>{action}</div>{children}</section>;
const row = "tw-mt-ps-10 tw-grid tw-grid-cols-[62px_minmax(0,1fr)_auto] tw-items-start tw-gap-x-ps-10";

export function TopicPanel({ id, board, today, startEditing, items, onOpen, onContract, onNotes, onChanged, onClose, formOpen }: {
    id: number; board?: Board; today: string; startEditing?: boolean; items: Items; onOpen: (id: number) => void;
    /** Pisma i maile umowy; `loose` od razu pokazuje te bez tematu. */
    onContract: (id: number, loose?: boolean) => void; onNotes: (project: string) => void; onChanged: () => void; onClose: () => void;
    /** Ekran zamyka klawiszem Esc najpierw formularz, potem panel. */
    formOpen: React.MutableRefObject<(() => void) | undefined>;
}) {
    const { data, error, reload } = useTopic(id);
    const [edit, setEdit] = useState<Edit | undefined>(startEditing ? { kind: "topic" } : undefined);
    const meetings = useMeetings(id, data?.cases.length ?? 0);
    const [notice, setNotice] = useState("");
    const dirty = useContext(DirtyContext);
    const [allHistory, setAllHistory] = useState(false);
    const seen = useRef(items.revision);
    useEffect(() => { if (seen.current !== items.revision) reload(); seen.current = items.revision; }, [items.revision]);
    const cancel = () => setEdit(undefined);
    useEffect(() => { formOpen.current = edit && cancel; return () => { formOpen.current = undefined; }; }, [edit]);

    if (!data) return <PanelFrame title={board?.topics.find(topic => topic.id === id)?.title ?? "Temat"} onClose={onClose}>
        {!error ? <p role="status">Wczytuję temat…</p>
            : error.status === 404 ? <p role="alert">Nie ma takiego tematu. Mógł zostać usunięty.</p>
            : error.status === 403 ? <p role="alert">Nie masz dostępu do tego tematu.</p>
            : <div role="alert"><p>Nie udało się wczytać tematu.</p><button type="button" className={button.outline + " tw-mt-ps-8"} onClick={reload}>Ponów</button></div>}
    </PanelFrame>;

    const { topic, contract, steps, letters, cases, relations, history } = data;
    const refresh = () => { reload(); onChanged(); };
    /** Zapis obok otwartego formularza zostawia jego tekst; dopiero zapis formularza go zamyka. */
    const done = (message: string) => { setNotice(message); refresh(); };
    const saved = (message: string) => { setEdit(undefined); done(message); };
    const form = { onCancel: cancel, onSaved: saved, onStale: refresh };
    const start = (next: Edit) => {
        if (edit && dirty.current && !window.confirm(UNSAVED)) return;
        dirty.current = false;
        setNotice("");
        setEdit(next);
    };
    const open = steps.filter(step => step.status === "OPEN");
    const byDate = (a: Step, b: Step) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
    const active = open.filter(step => step.conditionText === null).sort(byDate);
    const ours = active.filter(step => step.personId);
    const waiting = active.filter(step => !step.personId);
    const later = open.filter(step => step.conditionText !== null).sort(byDate);
    const finished = steps.filter(step => step.status !== "OPEN").sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));
    const replies = letters.filter(letter => letter.needsReply);
    const closed = !!topic.closedAt;
    const project = board?.projects.find(item => item.ourId === contract.projectOurId) ?? { ourId: contract.projectOurId };
    const others = new Map(board?.topics.map(item => [item.id, item]));
    const leads = new Map([...board?.topics ?? [], topic].flatMap(item => item.leadPersonId && item.leadName ? [[item.leadPersonId, item.leadName] as const] : []));

    const move = (step: Step) => <div key={step.id} className="tw-mt-ps-10 tw-flex tw-items-start tw-justify-between tw-gap-ps-10">
        <div><div className="tw-flex tw-flex-wrap tw-items-center tw-gap-ps-8"><Move ours={!!step.personId} /><b className="tw-font-ps-semibold">{step.performerName}</b></div><p className="!tw-mt-ps-4">{step.action}</p></div>
        {!closed && <button type="button" className={button.plain + " tw-shrink-0 tw-whitespace-nowrap"} aria-label={`Wykonane: ${step.action}`} onClick={() => start({ kind: "done", step })}>Wykonane</button>}</div>;
    const deadline = (step: Step) => {
        const isOpen = step.status === "OPEN";
        const late = isOpen && !step.conditionText && !!step.dueDate && step.dueDate < today;
        const day = isOpen ? step.dueDate : step.doneAt;
        return <div key={step.id} className={row + (isOpen ? "" : " tw-text-ps-text-secondary")}>
            <b className={late ? "tw-text-ps-danger" : isOpen ? "" : "tw-font-ps-normal"}>{day ? shortDay(day, today) : "–"}</b>
            <div>{step.action}
                <div className={muted}>{[step.performerName, step.dueKind].filter(Boolean).join(" · ")}</div>
                {(step.sourceLetterNumber || step.sourceText) && <div className={muted}>termin: {[step.sourceLetterNumber && `pismo ${step.sourceLetterNumber}`, step.sourceText].filter(Boolean).join(", ")}</div>}
                {step.conditionText && <div className={muted}>dopiero gdy: {step.conditionText}</div>}
                {step.remindedAt && isOpen && <div className={muted}>Przypomnienie: mail wysłany {shortDay(warsawDay(step.remindedAt), today)}</div>}
                {!closed && <div className="tw-mt-ps-2 tw-flex tw-flex-wrap tw-gap-ps-12 tw-text-ps-sm">{isOpen ? <button type="button" className={link} aria-label={`Zmień krok: ${step.action}`} onClick={() => start({ kind: "step", step })}>Zmień</button>
                    : <ActionButton className={link} label="Cofnij" onSaved={() => done("Krok jest znów otwarty.")} onStale={refresh}
                        send={requestId => topicsApi.updateStep(step.id, { status: "OPEN", version: step.version, requestId })} />}</div>}
            </div>
            {!isOpen ? <Tag tone={step.status === "DONE" ? "success" : "neutral"}>{step.status === "DONE" ? "wykonano" : "nieaktualny"}</Tag>
                : step.dueDate ? <Tag tone={late ? "error" : "neutral"}>{distance(step.dueDate, today)}</Tag> : <Tag>bez terminu</Tag>}
        </div>;
    };
    return <PanelFrame title={topic.title} onClose={onClose} context={<>{contract.projectOurId} / {contractName(contract)}</>}>
        {notice && <p role="status" className="tw-mb-ps-8 tw-rounded-ps-field tw-bg-ps-success-bg tw-px-ps-12 tw-py-ps-6 tw-text-ps-success-fg">{notice}</p>}
        {error && <p role="alert" className="panel-warn">Nie udało się odświeżyć tematu. <button type="button" className={link} onClick={reload}>Ponów</button></p>}
        {edit?.kind === "topic" && board ? <TopicForm details={data} board={board} contracts={[]} {...form} onSaved={() => saved("Zapisano temat.")} /> : <div className="tw-grid tw-gap-ps-8 tw-pb-ps-16">
            {closed && <p className="panel-warn !tw-mb-0">Zamknięty {shortDay(warsawDay(topic.closedAt!), today)}. Podstawa: {topic.closedBasis}</p>}
            <div className="tw-flex tw-items-start tw-justify-between tw-gap-ps-10">
                <p>{topic.leadName ? <>Prowadzi <b>{topic.leadName}</b></> : <span className="tw-text-ps-danger">Nikt nie prowadzi</span>}</p>
                <span className="push" />{!closed && !topic.leadPersonId && <TakeTopic topic={topic} onDone={done} onStale={refresh} />}
                {!closed && board && <button type="button" className={button.plain + " tw-shrink-0"} onClick={() => start({ kind: "topic" })}>Zmień temat</button>}</div>
            {topic.summary ? <p className="tw-whitespace-pre-wrap">{topic.summary}</p> : <p className={muted}>Brak opisu.</p>}
            {cases.map(item => <p key={item.id} className={muted}>Sprawa w PS · <b>{[item.displayNumber, item.typeName, item.name].filter(Boolean).join(" · ")}</b> <Outside href={item.folderUrl}>Folder</Outside></p>)}
            <p className="tw-flex tw-flex-wrap tw-gap-x-ps-12 tw-gap-y-ps-4"><ContractLink id={contract.id}>Szczegóły kontraktu</ContractLink><button type="button" className={link + " tw-text-ps-sm"} onClick={() => onContract(contract.id)}>Pisma i maile umowy</button><ContractLinks contract={contract} /></p>
        </div>}
        {!closed && <section aria-label="Agent" className="tw-border-0 tw-border-t tw-border-solid tw-border-ps-border tw-py-ps-16">
            <AgentButton label="Sprawdź i kontynuuj temat" prompt={topicPrompt(topic, project)} hint="Agent przeczyta pisma i kroki i zaproponuje następny krok. Zapisze po Twojej zgodzie i niczego nie wyśle." />
        </section>}
        {!closed && <Section title="Ruch w temacie">
            {edit?.kind === "done" && <div className="tw-mt-ps-10"><DoneForm key={edit.step.id} step={edit.step} today={today} {...form} /></div>}
            {ours.map(move)}
            {replies.map(letter => <div key={letter.id} className="tw-mt-ps-10"><Move ours /> <b className="tw-font-ps-semibold">Odpowiedź na pismo {letterNumber(letter.number)}</b>
                {letter.responseDueDate && <span className={muted}> do {shortDay(letter.responseDueDate, today)}</span>}</div>)}
            {waiting.map(move)}
            {!waiting.length && active.length > 0 && <p className="!tw-mt-ps-10"><Move ours={false} /> <span>Obecnie na nikogo</span></p>}
            {!active.length && !replies.length && <p className="!tw-mt-ps-8">Nikt nie ma teraz ruchu. Dodaj krok albo zamknij temat.</p>}
            {later.map(step => <p key={step.id} className="!tw-mt-ps-10"><span className="tw-text-ps-text-secondary">{step.personId ? "Potem ruch ma" : "Po naszym ruchu czekamy na"}</span> <b>{step.performerName}</b>: {step.action}</p>)}
        </Section>}
        <Section title="Notatki tego tematu" action={<button type="button" className={link + " tw-text-ps-sm"} onClick={() => onNotes(contract.projectOurId)}>Wszystkie notatki projektu</button>}>
            <div className="tw-mt-ps-8"><Notes project={contract.projectOurId} place={"t" + topic.id} label={topic.title} short={3} /></div></Section>
        <Section title="Terminy tematu" action={!closed && <button type="button" className={button.outline} onClick={() => start({ kind: "step" })}>Dodaj krok</button>}>
            {edit?.kind === "step" && <div className="tw-mt-ps-10"><StepForm key={edit.step?.id ?? edit.start?.sourceText ?? "new"} step={edit.step} start={edit.start} contractId={contract.id} topicId={topic.id} letters={letters} {...form} /></div>}
            {!steps.length && <p className={muted}>Temat nie ma jeszcze kroków.</p>}
            {[...active, ...later, ...finished].map(deadline)}
        </Section>
        {(meetings.items.length > 0 || meetings.failed) && <Section title="Ustalenia ze spotkań">
            <Meetings {...meetings} steps={steps} closed={closed} contractId={contract.id} topicId={topic.id} today={today} onSaved={done} onStale={refresh}
                onStep={value => start({ kind: "step", start: value })} onCloseTopic={basis => start({ kind: "close", basis })} />
        </Section>}
        <Section title="Powiązane tematy">
            {!relations.length && <p className={muted}>Brak powiązań. Dodasz je przyciskiem „Zmień temat”.</p>}
            {relations.map(relation => <div key={`${relation.topicId}${relation.kind}${relation.direction}`} className="tw-mt-ps-8 tw-grid tw-grid-cols-[130px_minmax(0,1fr)_auto] tw-gap-ps-10">
                <span className="tw-font-ps-semibold tw-text-ps-relation-fg">{relationName(relation)}</span>
                <button type="button" className={link} onClick={() => onOpen(relation.topicId)}>{relation.title}</button>
                <span className={muted}>{others.get(relation.topicId)?.dueDate && shortDay(others.get(relation.topicId)!.dueDate!, today)}</span></div>)}
        </Section>
        <Section title="Pisma i maile" action={<button type="button" className={button.outline} onClick={() => onContract(contract.id, true)}>Dodaj z umowy</button>}>
            <div className="tw-mt-ps-8"><ItemList criteria={{ topicId: topic.id }} here={topic.id} items={items} empty="Brak pism i maili w tym temacie." /></div>
        </Section>
        <Section title="Co się wydarzyło">
            {history.slice(0, allHistory ? undefined : HISTORY).map(event => <div key={event.id} className="tw-mt-ps-10 tw-grid tw-grid-cols-[62px_minmax(0,1fr)] tw-gap-ps-10">
                <span className={muted} title={formatStamp(event.createdAt)}>{shortDay(warsawDay(event.createdAt), today)}</span>
                <div>{eventText(event, today, leads)}<div className={muted}>{[event.isByAgent && "Agent", event.personName].filter(Boolean).join(" · ")}</div></div></div>)}
            {history.length > HISTORY && <button type="button" className={link + " tw-mt-ps-8"} onClick={() => setAllHistory(!allHistory)}>{allHistory ? "Pokaż mniej" : `Pokaż wszystko (${history.length})`}</button>}
        </Section>
        {topic.noteInfo && <Section title="Analizy w Second Brain"><p>{topic.noteInfo}</p><p className={muted}>Pełną treść czyta agent. PS pokazuje tylko, że jest.</p></Section>}
        <section aria-label="Zamknięcie tematu" className="tw-border-0 tw-border-t tw-border-solid tw-border-ps-border tw-py-ps-16">
            {closed ? <ActionButton label="Otwórz temat ponownie" className={button.outline} onSaved={() => saved("Temat jest znów otwarty.")} onStale={refresh}
                send={requestId => topicsApi.reopenTopic(topic.id, { version: topic.version, requestId })} />
                : edit?.kind === "close" ? <CloseForm key={edit.basis} topic={topic} basis={edit.basis} {...form} />
                : <><button type="button" className={button.plain} onClick={() => start({ kind: "close" })}>Zamknij temat</button> <span className={muted}>Wymaga podstawy: dokument albo decyzja.</span></>}
        </section>
    </PanelFrame>;
}
