import React, { useContext, useEffect, useRef, useState } from "react";
import { RecordPicker } from "../Correspondence/RecordPicker";
import MainSetup from "../React/MainSetupReact";
import { contractName, DUE_KINDS, RELATIONS, relationName, shortDay } from "./boardText";
import { changes, rebase } from "./boardView";
import { Board, BoardLetter, BoardTopic, CaseOption, DueKind, EntityOption, LetterOption, lookups, PersonOption, Relation, RelationKind, Step, StepInput, TopicDetails,
    TopicInput, TopicRecord, topicsApi, useSave } from "./topicsApi";
import { button, DirtyContext, link, muted, Outside } from "./ui";

/**
 * Formularz jednego rekordu. Wersja jest z chwili otwarcia, więc odświeżenie tablicy w tle nie ukryje cudzej zmiany;
 * po 409 wartości łączą się z aktualnym rekordem, a tekst osoby zostaje.
 */
function useEditor<V extends object>(initial: V, version: number, read: (current: any) => V, onStale: () => void) {
    const [state, setState] = useState({ values: initial, base: initial, version, clash: [] as (keyof V)[] });
    const saving = useSave(onStale);
    const dirty = useContext(DirtyContext);
    const { values, base } = state;
    useEffect(() => { dirty.current = Object.keys(changes(values, base)).length > 0; }, [values, base]);
    useEffect(() => () => { dirty.current = false; }, []);
    const current = saving.error?.current;
    useEffect(() => {
        if (!current) return;
        setState(now => {
            const fresh = read(current);
            const merged = rebase(now.values, now.base, fresh);
            return { values: merged.values, clash: merged.clash, base: fresh, version: current.version };
        });
    }, [current]);
    const set = (next: Partial<V>) => setState(now => ({ ...now, values: { ...now.values, ...next } }));
    return { ...state, ...saving, set };
}

const field = "tw-mt-ps-12 tw-grid tw-gap-ps-4";
const Field = ({ label, optional, children }: React.PropsWithChildren<{ label: string; optional?: boolean }>) =>
    <label className={field}><span className="tw-font-ps-semibold">{label}{optional && <span className="tw-font-ps-normal tw-text-ps-text-secondary"> · opcjonalnie</span>}</span>{children}</label>;

type Saving = Pick<ReturnType<typeof useSave>, "busy" | "error">;
function Problem({ error, clash = [] }: { error: Saving["error"]; clash?: [string, string][] }) {
    if (!error) return null;
    return <div role="alert" className="panel-warn tw-mt-ps-12">
        <p>{error.current ? "Ktoś zmienił ten rekord w międzyczasie. Wczytano aktualne dane, a Twój tekst został. Sprawdź i zapisz ponownie." : error.message}</p>
        {error.current && clash.map(([name, value]) => <p key={name} className="tw-mt-ps-4">{name}, teraz w PS: <b>{value || "puste"}</b></p>)}
    </div>;
}
function Buttons({ busy, error, label, onCancel, disabled, children }: React.PropsWithChildren<Saving & { label: string; onCancel: () => void; disabled?: boolean }>) {
    return <div className="tw-mt-ps-16 tw-flex tw-flex-wrap tw-justify-end tw-gap-ps-8">
        {children}
        <button type="button" className={button.plain} disabled={busy} onClick={onCancel}>Anuluj</button>
        <button type="submit" className={button.primary} disabled={busy || disabled}>{busy ? "Zapisuję…" : error?.retry ? "Ponów zapis" : label}</button>
    </div>;
}
const Form = ({ title, onSubmit, children }: React.PropsWithChildren<{ title: string; onSubmit: () => void }>) =>
    <form aria-label={title} className="panel-box" onSubmit={event => { event.preventDefault(); onSubmit(); }}>
        <h3 className="tw-text-ps-lg tw-font-ps-semibold">{title}</h3>
        <div>{children}</div>
    </form>;

