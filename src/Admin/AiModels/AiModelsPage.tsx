import React, { useEffect, useState } from "react";
import { json } from "../../Correspondence/correspondenceApi";
import { formatStamp, plural } from "../../Correspondence/feedText";
import { useSave } from "../../ProjectTopics/topicsApi";
import { box, link, muted } from "../../ProjectTopics/ui";
import { useRead } from "../../ProjectTopics/useBoard";
import MainSetup from "../../React/MainSetupReact";
import { ScreenTitle } from "../../React/MainWindow/ScreenTitle";
import ToolsFetch from "../../React/Tools/ToolsFetch";

/** Kształt odpowiedzi serwera: PS-nodeJS/src/ai/aiTasks.ts, aiOverview. */
type Task = { task: string; name: string; group: string; model: string; changedBy: string | null; changedAt: string | null; uses: number; usd: number; models: { id: string; label: string; ready: boolean }[] };
type Group = { id: string; name: string; limitUsd: number | null; spentUsd: number };
type Overview = { groups: Group[]; tasks: Task[] };

const send = <T,>(path: string, init: RequestInit): Promise<T> => ToolsFetch.fetchJsonWithSafeError(`${MainSetup.serverUrl}admin/ai-models${path}`, { ...init, cache: "no-store" });
const usd = (value: number) => value.toLocaleString("pl-PL", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
/** Koszty to często ułamki centa; samo „0,00” wyglądałoby jak brak kosztu. */
const cost = (value: number) => value > 0 && value < 0.01 ? "poniżej " + usd(0.01) : usd(value);

/** Co robi czynność i czego osoba nie dostanie, gdy model nie działa. */
const ABOUT: Record<string, [does: string, without: string]> = {
    SPEECH: ["Zamienia dyktowanie w notatkach na tekst.", "Mikrofon znika z notatek."],
    TIDY: ["Dodaje interpunkcję i dzieli notatkę roboczą na akapity.", "Notatki zostają tak, jak je zapisano."],
    CONTACTS: ["Wyszukuje osoby i firmy w stopkach przyjętych maili.", "PS nie zbiera kontaktów ze stopek."],
    LETTER_READ: ["Wpisuje numer, datę, nadawcę i temat z wgranego pisma.", "Dane pisma wpisuje się ręcznie."],
    RECEIPT_READ: ["Wpisuje kwoty i numer z wgranego paragonu albo faktury.", "Kwoty i numer wpisuje się ręcznie."],
    CV_READ: ["Wypełnia profil osoby na podstawie wgranego CV.", "Profil wypełnia się ręcznie."],
    MEETING_STYLE: ["Poprawia język ustaleń bez zmiany znaczenia.", "W FIDmanie nie działa poprawa stylu notatki."],
    MEETING_CASES: ["Sprawdza, czy punkty spotkania mają właściwe sprawy.", "W FIDmanie nie działa sprawdzanie przypisania do spraw."],
    HELP: ["Odpowiada na pytania o obsługę PS.", "Pomoc nie odpowiada na pytania."],
};
const NOTE: Record<string, string> = {
    PS: "Po wyczerpaniu limitu PS działa dalej, tylko bez tych ułatwień.",
    MEETING: "Kto z tego korzysta, ustawia się w FIDmanie, przy uprawnieniach użytkownika.",
    HELP: "Limit kosztów Pomocy jest w zasadach firmy w Second Brain, a nie na tym ekranie.",
};
const columns = "md:tw-grid md:tw-grid-cols-[minmax(0,1fr)_280px_140px] md:tw-gap-x-ps-24";

function TaskRow({ item, onSaved }: { item: Task; onSaved: () => void }) {
    const { busy, error, save } = useSave(onSaved);
    const [saved, setSaved] = useState(false);
    const chosen = item.models.find(model => model.id === item.model);
    const id = "ai-" + item.task;
    const [does, without] = ABOUT[item.task] ?? ["", ""];
    async function choose(model: string) {
        setSaved(false);
        if (await save(() => send("/" + item.task, json("PUT", { model })))) { setSaved(true); onSaved(); }
    }
    return <li className={"tw-border-0 tw-border-t tw-border-solid tw-border-ps-border tw-px-ps-16 tw-py-ps-12 first:tw-border-t-0 md:tw-items-start " + columns}>
        <div>
            <label htmlFor={id} className="tw-text-ps-md tw-font-ps-semibold">{item.name}</label>
            {does && <p className={muted + " tw-mb-0"}>{does}</p>}
        </div>
        <div className="tw-mt-ps-8 md:tw-mt-0">
            <select id={id} className="ui-form-select" value={item.model} disabled={busy} onChange={event => void choose(event.target.value)}>
                {!chosen && item.model !== "off" && <option value={item.model}>{item.model} (wycofany)</option>}
                {item.models.map(model => <option key={model.id} value={model.id}>{model.label}{!model.ready && " (brak klucza)"}</option>)}
                <option value="off">Wyłączone</option>
            </select>
            <p role="status" className={muted + " tw-mb-0 tw-mt-ps-4 empty:tw-hidden"}>{busy ? "Zapisuję…" : saved && !error ? "Zapisano." : item.changedAt ? `Wybór: ${item.changedBy ?? "osoba spoza PS"}, ${formatStamp(item.changedAt)}` : ""}</p>
        </div>
        <p className="tw-mb-0 tw-mt-ps-8 tw-tabular-nums md:tw-mt-0 md:tw-pt-ps-6 md:tw-text-right">
            {item.uses ? <>{cost(item.usd)}<span className={muted + " tw-ml-ps-8 md:tw-ml-0 md:tw-block"}>{plural(item.uses, "użycie", "użycia", "użyć")}</span></> : <span className={muted}>Bez użyć</span>}
        </p>
        {error ? <p role="alert" className="panel-warn tw-mb-0 tw-mt-ps-8 md:tw-col-span-3">Nie udało się potwierdzić zapisu. Odśwież stronę i sprawdź, który model jest wybrany.</p>
            : item.model === "off" ? <p className={muted + " tw-mb-0 tw-mt-ps-4 md:tw-col-span-3"}>{without}</p>
            : !chosen?.ready && <p className="panel-warn tw-mb-0 tw-mt-ps-8 md:tw-col-span-3">{chosen ? "Na serwerze nie ma klucza tego dostawcy, więc czynność nie działa." : "Tego modelu nie ma już na liście, więc czynność nie działa."} {without}</p>}
    </li>;
}

function GroupSection({ group, tasks, onSaved }: { group: Group; tasks: Task[]; onSaved: () => void }) {
    const { limitUsd: limit, spentUsd: spent } = group;
    const full = limit !== null && spent >= limit;
    return <section aria-labelledby={"ai-group-" + group.id} className="tw-mb-ps-24">
        <div className="tw-mb-ps-8 tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-x-ps-24 tw-gap-y-ps-8">
            <div>
                <h2 id={"ai-group-" + group.id} className="tw-mb-ps-2 tw-text-ps-lg">{group.name}</h2>
                <p className={muted + " tw-mb-0"}>{NOTE[group.id]}</p>
            </div>
            <div className="tw-w-full tw-tabular-nums sm:tw-w-[240px] sm:tw-text-right">
                <span className={full ? "tw-font-ps-semibold tw-text-ps-danger" : ""}>{cost(spent)}{limit !== null && ` z ${usd(limit)}`}</span> <span className={muted}>w tym miesiącu</span>
                {limit !== null && <div aria-hidden="true" className="tw-mt-ps-4 tw-h-[4px] tw-overflow-hidden tw-rounded-ps-pill tw-bg-ps-surface-muted">
                    <div className={"tw-h-full " + (full ? "tw-bg-ps-danger" : "tw-bg-ps-primary")} style={{ width: `${Math.min(100, spent / limit * 100)}%` }} />
                </div>}
            </div>
        </div>
        {full && <p role="alert" className="panel-warn">Limit na ten miesiąc jest wyczerpany. Te czynności wrócą pierwszego dnia następnego miesiąca.</p>}
        <ul className={box + " tw-mb-0 tw-list-none tw-p-0"}>{tasks.map(item => <TaskRow key={item.task} item={item} onSaved={onSaved} />)}</ul>
    </section>;
}

/** Wybór dostawcy AI dla czynności w PS. Klucze są tylko na serwerze i nigdy tu nie trafiają. */
export default function AiModelsPage({ title }: { title: string }) {
    const { data, error, reload } = useRead<Overview>("ai", signal => send("", { ...json("GET"), signal }));
    useEffect(() => { document.title = title; }, [title]);
    return <div className="ui-container tw-py-ps-16">
        <ScreenTitle title={title} className="tw-mb-ps-20" />
        {error && <p role="alert" className="panel-warn">Nie udało się wczytać ustawień. <button type="button" className={link} onClick={reload}>Ponów</button></p>}
        {!data && !error && <p role="status" className={muted}>Wczytuję…</p>}
        {data?.groups.map(group => <GroupSection key={group.id} group={group} tasks={data.tasks.filter(item => item.group === group.id)} onSaved={reload} />)}
    </div>;
}
