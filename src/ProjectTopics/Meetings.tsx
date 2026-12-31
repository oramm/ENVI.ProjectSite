import React, { useEffect, useState } from "react";
import { shortDay, warsawDay } from "./boardText";
import { ActionButton } from "./TopicForms";
import { MeetingArrangement, Step, StepInput, topicsApi } from "./topicsApi";
import { link, muted, Outside, Tag } from "./ui";

const KINDS: Record<string, string> = { NOTE: "Ustalenie", DECISION: "Decyzja", TASK: "Zadanie", POSITION: "Stanowisko strony" };
const SIDES: Record<string, string> = { INGENEER: "Inżynier", PRINCIPAL: "Zamawiający", PERFORMER: "Wykonawca" };
const FIRST = 5;
/** Po tym tekście poznajemy, że ustalenie jest już w krokach. */
const sourceOf = (item: MeetingArrangement) => `Spotkanie nr ${item.meetingNumber} z ${warsawDay(item.meetingAt).split("-").reverse().join(".")}, ustalenie ${item.number}`;

export function useMeetings(topicId: number, cases: number) {
    const [state, setState] = useState<{ items: MeetingArrangement[]; failed: boolean }>({ items: [], failed: false });
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!cases) return setState({ items: [], failed: false });
        const abort = new AbortController();
        topicsApi.meetings(topicId, abort.signal).then(({ arrangements }) => setState({ items: arrangements, failed: false }), () => !abort.signal.aborted && setState({ items: [], failed: true }));
        return () => abort.abort();
    }, [topicId, cases, attempt]);
    return { ...state, reload: () => setAttempt(n => n + 1) };
}

/** Ustalenia z notatek FIDmana. Zadanie strony zapisuje się jednym kliknięciem; gdy ruch jest nasz, osobę wybiera się w formularzu. */
export function Meetings({ items, failed, reload, steps, closed, contractId, topicId, today, onStep, onCloseTopic, onSaved, onStale }: {
    items: MeetingArrangement[]; failed: boolean; reload: () => void; steps: Step[]; closed: boolean; contractId: number; topicId: number; today: string;
    onStep: (start: StepInput) => void; onCloseTopic: (basis: string) => void; onSaved: (message: string) => void; onStale: () => void;
}) {
    const [all, setAll] = useState(false);
    if (failed) return <p role="alert" className={muted}>Nie udało się wczytać ustaleń z FIDmana. <button type="button" className={link} onClick={reload}>Ponów</button></p>;
    return <>{items.slice(0, all ? undefined : FIRST).map(item => {
        const source = sourceOf(item);
        const added = steps.some(step => step.sourceText === source);
        const party = item.kind === "TASK" && item.side && item.side !== "INGENEER" ? [item.person, SIDES[item.side]].filter(Boolean).join(", ").slice(0, 150) : null;
        const start: StepInput = { action: item.text.slice(0, 500), dueDate: item.due, dueKind: item.due ? "ustalony" : null, sourceText: source, ...(party && { partyName: party }) };
        return <div key={item.id} className="tw-mt-ps-12 tw-grid tw-gap-ps-4">
            <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-ps-8"><b className="tw-font-ps-semibold">{item.number}</b><Tag>{KINDS[item.kind] ?? item.kind}</Tag>
                {item.withdrawn && <Tag>uchylone</Tag>}{item.doneOn && <Tag tone="success">wykonane {shortDay(item.doneOn, today)}</Tag>}
                <span className={muted}>spotkanie nr {item.meetingNumber}, {shortDay(warsawDay(item.meetingAt), today)}</span><Outside href={item.url}>Otwórz w FIDmanie</Outside></div>
            <p className={"tw-whitespace-pre-wrap" + (item.withdrawn ? " tw-line-through" : "")}>{item.text}</p>
            {(item.side || item.due) && <p className={muted}>{[item.side && SIDES[item.side], item.person, item.due && `termin ${shortDay(item.due, today)}`].filter(Boolean).join(" · ")}</p>}
            {!closed && !item.withdrawn && <div className="tw-flex tw-flex-wrap tw-gap-ps-12 tw-text-ps-sm">
                {added ? <span className={muted}>Jest w krokach tematu</span>
                    : item.doneOn || item.kind === "POSITION" ? null
                    : party ? <ActionButton className={link} label="Dodaj jako krok" name={`Dodaj jako krok: ${item.number}`} onSaved={() => onSaved("Dodano krok z ustalenia.")} onStale={onStale}
                        send={requestId => topicsApi.createStep({ ...start, contractId, topicId, requestId })} />
                    : <button type="button" className={link} aria-label={`Dodaj jako krok: ${item.number}`} onClick={() => onStep(start)}>Dodaj jako krok</button>}
                {item.closes && <button type="button" className={link} aria-label={`Zamknij temat na podstawie ustalenia ${item.number}`} onClick={() => onCloseTopic(`${source}: ${item.text}`.slice(0, 500))}>Zamknij temat</button>}
            </div>}
        </div>;
    })}
    {items.length > FIRST && <button type="button" className={link + " tw-mt-ps-8"} onClick={() => setAll(!all)}>{all ? "Pokaż mniej" : `Pokaż wszystkie (${items.length})`}</button>}</>;
}