/** Lista do pola wyboru wczytana po otwarciu formularza. */
function useLookup<T>(load: () => Promise<T[]>) {
    const [items, setItems] = useState<T[]>();
    const [failed, setFailed] = useState(false);
    const [turn, setTurn] = useState(0);
    useEffect(() => {
        let current = true;
        setFailed(false);
        load().then(found => { if (current) setItems(found); }, () => { if (current) setFailed(true); });
        return () => { current = false; };
    }, [turn]);
    return { items, failed, retry: () => setTurn(n => n + 1) };
}
const LookupProblem = ({ lists }: { lists: { failed: boolean; retry: () => void }[] }) => lists.some(list => list.failed)
    ? <p role="alert" className="feed-due tw-mt-ps-6">Nie udało się wczytać listy wyboru. <button type="button" className={link} onClick={() => lists.forEach(list => { if (list.failed) list.retry(); })}>Ponów</button></p> : null;

const fullName = (person: PersonOption) => `${person.name} ${person.surname}`;
type Named = { id: number; name: string };
/** Osoba lub strona zapisana w rekordzie zostaje na liście, także gdy nie ma jej już wśród wyboru. */
const withCurrent = (options: Named[], current?: Named) => !current || options.some(item => item.id === current.id) ? options : [current, ...options];

/* --- Krok --- */
type StepValues = { action: string; who: string; party: string; dueDate: string; dueKind: string; sourceText: string; sourceLetterId: number | null; conditionText: string };
const stepValues = (step?: Step): StepValues => ({
    action: step?.action ?? "", who: step?.personId ? "p" + step.personId : step?.entityId ? "e" + step.entityId : step?.partyName ? "other" : "", party: step?.partyName ?? "",
    dueDate: step?.dueDate ?? "", dueKind: step?.dueKind ?? "", sourceText: step?.sourceText ?? "", sourceLetterId: step?.sourceLetterId ?? null, conditionText: step?.conditionText ?? "",
});
function stepInput({ who, party, ...rest }: Partial<StepValues>, all: StepValues): StepInput {
    const id = Number(all.who.slice(1));
    return {
        ...rest as StepInput,
        ...((who !== undefined || party !== undefined) && {
            personId: all.who[0] === "p" ? id : null, entityId: all.who[0] === "e" ? id : null, partyName: all.who === "other" ? all.party : null,
        }),
    };
}
type Done = { onCancel: () => void; onSaved: (message: string) => void; onStale: () => void };

