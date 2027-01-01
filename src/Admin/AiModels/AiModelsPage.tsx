import React, { useEffect, useRef, useState } from "react";
import { json } from "../../Correspondence/correspondenceApi";
import { formatStamp, plural } from "../../Correspondence/feedText";
import { useSave } from "../../ProjectTopics/topicsApi";
import { box, link, muted } from "../../ProjectTopics/ui";
import { useRead } from "../../ProjectTopics/useBoard";
import MainSetup from "../../React/MainSetupReact";
import { ScreenTitle } from "../../React/MainWindow/ScreenTitle";
import ToolsFetch from "../../React/Tools/ToolsFetch";

/** Kształt odpowiedzi serwera: PS-nodeJS/src/ai/aiTasks.ts, aiOverview. */
type Task = { task: string; name: string; group: string; model: string; changedBy: string | null; changedAt: string | null; uses: number; usd: number; models: { id: string; label: string; provider: string; ready: boolean }[] };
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
const columns = "md:tw-grid md:tw-grid-cols-[minmax(0,1fr)_260px_120px] md:tw-gap-x-ps-24";

/** Kto obsługuje ile czynności: widać, czy wszystko nie wisi na jednym dostawcy. */
function Summary({ groups, tasks }: Overview) {
    const providers = new Map<string, number>();
    for (const item of tasks) {
        const name = item.models.find(model => model.id === item.model)?.provider ?? "wyłączone";
        providers.set(name, (providers.get(name) ?? 0) + 1);
    }
    return <p className="tw-mb-ps-24">
        W tym miesiącu razem <b className="tw-font-ps-semibold tw-tabular-nums">{cost(groups.reduce((sum, group) => sum + group.spentUsd, 0))}</b>.
        {" "}Czynności według dostawcy: {[...providers].sort(([a], [b]) => a.localeCompare(b)).map(([name, count]) => `${name} ${count}`).join(", ")}.
    </p>;
}

function TaskRow({ item, onSaved }: { item: Task; onSaved: () => void }) {
    const { busy, error, save } = useSave(onSaved);
    const [saved, setSaved] = useState(false);
    const [picked, setPicked] = useState<string>();
    const wanted = useRef<string>();
    useEffect(() => { if (!wanted.current) setPicked(undefined); }, [item.model, item.changedAt]);
    const chosen = item.models.find(model => model.id === item.model);
    const id = "ai-" + item.task;
    const [does, without] = ABOUT[item.task] ?? ["", ""];
    async function choose(model: string) {
        setPicked(model);
        setSaved(false);
        const running = wanted.current;
        wanted.current = model;
        if (running) return;
        // Strzałki na klawiaturze zmieniają wybór kilka razy z rzędu; zostać ma ostatni.
        let sent: string, done;
        do {
            sent = wanted.current;
            done = await save(() => send("/" + item.task, json("PUT", { model: sent })));
        } while (done && sent !== wanted.current);
        wanted.current = undefined;
        if (done) setSaved(true); else setPicked(undefined);
        onSaved();
    }
    return <li className={"tw-border-0 tw-border-t tw-border-solid tw-border-ps-border tw-px-ps-16 tw-py-ps-12 md:tw-items-start " + columns}>
        <div className="tw-min-w-0">
            <label htmlFor={id} className="tw-font-ps-semibold">{item.name}</label>
            <p className={muted + " tw-mb-0"}>{does}{item.model === "off" && <> <b className="tw-font-semibold">Teraz wyłączone.</b> {without}</>}</p>
        </div>
        <div className="tw-mt-ps-8 md:tw-mt-0">
            <select id={id} name={id} autoComplete="off" className="ui-form-select" value={picked ?? item.model} aria-busy={busy} onChange={event => void choose(event.target.value)}>
                {!chosen && item.model !== "off" && <option value={item.model}>{item.model} (wycofany)</option>}
                {[...new Set(item.models.map(model => model.provider))].map(provider => <optgroup key={provider} label={provider}>
                    {item.models.filter(model => model.provider === provider).map(model => <option key={model.id} value={model.id}>{model.label}{!model.ready && " (brak klucza)"}</option>)}
                </optgroup>)}
                <option value="off">Wyłączone</option>
            </select>
            <p className={muted + " tw-mb-0 tw-mt-ps-4"}>
                <span role="status">{busy ? "Zapisuję…" : saved && !error ? "Zapisano." : ""}</span>
                {!busy && !(saved && !error) && item.changedAt && `Wybór: ${item.changedBy ?? "osoba spoza PS"}, ${formatStamp(item.changedAt)}`}
            </p>
        </div>
        <p className="tw-mb-0 tw-mt-ps-8 tw-tabular-nums md:tw-mt-0 md:tw-pt-ps-6 md:tw-text-right">
            {item.uses ? <>{cost(item.usd)}<span className={muted + " tw-ml-ps-8 md:tw-ml-0 md:tw-block"}>{plural(item.uses, "użycie", "użycia", "użyć")}</span></> : <span className={muted}>Bez użyć</span>}
        </p>
        {error ? <p role="alert" className="panel-warn tw-mb-0 tw-mt-ps-8 md:tw-col-span-3">Nie udało się potwierdzić zapisu. Sprawdź, czy lista pokazuje właściwy model, i w razie potrzeby wybierz go ponownie.</p>
            : item.model !== "off" && !chosen?.ready && <p className="panel-warn tw-mb-0 tw-mt-ps-8 md:tw-col-span-3">{chosen ? "Na serwerze nie ma klucza tego dostawcy, więc czynność nie działa." : "Tego modelu nie ma już na liście, więc czynność nie działa."} {without}</p>}
    </li>;
}

