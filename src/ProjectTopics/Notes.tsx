import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCamera } from "@fortawesome/free-solid-svg-icons";
import React, { useRef, useState } from "react";
import { formatStamp } from "../Correspondence/feedText";
import MainSetup from "../React/MainSetupReact";
import { longDay, warsawDay } from "./boardText";
import { MicButton, useDictation } from "./Dictation";
import { isTidying, MAX_NOTES, Note, notesApi, notesChanged, Only, photoUrl, PlaceKey, placeOf, PlaceOption, shrinkPhoto, useDraft, useNotes } from "./notesApi";
import { useSave } from "./topicsApi";
import { button, link, muted } from "./ui";

const MAX_PHOTOS = 4;
const PAGE = 50;
const iconButton = "tw-inline-flex tw-h-[40px] tw-w-[40px] tw-shrink-0 tw-items-center tw-justify-center tw-rounded-ps-field tw-border-0 disabled:tw-text-ps-disabled-text ";

const PlaceSelect = ({ value, options, onChange, disabled }: { value: PlaceKey; options: PlaceOption[]; onChange: (key: PlaceKey) => void; disabled?: boolean }) =>
    <select aria-label="Miejsce notatki" disabled={disabled} value={value} onChange={event => onChange(event.target.value)}
        className="tw-max-w-[min(100%,320px)] tw-truncate tw-rounded-ps-field tw-border-0 tw-bg-transparent tw-py-ps-4 tw-text-ps-sm tw-text-ps-link">
        {options.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select>;

/** Notatka trafia tam, gdzie ktoś ją pisze: do otwartego tematu albo do całego projektu. */
function Capture({ project, place, label }: { project: string; place: PlaceKey; label: string }) {
    const { draft, change, saved } = useDraft(`${project}|${place}`, place);
    const { error, save } = useSave(notesChanged);
    const busy = !!draft.saving;
    const [problem, setProblem] = useState("");
    const file = useRef<HTMLInputElement>(null);
    const message = error?.message || problem;

    async function addPhotos(files: File[]) {
        setProblem(files.length + draft.photos.length > MAX_PHOTOS ? `Do notatki można dodać najwyżej ${MAX_PHOTOS} zdjęcia.` : "");
        try {
            const added = await Promise.all(files.slice(0, MAX_PHOTOS - draft.photos.length).map(shrinkPhoto));
            change({ photos: [...draft.photos, ...added] });
        } catch {
            setProblem("Tego pliku nie da się otworzyć jako zdjęcia. Wybierz JPG albo PNG.");
        }
    }
    async function submit() {
        change({ saving: true });
        const done = await save(requestId => notesApi.create(project, { ...draft, place, text: draft.text.trim() }, requestId));
        if (done) saved(draft.text); else change({ saving: false });
        if (done) notesChanged();
    }
    return <form aria-label="Nowa notatka" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <div className="tw-flex tw-flex-wrap tw-items-start tw-gap-ps-8">
            <textarea className="ui-form-control tw-min-w-[150px] tw-flex-1" rows={Math.min(8, Math.max(1, draft.text.split("\n").length, Math.ceil(draft.text.length / 80)))} maxLength={10000}
                aria-label="Notatka robocza" placeholder="Napisz notatkę…" value={draft.text} disabled={busy} onChange={event => change({ text: event.target.value })}
                onKeyDown={event => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) event.currentTarget.form?.requestSubmit(); }} />
            <input ref={file} hidden type="file" accept="image/*" multiple aria-label="Wybierz zdjęcia"
                onChange={event => { const files = [...event.target.files ?? []]; event.target.value = ""; if (files.length) void addPhotos(files); }} />
            <button type="button" className={iconButton + "tw-bg-transparent tw-text-ps-text-secondary hover:tw-bg-ps-primary-subtle"} aria-label="Dodaj zdjęcie" title="Dodaj zdjęcie"
                disabled={busy || draft.photos.length >= MAX_PHOTOS} onClick={() => file.current?.click()}><FontAwesomeIcon icon={faCamera} /></button>
            <MicButton project={project} place={place} label={label} />
            <button type="submit" className={button.primary + " tw-min-h-[40px]"} disabled={busy || (!draft.text.trim() && !draft.photos.length)}>{busy ? "Zapisuję…" : error?.retry ? "Ponów zapis" : "Zapisz"}</button>
        </div>
        {draft.photos.length > 0 && <ul className="tw-mt-ps-8 tw-flex tw-list-none tw-flex-wrap tw-gap-ps-8 tw-p-0">{draft.photos.map((photo, index) => <li key={index} className="tw-flex tw-items-center tw-gap-ps-4">
            <img src={photo} alt={`Zdjęcie ${index + 1} do notatki`} className="tw-h-[44px] tw-w-[58px] tw-rounded-ps-field tw-object-cover" />
            <button type="button" className={link + " tw-text-ps-sm"} aria-label={`Usuń zdjęcie ${index + 1}`} onClick={() => change({ photos: draft.photos.filter((_, other) => other !== index) })}>Usuń</button></li>)}</ul>}
        <p className={"tw-mt-ps-4 " + muted}>Widzi tylko zespół ENVI.</p>
        {message && <p role="alert" className="panel-warn tw-mt-ps-8">{message}</p>}
    </form>;
}