export function StepForm({ step, start, contractId, topicId = null, letters, onCancel, onSaved, onStale }: Done & {
    /** Wartości wpisane za osobę w nowym kroku, np. z ustalenia ze spotkania. */
    step?: Step; start?: StepInput; contractId: number; topicId?: number | null; letters: Pick<LetterOption, "id" | "number" | "description">[];
}) {
    const { values, base, version, clash, set, busy, error, save } = useEditor(step || !start ? stepValues(step) : { ...stepValues(), action: start.action ?? "", dueDate: start.dueDate ?? "", dueKind: start.dueKind ?? "", sourceText: start.sourceText ?? "" }, step?.version ?? 0, stepValues, onStale);
    const people = useLookup(lookups.people);
    const parties = useLookup(() => lookups.parties(contractId));
    const persons = withCurrent((people.items ?? []).map(person => ({ id: person.id, name: fullName(person) })), step?.personId ? { id: step.personId, name: step.performerName } : undefined);
    const entities: EntityOption[] = withCurrent(parties.items ?? [], step?.entityId ? { id: step.entityId, name: step.performerName } : undefined);
    const ready = values.action.trim() && values.who && (values.who !== "other" || values.party.trim());
    async function submit() {
        const changed = changes(values, base);
        if (step && !Object.keys(changed).length) return onCancel();
        const saved = await save(requestId => step
            ? topicsApi.updateStep(step.id, { ...stepInput(changed, values), version, requestId })
            : topicsApi.createStep({ ...stepInput(values, values), contractId, topicId, requestId }));
        if (saved) onSaved(step ? "Zapisano krok." : "Dodano krok.");
    }
    const labels: Partial<Record<keyof StepValues, string>> = { action: "Co trzeba zrobić", dueDate: "Do kiedy", conditionText: "Dopiero gdy", sourceText: "Źródło", who: "Kto ma ruch", party: "Kto ma ruch" };
    const now = error?.current as Step | undefined;
    return <Form title={step ? "Zmień krok" : "Dodaj krok"} onSubmit={() => void submit()}>
        <Field label="Co trzeba zrobić?"><textarea className="ui-form-control" rows={2} maxLength={500} required autoFocus value={values.action} onChange={event => set({ action: event.target.value })} /></Field>
        <Field label="Kto ma ruch?">
            <select className="ui-form-select" required value={values.who} onChange={event => set({ who: event.target.value })}>
                <option value="">{people.items ? "Wybierz osobę albo stronę" : "Wczytuję listę…"}</option>
                <optgroup label="ENVI">{persons.map(person => <option key={person.id} value={"p" + person.id}>{person.name}</option>)}</optgroup>
                <optgroup label="Strony umowy">{entities.map(entity => <option key={entity.id} value={"e" + entity.id}>{entity.name}</option>)}</optgroup>
                <option value="other">Ktoś inny, wpiszę nazwę</option>
            </select>
        </Field>
        <LookupProblem lists={[people, parties]} />
        {values.who === "other" && <Field label="Nazwa strony"><input className="ui-form-control" required maxLength={150} value={values.party} onChange={event => set({ party: event.target.value })} /></Field>}
        <div className="tw-grid tw-grid-cols-2 tw-gap-ps-12">
            <Field label="Do kiedy?" optional><input type="date" className="ui-form-control" value={values.dueDate} onChange={event => set({ dueDate: event.target.value })} /></Field>
            <Field label="Jaki termin?" optional><select className="ui-form-select" value={values.dueKind} onChange={event => set({ dueKind: event.target.value as DueKind | "" })}>
                <option value="" />{Object.entries(DUE_KINDS).map(([kind, name]) => <option key={kind} value={kind}>{name}</option>)}
            </select></Field>
        </div>
        <Field label="Skąd termin?" optional><input className="ui-form-control" maxLength={300} placeholder="np. narada 18 grudnia, § 5 umowy" value={values.sourceText} onChange={event => set({ sourceText: event.target.value })} /></Field>
        {(letters.length > 0 || values.sourceLetterId) && <Field label="Z pisma" optional><select className="ui-form-select" value={values.sourceLetterId ?? ""} onChange={event => set({ sourceLetterId: Number(event.target.value) || null })}>
            <option value="" />
            {values.sourceLetterId && !letters.some(item => item.id === values.sourceLetterId) && <option value={values.sourceLetterId}>{step?.sourceLetterNumber ?? "pismo źródłowe"}</option>}
            {letters.map(item => <option key={item.id} value={item.id}>{letterLabel(item)}</option>)}
        </select></Field>}
        <Field label="Dopiero gdy…" optional><input className="ui-form-control" maxLength={300} value={values.conditionText} onChange={event => set({ conditionText: event.target.value })} /></Field>
        <p className={"tw-mt-ps-4 " + muted}>Krok z warunkiem czeka na wcześniejszy ruch i nie liczy się jako zaległy.</p>
        <Problem error={error} clash={now && clash.map(key => [labels[key] ?? "Pole", key === "who" || key === "party" ? now.performerName : String(stepValues(now)[key] ?? "")])} />
        <Buttons busy={busy} error={error} label={step ? "Zapisz krok" : "Dodaj krok"} disabled={!ready} onCancel={onCancel} />
    </Form>;
}