function GroupSection({ group, tasks, onSaved }: { group: Group; tasks: Task[]; onSaved: () => void }) {
    const { limitUsd: limit, spentUsd: spent } = group;
    const full = limit !== null && spent >= limit;
    return <section aria-labelledby={"ai-group-" + group.id} className="tw-mb-8">
        <div className="tw-mb-ps-10 tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-x-ps-24 tw-gap-y-ps-8">
            <div>
                <h2 id={"ai-group-" + group.id} className="tw-mb-ps-2 tw-text-ps-lg">{group.name}</h2>
                <p className={muted + " tw-mb-0"}>{NOTE[group.id]}</p>
            </div>
            {limit !== null && <div className="tw-w-full tw-whitespace-nowrap tw-tabular-nums sm:tw-w-[260px] sm:tw-text-right">
                <span className={muted}>Limit miesięczny:</span> <span className={full ? "tw-font-ps-semibold tw-text-ps-danger" : ""}>{cost(spent)} z {usd(limit)}</span>
                <div aria-hidden="true" className="tw-mt-ps-4 tw-h-[4px] tw-overflow-hidden tw-rounded-ps-pill tw-bg-ps-surface-muted">
                    <div className={"tw-h-full " + (full ? "tw-bg-ps-danger" : "tw-bg-ps-primary")} style={{ width: `${Math.min(100, spent / limit * 100)}%` }} />
                </div>
            </div>}
        </div>
        {full && <p role="alert" className="panel-warn">Limit na ten miesiąc jest wyczerpany. Te czynności wrócą pierwszego dnia następnego miesiąca.</p>}
        <div className={box + " tw-overflow-hidden"}>
            <div aria-hidden="true" className={muted + " tw-hidden tw-bg-ps-surface-subtle tw-px-ps-16 tw-py-ps-6 " + columns}><span>Czynność</span><span>Model</span><span className="tw-text-right">Ten miesiąc</span></div>
            <ul className="tw-mb-0 tw-list-none tw-p-0 max-md:[&>li:first-child]:tw-border-t-0">{tasks.map(item => <TaskRow key={item.task} item={item} onSaved={onSaved} />)}</ul>
        </div>
    </section>;
}

/** Wybór dostawcy AI dla czynności w PS. Klucze są tylko na serwerze i nigdy tu nie trafiają. */
export default function AiModelsPage({ title }: { title: string }) {
    const { data, error, reload } = useRead<Overview>("ai", signal => send("", { ...json("GET"), signal }));
    useEffect(() => { document.title = title; }, [title]);
    return <div className="ui-container tw-py-ps-16"><div className="tw-max-w-[1000px]">
        <ScreenTitle title={title} className="tw-mb-ps-12" />
        {error && <p role="alert" className="panel-warn">Nie udało się wczytać ustawień. <button type="button" className={link} onClick={reload}>Ponów</button></p>}
        {!data && !error && <p role="status" className={muted}>Wczytuję…</p>}
        {data && <Summary {...data} />}
        {data?.groups.map(group => <GroupSection key={group.id} group={group} tasks={data.tasks.filter(item => item.group === group.id)} onSaved={reload} />)}
    </div></div>;
}