const LONG = 280;
/** `day`: nagłówek nad pierwszą notatką dnia; na liście projektu każda notatka mówi też, czego dotyczy. */
function NoteRow({ note, project, options, day, whole, onTopic }: { note: Note; project: string; options: PlaceOption[]; day?: string; whole: boolean; onTopic?: (id: number) => void }) {
    // Poprawka jest szkicem jak nowa notatka, więc przeżywa zamknięcie panelu.
    const { draft, change, clear } = useDraft(`edit|${note.id}`, placeOf(note));
    const [removing, setRemoving] = useState(false);
    const [open, setOpen] = useState(false);
    const { error, save } = useSave(notesChanged);
    const busy = !!draft.saving;
    const mode = draft.version ? "edit" : removing ? "remove" : undefined;
    const mine = note.personId === MainSetup.currentUser?.enviId;
    const long = note.body.length > LONG || note.body.split("\n").length > 4;
    const where = note.topicTitle ? `Temat: ${note.topicTitle}` : note.contractName ? `Umowa: ${note.contractName}` : "Cały projekt";
    const places = options.some(option => option.key === placeOf(note)) ? options : [{ key: placeOf(note), label: where }, ...options];

    async function run(action: () => Promise<unknown>) {
        change({ saving: true });
        if (await save(action)) { clear(); notesChanged(); } else change({ saving: false });
    }
    const badge = "tw-mt-ps-4 tw-inline-block tw-max-w-full tw-truncate tw-rounded-full tw-border-0 tw-px-ps-10 tw-py-ps-2 tw-text-left tw-text-ps-sm tw-font-ps-semibold ";
    return <li className="tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-py-ps-8 last:tw-border-b-0">
        {day && <h3 className="!tw-mb-ps-8 !tw-mt-ps-8 tw-text-ps-sm tw-font-ps-semibold tw-text-ps-text-secondary">{day}</h3>}
        <div className={note.fromInspector ? "tw-rounded-ps-md tw-bg-ps-surface-hover tw-p-ps-8" : undefined}>
        <div className="tw-flex tw-flex-wrap tw-items-baseline tw-gap-x-ps-8">
            <b className="tw-text-ps-sm">{note.personName}</b>
            {note.fromInspector && <span className="tw-inline-flex tw-items-center tw-gap-ps-4 tw-self-center tw-rounded-full tw-bg-ps-surface tw-px-ps-10 tw-py-ps-2 tw-text-ps-sm tw-font-ps-semibold tw-text-ps-info-fg">
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 16a9 9 0 0 1 6-9M15 7a9 9 0 0 1 6 9M9 12V5h6v7M2 16h20v3H2z" /></svg>Inspektor</span>}
            <span className={muted}>{whole ? formatStamp(note.createdAt).split(", ")[1] : formatStamp(note.createdAt)}{note.isByAgent && " · przez agenta"}{isTidying(note) && <span role="status"> · porządkuję zapis…</span>}</span>
            {mine && !mode && <span className="push tw-flex tw-gap-ps-10 tw-text-ps-sm">
                <button type="button" className={link} onClick={() => change({ text: note.body, place: placeOf(note), version: note.version })}>Popraw</button>
                <button type="button" className={link} onClick={() => setRemoving(true)}>Usuń</button></span>}
        </div>
        {mode === "edit" ? <form aria-label="Popraw notatkę" className="tw-mt-ps-4" onSubmit={event => { event.preventDefault(); void run(() => notesApi.update(note.id, project, { ...draft, version: error?.current?.version ?? draft.version })); }}>
            <textarea className="ui-form-control" aria-label="Treść notatki" autoFocus rows={Math.min(12, Math.max(3, Math.ceil(draft.text.length / 80)))} maxLength={10000} value={draft.text} disabled={busy} onChange={event => change({ text: event.target.value })} />
            <div className="tw-mt-ps-4 tw-flex tw-flex-wrap tw-items-center tw-gap-ps-8"><PlaceSelect value={draft.place} options={places} disabled={busy} onChange={key => change({ place: key })} />
                <span className="push" /><button type="button" className={button.plain} disabled={busy} onClick={clear}>Anuluj</button>
                <button type="submit" className={button.primary} disabled={busy || (!draft.text.trim() && !note.photoIds.length)}>{busy ? "Zapisuję…" : "Zapisz"}</button></div>
        </form> : <>
            <p className={"tw-whitespace-pre-wrap" + (long && !open ? " tw-line-clamp-3" : "") + (isTidying(note) ? " note-tidying" : "")}>{note.body}</p>
            {note.photoIds.length > 0 && <div className="tw-mt-ps-4 tw-flex tw-flex-wrap tw-gap-ps-8">{note.photoIds.map((id, index) => <a key={id} href={photoUrl(note, id)} target="_blank" rel="noreferrer">
                <img src={photoUrl(note, id)} alt={`Zdjęcie ${index + 1} do notatki`} loading="lazy" className="tw-h-[66px] tw-w-[88px] tw-rounded-ps-field tw-object-cover" /></a>)}</div>}
        </>}
        {mode === "remove" && <p role="alert" className="panel-warn tw-mt-ps-4">Usunąć notatkę na zawsze? <button type="button" className={link + " tw-text-ps-danger"} disabled={busy} onClick={() => void run(() => notesApi.remove(note.id))}>Usuń</button>{" "}
            <button type="button" className={link} disabled={busy} onClick={() => setRemoving(false)}>Zostaw</button></p>}
        {error && <p role="alert" className="panel-warn tw-mt-ps-4">{error.current ? "Ta notatka zmieniła się w międzyczasie. Twój tekst został, zapis zastąpi nowszą wersję." : error.message}</p>}
        {!mode && long && <button type="button" className={link + " tw-block tw-text-ps-sm"} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Zwiń" : "Rozwiń"}</button>}
        {!mode && whole && (note.topicId && onTopic ? <button type="button" title={where} className={badge + "tw-bg-ps-primary-subtle tw-text-ps-link hover:tw-underline"} onClick={() => onTopic(note.topicId!)}>{where}</button>
            : <span title={where} className={badge + "tw-bg-ps-neutral-bg tw-text-ps-text-secondary"}>{where}</span>)}
        </div>
    </li>;
}

const FILTERS: [Only, string][] = [["", "Wszystkie"], ["project", "O całym projekcie"], ["topics", "W tematach"]];
function dayName(stamp: string) {
    const day = warsawDay(stamp);
    return day === warsawDay(new Date()) ? "Dzisiaj" : day === warsawDay(new Date(Date.now() - 86_400_000)) ? "Wczoraj" : longDay(day);
}

/** Notatki jednego tematu albo całego projektu; lista projektu zbiera też notatki ze wszystkich jego tematów. */
export function Notes({ project, place, label, short, onTopic }: { project: string; place: PlaceKey; label: string; short?: number; onTopic?: (id: number) => void }) {
    const whole = place === "p";
    const [limit, setLimit] = useState(short ?? PAGE);
    const [only, setOnly] = useState<Only>("");
    const { data, error, reload } = useNotes(project, place, limit, only);
    const { places, speech } = useDictation();
    if (error?.status === 403) return whole ? <p>Nie masz dostępu do notatek tego projektu.</p> : null;
    const days = data?.notes.map(note => dayName(note.createdAt)) ?? [];
    return <div>
        <Capture key={project + place} project={project} place={place} label={label} />
        {whole && <div className="tw-mt-ps-12 tw-flex tw-flex-wrap tw-gap-ps-6" role="group" aria-label="Które notatki">{FILTERS.map(([key, name]) => <button key={key} type="button" aria-pressed={key === only} onClick={() => setOnly(key)}
            className={"tw-rounded-full tw-border tw-border-solid tw-px-ps-12 tw-py-ps-4 tw-text-ps-sm " + (key === only ? "tw-border-ps-primary tw-bg-ps-primary-subtle tw-font-ps-semibold tw-text-ps-link" : "tw-border-ps-border tw-bg-ps-surface tw-text-ps-text hover:tw-bg-ps-surface-hover")}>{name}</button>)}</div>}
        {error && <p role="alert" className="panel-warn tw-mt-ps-8">Nie udało się wczytać notatek. <button type="button" className={link} onClick={reload}>Ponów</button></p>}
        {!data && !error && <p className={"tw-mt-ps-8 " + muted}>Wczytuję notatki…</p>}
        {data && !data.notes.length && <p className={"tw-mt-ps-8 " + muted}>{only ? "Brak takich notatek." : speech ? "Jeszcze nic. Kliknij mikrofon i powiedz, co się wydarzyło." : "Jeszcze nic."}</p>}
        <ul aria-label="Notatki robocze" className="tw-mb-0 tw-list-none tw-p-0">{data?.notes.map((note, index) => <NoteRow key={note.id} note={note} project={project} options={places(project)} whole={whole} onTopic={onTopic}
            day={whole && days[index] !== days[index - 1] ? days[index] : undefined} />)}</ul>
        {data && data.notes.length >= MAX_NOTES && data.total > MAX_NOTES ? <p className={"tw-mt-ps-8 " + muted}>Widać {MAX_NOTES} najnowszych notatek z {data.total}.</p>
            : data && data.total > data.notes.length && <button type="button" className={link + " tw-mt-ps-8 tw-text-ps-sm"} onClick={() => setLimit(limit < PAGE ? PAGE : limit + PAGE)}>
            {`Pokaż starsze (${data.total - data.notes.length})`}</button>}
    </div>;
}