export function DoneForm({ step, today, onCancel, onSaved, onStale }: Done & { step: Step; today: string }) {
    const start = { doneAt: today, outcome: "" };
    const { values, version, set, busy, error, save } = useEditor(start, step.version, () => start, onStale);
    async function finish(status: "DONE" | "VOID") {
        const saved = await save(requestId => topicsApi.updateStep(step.id, { status, outcome: values.outcome, ...(status === "DONE" && { doneAt: values.doneAt }), version, requestId }));
        if (saved) onSaved(status === "DONE" ? "Zapisano wykonanie." : "Oznaczono krok jako nieaktualny.");
    }
    return <Form title="Oznacz wykonanie" onSubmit={() => void finish("DONE")}>
        <p>{step.action} <span className={muted}>{step.performerName}{step.dueDate && `, termin ${shortDay(step.dueDate, today)}`}</span></p>
        <Field label="Kiedy?"><input type="date" className="ui-form-control" required max={today} value={values.doneAt} onChange={event => set({ doneAt: event.target.value })} /></Field>
        <Field label="Co ustalono?" optional><input className="ui-form-control" maxLength={500} autoFocus placeholder="jedno zdanie" value={values.outcome} onChange={event => set({ outcome: event.target.value })} /></Field>
        <p className={"tw-mt-ps-4 " + muted}>To zdanie trafi do „Co się wydarzyło”. Temat pozostanie otwarty.</p>
        <Problem error={error} />
        <Buttons busy={busy} error={error} label="Zapisz wykonanie" onCancel={onCancel}>
            <button type="button" className={button.plain + " tw-mr-auto"} disabled={busy} onClick={() => void finish("VOID")}>Krok nieaktualny</button>
        </Buttons>
    </Form>;
}

/* --- Temat --- */
const letterLabel = (item: LetterOption) => [item.number || "bez numeru", item.description].filter(Boolean).join(" · ").slice(0, 110);
const caseLabel = (item: CaseOption) => [item._displayNumber, item._type?.name, item.name].filter(Boolean).join(" · ");

/** Wybrane pozycje z usuwaniem i polem dopisania kolejnej. */
function Picked<T extends { id: number }>({ label, ids, names, options, optionLabel, onChange }: {
    label: string; ids: number[]; names: Map<number, string>; options?: T[]; optionLabel: (item: T) => string; onChange: (ids: number[]) => void;
}) {
    const nameOf = (id: number) => { const found = options?.find(item => item.id === id); return found ? optionLabel(found) : names.get(id) ?? `nr ${id}`; };
    return <fieldset className={field}>
        <legend className="tw-mb-ps-4 tw-text-ps-base tw-font-ps-semibold">{label} <span className="tw-font-ps-normal tw-text-ps-text-secondary">· opcjonalnie</span></legend>
        {ids.map(id => <Chip key={id} name={nameOf(id)} onRemove={() => onChange(ids.filter(item => item !== id))} />)}
        <RecordPicker options={(options ?? []).filter(item => !ids.includes(item.id))} label={optionLabel} placeholder={options ? `Dodaj: ${label}` : "Wczytuję listę…"}
            disabled={!options} onPick={item => onChange([...ids, item.id])} />
    </fieldset>;
}
const Chip = ({ name, onRemove }: { name: string; onRemove: () => void }) => <div className="tw-flex tw-items-start tw-justify-between tw-gap-ps-8 tw-text-ps-sm">
    <span>{name}</span><button type="button" className={link + " tw-shrink-0"} aria-label={`Usuń: ${name}`} onClick={onRemove}>Usuń</button></div>;

const topicValues = (topic: TopicRecord) => ({ title: topic.title, summary: topic.summary ?? "", leadPersonId: topic.leadPersonId, caseIds: topic.caseIds, letterIds: topic.letterIds, relations: topic.relations });

