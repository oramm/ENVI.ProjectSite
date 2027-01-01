import React from "react";
import { json } from "../../Correspondence/correspondenceApi";
import { formatStamp } from "../../Correspondence/feedText";
import { useSave } from "../../ProjectTopics/topicsApi";
import { box, link, muted } from "../../ProjectTopics/ui";
import { useRead } from "../../ProjectTopics/useBoard";
import MainSetup from "../../React/MainSetupReact";
import { ScreenTitle } from "../../React/MainWindow/ScreenTitle";
import ToolsFetch from "../../React/Tools/ToolsFetch";

/** Kształt odpowiedzi serwera: PS-nodeJS/src/ai/aiTasks.ts, aiOverview. */
type Task = { task: string; name: string; model: string; changedBy: string | null; changedAt: string | null; uses: number; usd: number; models: { id: string; label: string; ready: boolean }[] };
type Overview = { limitUsd: number; spentUsd: number; meetingLimitUsd: number; meetingSpentUsd: number; tasks: Task[] };

const send = <T,>(path: string, init: RequestInit): Promise<T> => ToolsFetch.fetchJsonWithSafeError(`${MainSetup.serverUrl}admin/ai-models${path}`, { ...init, cache: "no-store" });
const usd = (value: number) => value.toLocaleString("pl-PL", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
/** Bez modelu ekran notatek działa dalej; tu mówimy, czego osoba nie dostanie. */
const WITHOUT: Record<string, string> = { SPEECH: "Mikrofon znika z notatek.", TIDY: "Notatki zostają tak, jak je zapisano.",
    MEETING_STYLE: "W FIDmanie nie działa poprawa stylu notatki ze spotkania.", MEETING_CASES: "W FIDmanie nie działa sprawdzanie, czy punkty spotkań mają właściwe sprawy." };

function TaskRow({ item, onSaved }: { item: Task; onSaved: () => void }) {
    const { busy, error, save } = useSave(onSaved);
    const chosen = item.models.find(model => model.id === item.model);
    const id = "ai-" + item.task;
    return <li className="tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-py-ps-16 last:tw-border-b-0">
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-ps-12">
            <label htmlFor={id} className="tw-min-w-[220px] tw-font-ps-semibold">{item.name}</label>
            <select id={id} className="ui-form-select !tw-w-[280px] tw-max-w-full" value={item.model} disabled={busy}
                onChange={async event => { const model = event.target.value; if (await save(() => send("/" + item.task, json("PUT", { model })))) onSaved(); }}>
                {!chosen && item.model !== "off" && <option value={item.model}>{item.model} (wycofany)</option>}
                {item.models.map(model => <option key={model.id} value={model.id}>{model.label}{!model.ready && " (brak klucza)"}</option>)}
                <option value="off">Wyłączone</option>
            </select>
            <span className={muted}>W tym miesiącu: {item.uses} użyć · {usd(item.usd)}</span>
        </div>
        {(!chosen || !chosen.ready) && <p className="panel-warn tw-mt-ps-8">{chosen ? "Na serwerze nie ma klucza tego dostawcy, więc czynność nie działa." : "Czynność nie działa."} {WITHOUT[item.task]}</p>}
        {item.changedAt && <p className={muted + " tw-mt-ps-4"}>Zmienione przez {item.changedBy ?? "osobę spoza PS"}, {formatStamp(item.changedAt)}</p>}
        {error && <p role="alert" className="panel-warn tw-mt-ps-8">Nie udało się zapisać wyboru. Działa poprzedni.</p>}
    </li>;
}

/** Wybór dostawcy AI dla czynności w PS. Klucze są tylko na serwerze i nigdy tu nie trafiają. */
export default function AiModelsPage({ title }: { title: string }) {
    const { data, error, reload } = useRead<Overview>("ai", signal => send("", { ...json("GET"), signal }));
    return <div className="ui-container tw-py-ps-16">
        <ScreenTitle title={title} className="tw-mb-ps-16" />
        {error && <p role="alert" className="panel-warn">Nie udało się wczytać ustawień. <button type="button" className={link} onClick={reload}>Ponów</button></p>}
        {!data && !error && <p role="status" className={muted}>Wczytuję…</p>}
        {data && <>
            <p>Koszt w tym miesiącu: <b>{usd(data.spentUsd)}</b> z {usd(data.limitUsd)}. Po wyczerpaniu limitu notatki działają dalej, tylko bez dyktowania i porządkowania.</p>
            <p>Spotkania w FIDmanie mają osobny limit: <b>{usd(data.meetingSpentUsd)}</b> z {usd(data.meetingLimitUsd)}. Kto korzysta tam z AI, ustawia się w FIDmanie, przy uprawnieniach użytkownika.</p>
            <ul className={box + " tw-list-none tw-px-ps-16 tw-py-0"}>{data.tasks.map(item => <TaskRow key={item.task} item={item} onSaved={reload} />)}</ul>
        </>}
    </div>;
}