export function TopicForm({ details, letter, board, contracts, onCancel, onSaved, onStale }: Omit<Done, "onSaved"> & {
    details?: TopicDetails; letter?: BoardLetter; board: Board; contracts: Board["contracts"]; onSaved: (topic: TopicRecord) => void;
}) {
    const topic = details?.topic;
    const start = topic ? topicValues(topic) : { title: letter?.description.slice(0, 200) ?? "", summary: "", leadPersonId: null, caseIds: [], letterIds: letter ? [letter.id] : [], relations: [] };
    const { values, base, version, clash, set, busy, error, save } = useEditor<ReturnType<typeof topicValues>>(start, topic?.version ?? 0, topicValues, onStale);
    const [contractId, setContractId] = useState(topic?.contractId ?? letter?.contractId ?? (contracts.length === 1 ? contracts[0].id : 0));
    const contract = details?.contract ?? contracts.find(item => item.id === contractId) ?? contracts[0];
    const people = useLookup(lookups.people);
    const cases = useLookup(() => contract ? lookups.cases(contract.projectOurId) : Promise.resolve([]));
    const letters = useLookup(() => contract ? lookups.letters(contract.projectOurId) : Promise.resolve([]));
    const leads = withCurrent((people.items ?? []).map(person => ({ id: person.id, name: fullName(person) })), topic?.leadPersonId ? { id: topic.leadPersonId, name: topic.leadName ?? "" } : undefined);
    const known = new Map([...(details?.letters ?? []), ...(letter ? [letter] : [])].map(item => [item.id, letterLabel(item)]));
    const titles = new Map([...(details?.relations ?? []).map(item => [item.topicId, item.title] as const), ...board.topics.map(item => [item.id, item.title] as const)]);
    const [kind, setKind] = useState("wymaga|out");
    async function submit() {
        const input: TopicInput = topic ? changes(values, base) : values;
        if (!Object.keys(input).length) return onCancel();
        const saved = await save(requestId => topic ? topicsApi.updateTopic(topic.id, { ...input, version, requestId }) : topicsApi.createTopic({ ...input, contractId, requestId }));
        if (saved) onSaved(saved);
    }
    const now = error?.current as TopicRecord | undefined;
    const describe = (key: keyof typeof values): [string, string] => {
        const fresh = topicValues(now!);
        switch (key) {
            case "title": return ["Nazwa", fresh.title];
            case "summary": return ["Opis", fresh.summary];
            case "leadPersonId": return ["Prowadzi", leads.find(item => item.id === fresh.leadPersonId)?.name ?? "nikt"];
            default: return [{ caseIds: "Sprawy PS", letterIds: "Pisma", relations: "Powiązania" }[key], `inna lista, liczba pozycji: ${fresh[key].length}`];
        }
    };
    return <Form title={topic ? "Zmień temat" : "Nowy temat"} onSubmit={() => void submit()}>
        <Field label="Nazwa tematu"><input className="ui-form-control" required maxLength={200} autoFocus value={values.title} onChange={event => set({ title: event.target.value })} /></Field>
        {!topic && <Field label="Umowa"><select className="ui-form-select" required value={contractId || ""} onChange={event => setContractId(Number(event.target.value))}>
            <option value="">Wybierz umowę</option>{contracts.map(item => <option key={item.id} value={item.id}>{contractName(item)}</option>)}
        </select></Field>}
        <Field label="O co chodzi?" optional><textarea className="ui-form-control" rows={3} maxLength={1000} value={values.summary} onChange={event => set({ summary: event.target.value })} /></Field>
        <Field label="Kto prowadzi?" optional><select className="ui-form-select" value={values.leadPersonId ?? ""} onChange={event => set({ leadPersonId: Number(event.target.value) || null })}>
            <option value="">Nikt</option>{leads.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select></Field>
        <Picked label="Sprawy PS" ids={values.caseIds} options={cases.items} optionLabel={caseLabel} onChange={caseIds => set({ caseIds })}
            names={new Map(details?.cases.map(item => [item.id, [item.displayNumber, item.typeName, item.name].filter(Boolean).join(" · ")]))} />
        <Picked label="Pisma" ids={values.letterIds} options={letters.items} optionLabel={letterLabel} onChange={letterIds => set({ letterIds })} names={known} />
        <LookupProblem lists={[people, cases, letters]} />
        <fieldset className={field}>
            <legend className="tw-mb-ps-4 tw-text-ps-base tw-font-ps-semibold">Powiązane tematy <span className="tw-font-ps-normal tw-text-ps-text-secondary">· opcjonalnie</span></legend>
            {values.relations.map(relation => <Chip key={`${relation.topicId}|${relation.kind}|${relation.direction}`} name={`${relationName(relation)}: ${titles.get(relation.topicId) ?? "temat nr " + relation.topicId}`}
                onRemove={() => set({ relations: values.relations.filter(item => item !== relation) })} />)}
            <div className="tw-grid tw-grid-cols-2 tw-gap-ps-8">
                <select className="ui-form-select ui-control-sm !tw-text-ps-sm" aria-label="Rodzaj powiązania" value={kind} onChange={event => setKind(event.target.value)}>
                    {(Object.keys(RELATIONS) as RelationKind[]).flatMap(item => (item === "wspolne-pismo" ? ["out"] as const : ["out", "in"] as const)
                        .map(direction => <option key={item + direction} value={`${item}|${direction}`}>{RELATIONS[item][direction]}</option>))}
                </select>
                <RecordPicker<BoardTopic> options={board.topics.filter(item => item.id !== topic?.id)} label={item => item.title} placeholder="Dodaj temat" onPick={item => {
                    const [chosen, direction] = kind.split("|") as [RelationKind, Relation["direction"]];
                    const known = values.relations.some(relation => relation.topicId === item.id && relation.kind === chosen && relation.direction === direction);
                    if (!known) set({ relations: [...values.relations, { topicId: item.id, kind: chosen, direction }] });
                }} />
            </div>
        </fieldset>
        <Problem error={error} clash={now && clash.map(describe)} />
        <Buttons busy={busy} error={error} label={topic ? "Zapisz temat" : "Dodaj temat"} disabled={!values.title.trim() || !contractId} onCancel={onCancel} />
    </Form>;
}

export function CloseForm({ topic, basis = "", onCancel, onSaved, onStale }: Done & { topic: TopicRecord; basis?: string }) {
    const start = { basis };
    const { values, version, set, busy, error, save } = useEditor(start, topic.version, () => start, onStale);
    async function submit() {
        if (await save(requestId => topicsApi.closeTopic(topic.id, { basis: values.basis, version, requestId }))) onSaved("Zamknięto temat.");
    }
    return <Form title="Zamknij temat" onSubmit={() => void submit()}>
        <Field label="Podstawa zamknięcia"><textarea className="ui-form-control" rows={2} required maxLength={500} autoFocus placeholder="dokument albo decyzja" value={values.basis} onChange={event => set({ basis: event.target.value })} /></Field>
        <p className={"tw-mt-ps-4 " + muted}>Zamknięcie nie zamyka spraw PS. Temat można otworzyć ponownie.</p>
        <Problem error={error} />
        <Buttons busy={busy} error={error} label="Zamknij temat" disabled={!values.basis.trim()} onCancel={onCancel} />
    </Form>;
}

/** Zapis jednym przyciskiem (cofnięcie kroku, ponowne otwarcie). Ponowienie wysyła dokładnie to samo. */
export function ActionButton<T>({ label, name, send, onSaved, onStale, className = button.plain }: {
    label: string; name?: string; send: (requestId: string) => Promise<T>; onSaved: (result: T) => void; onStale: () => void; className?: string;
}) {
    const { busy, error, save } = useSave(onStale);
    return <>
        <button type="button" className={className} aria-label={!busy && !error ? name : undefined} disabled={busy} onClick={async () => { const result = await save(send); if (result) onSaved(result); }}>{busy ? "Zapisuję…" : error?.retry ? `Ponów: ${label}` : label}</button>
        {error && <span role="alert" className="feed-due tw-block">{error.current ? "Ktoś zmienił ten rekord. Wczytano aktualne dane, sprawdź je i spróbuj ponownie." : error.message}</span>}
    </>;
}

/** Ustawia tylko prowadzącego, bez przejmowania kroków. Gdy ktoś był szybszy, wygrywa pierwszy, a osoba widzi, kto. */
export function TakeTopic({ topic, onDone, onStale }: { topic: Pick<TopicRecord, "id" | "title" | "version">; onDone: (message: string) => void; onStale: () => void }) {
    const me = MainSetup.currentUser?.enviId;
    async function take(requestId: string): Promise<{ other?: string }> {
        for (let { version } = topic; ;) {
            try { await topicsApi.updateTopic(topic.id, { leadPersonId: me, version, requestId }); return {}; }
            catch (e) {
                if ((e as { status?: number }).status !== 409) throw e;
                // Wersja rośnie po każdej zmianie tematu; o pierwszeństwie rozstrzyga dopiero pole prowadzącego.
                const { topic: now } = await topicsApi.details(topic.id);
                if (now.closedAt) return { other: `Temat „${topic.title}” jest już zamknięty.` };
                if (now.leadPersonId) return now.leadPersonId === me ? {} : { other: `Temat „${topic.title}” prowadzi już ${now.leadName}.` };
                if (now.version === version) throw e;
                version = now.version;
            }
        }
    }
    return me ? <ActionButton label="Biorę ten temat" name={`Biorę ten temat: ${topic.title}`} className={button.outline + " tw-shrink-0 tw-whitespace-nowrap"} send={take} onStale={onStale}
        onSaved={({ other }) => onDone(other ?? `Prowadzisz temat „${topic.title}”.`)} /> : null;
}

/** Pismo z kolejki trafia do istniejącego tematu albo zakłada nowy. */
export function AssignLetter({ letter, board, onNew, onCancel, onSaved, onStale }: Omit<Done, "onSaved"> & {
    letter: BoardLetter; board: Board; onNew: () => void; onSaved: (topicId: number) => void;
}) {
    const [topicId, setTopicId] = useState(0);
    const { busy, error, save } = useSave(onStale);
    const project = board.contracts.find(item => item.id === letter.contractId)?.projectOurId;
    const groups = board.contracts.filter(item => item.projectOurId === project).map(contract => ({ contract, topics: board.topics.filter(topic => topic.contractId === contract.id) })).filter(group => group.topics.length);
    async function submit() {
        if (await save(() => topicsApi.setItem(topicId, { kind: "letter", id: letter.id, assigned: true }))) onSaved(topicId);
    }
    return <Form title="Przypisz pismo do tematu" onSubmit={() => void submit()}>
        <p>{letterLabel(letter)}</p>
        <p className="tw-flex tw-gap-ps-12"><Outside href={letter.documentUrl}>Dokument</Outside><Outside href={letter.folderUrl}>Folder</Outside></p>
        <Field label="Temat"><select className="ui-form-select" value={topicId || ""} onChange={event => setTopicId(Number(event.target.value))}>
            <option value="">{groups.length ? "Wybierz temat" : "Projekt nie ma jeszcze tematów"}</option>
            {groups.map(({ contract, topics }) => <optgroup key={contract.id} label={contractName(contract)}>{topics.map(topic => <option key={topic.id} value={topic.id}>{topic.title}</option>)}</optgroup>)}
        </select></Field>
        <Problem error={error} />
        <Buttons busy={busy} error={error} label="Przypisz" disabled={!topicId} onCancel={onCancel}>
            <button type="button" className={button.outline + " tw-mr-auto"} disabled={busy} onClick={onNew}>Nowy temat z tego pisma</button>
        </Buttons>
    </Form>;
}
