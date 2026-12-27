import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCamera, faMicrophone, faStop } from "@fortawesome/free-solid-svg-icons";
import React, { useRef, useState } from "react";
import { formatStamp } from "../Correspondence/feedText";
import MainSetup from "../React/MainSetupReact";
import { canRecord, isTidying, MAX_NOTES, MAX_SECONDS, Note, notesApi, notesChanged, photoUrl, PlaceKey, placeOf, PlaceOption, shrinkPhoto, useDraft, useNotes, useRecorder } from "./notesApi";
import { useSave } from "./topicsApi";
import { button, link, muted } from "./ui";

const MAX_PHOTOS = 4;
const PAGE = 50;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const iconButton = "tw-inline-flex tw-h-[40px] tw-w-[40px] tw-shrink-0 tw-items-center tw-justify-center tw-rounded-ps-field tw-border-0 disabled:tw-text-ps-disabled-text ";

const PlaceSelect = ({ value, options, onChange, disabled }: { value: PlaceKey; options: PlaceOption[]; onChange: (key: PlaceKey) => void; disabled?: boolean }) =>
    <select aria-label="Miejsce notatki" disabled={disabled} value={value} onChange={event => onChange(event.target.value)}
        className="tw-max-w-[min(100%,320px)] tw-truncate tw-rounded-ps-field tw-border-0 tw-bg-transparent tw-py-ps-4 tw-text-ps-sm tw-text-ps-link">
        {options.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select>;

function Capture({ project, place, options, speech }: { project: string; place: PlaceKey; options: PlaceOption[]; speech: boolean }) {
    const { draft, change, append, saved } = useDraft(`${project}|${place}`, place);
    const { error, save } = useSave(notesChanged);
    const busy = !!draft.saving;
    const recorder = useRecorder(append);
    const [problem, setProblem] = useState("");
    const file = useRef<HTMLInputElement>(null);
    // Zapamiętane miejsce mogło zniknąć z listy, np. sprawę zamknięto.
    const chosen = options.some(option => option.key === draft.place) ? draft.place : place;
    const recording = recorder.state === "recording";
    const waiting = recording || recorder.state === "sending";
    const message = recorder.message || error?.message || problem;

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
        const done = await save(requestId => notesApi.create(project, { ...draft, place: chosen, text: draft.text.trim() }, requestId));
        if (done) saved(draft.text); else change({ saving: false });
        if (done) notesChanged();
    }
    return <form aria-label="Nowa notatka" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <div className="tw-flex tw-flex-wrap tw-items-start tw-gap-ps-8">
            <textarea className="form-control tw-min-w-[150px] tw-flex-1" rows={Math.min(8, Math.max(1, draft.text.split("\n").length, Math.ceil(draft.text.length / 80)))} maxLength={10000}
                aria-label="Notatka robocza" placeholder="Zapisz notatkę…" value={draft.text} disabled={busy} onChange={event => change({ text: event.target.value })}
                onKeyDown={event => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) event.currentTarget.form?.requestSubmit(); }} />
            <input ref={file} hidden type="file" accept="image/*" multiple aria-label="Wybierz zdjęcia"
                onChange={event => { const files = [...event.target.files ?? []]; event.target.value = ""; if (files.length) void addPhotos(files); }} />
            <button type="button" className={iconButton + "tw-bg-transparent tw-text-ps-text-secondary hover:tw-bg-ps-primary-subtle"} aria-label="Dodaj zdjęcie" title="Dodaj zdjęcie"
                disabled={busy || draft.photos.length >= MAX_PHOTOS} onClick={() => file.current?.click()}><FontAwesomeIcon icon={faCamera} /></button>
            {speech && canRecord() && <button type="button" aria-label={recording ? "Zakończ nagranie" : "Dyktuj"} title={recording ? "Zakończ nagranie" : "Dyktuj"} aria-pressed={recording}
                className={iconButton + (recording ? "tw-bg-ps-error-bg tw-text-ps-danger" : "tw-bg-ps-primary-subtle tw-text-ps-link")}
                disabled={busy || recorder.state === "sending"} onClick={recording ? recorder.stop : recorder.start}><FontAwesomeIcon icon={recording ? faStop : faMicrophone} /></button>}
            <button type="submit" className={button.primary + " tw-min-h-[40px]"} disabled={busy || waiting || (!draft.text.trim() && !draft.photos.length)}>{busy ? "Zapisuję…" : error?.retry ? "Ponów zapis" : "Zapisz"}</button>
        </div>
        {draft.photos.length > 0 && <ul className="tw-mt-ps-8 tw-flex tw-list-none tw-flex-wrap tw-gap-ps-8 tw-p-0">{draft.photos.map((photo, index) => <li key={index} className="tw-flex tw-items-center tw-gap-ps-4">
            <img src={photo} alt={`Zdjęcie ${index + 1} do notatki`} className="tw-h-[44px] tw-w-[58px] tw-rounded-ps-field tw-object-cover" />
            <button type="button" className={link + " tw-text-ps-sm"} aria-label={`Usuń zdjęcie ${index + 1}`} onClick={() => change({ photos: draft.photos.filter((_, other) => other !== index) })}>Usuń</button></li>)}</ul>}
        <div className="tw-mt-ps-4 tw-flex tw-flex-wrap tw-items-center tw-gap-x-ps-12">
            <PlaceSelect value={chosen} options={options} disabled={busy} onChange={key => change({ place: key })} />
            <span className={muted}>Widzi tylko zespół ENVI.</span>
            {waiting && <span role="status" className="tw-text-ps-sm tw-font-ps-semibold">{recording ? `Nagrywam ${clock(recorder.seconds)} z ${clock(MAX_SECONDS)}` : "Zamieniam nagranie na tekst…"}</span>}
        </div>
        {message && <p role="alert" className="panel-warn tw-mt-ps-8">{message}
            {recorder.state === "failed" && <> <button type="button" className={link} onClick={recorder.retry}>Wyślij nagranie ponownie</button> <button type="button" className={link} onClick={recorder.discard}>Porzuć nagranie</button></>}</p>}
    </form>;
}

const LONG = 280;
function NoteRow({ note, project, options, place }: { note: Note; project: string; options: PlaceOption[]; place: PlaceKey }) {
    // Poprawka jest szkicem jak nowa notatka, więc przeżywa zamknięcie panelu.
    const { draft, change, clear } = useDraft(`edit|${note.id}`, placeOf(note));
    const [removing, setRemoving] = useState(false);
    const [open, setOpen] = useState(false);
    const { error, save } = useSave(notesChanged);
    const busy = !!draft.saving;
    const mode = draft.version ? "edit" : removing ? "remove" : undefined;
    const mine = note.personId === MainSetup.currentUser?.enviId;
    const long = note.body.length > LONG || note.body.split("\n").length > 4;
    const where = note.topicTitle ? `Sprawa · ${note.topicTitle}` : note.contractName ? `Umowa · ${note.contractName}` : `Projekt · ${note.projectOurId}`;
    const places = options.some(option => option.key === placeOf(note)) ? options : [{ key: placeOf(note), label: where }, ...options];

    async function run(action: () => Promise<unknown>) {
        change({ saving: true });
        if (await save(action)) { clear(); notesChanged(); } else change({ saving: false });
    }
    return <li className="tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-py-ps-8 last:tw-border-b-0">
        <div className="tw-flex tw-flex-wrap tw-items-baseline tw-gap-x-ps-8">
            <b className="tw-text-ps-sm">{note.personName}</b>
            <span className={muted}>{formatStamp(note.createdAt)}{note.isByAgent && " · przez agenta"}{isTidying(note) && <span role="status"> · porządkuję zapis…</span>}</span>
            {mine && !mode && <span className="push tw-flex tw-gap-ps-10 tw-text-ps-sm">
                <button type="button" className={link} onClick={() => change({ text: note.body, place: placeOf(note), version: note.version })}>Popraw</button>
                <button type="button" className={link} onClick={() => setRemoving(true)}>Usuń</button></span>}
        </div>
        {mode === "edit" ? <form aria-label="Popraw notatkę" className="tw-mt-ps-4" onSubmit={event => { event.preventDefault(); void run(() => notesApi.update(note.id, project, { ...draft, version: error?.current?.version ?? draft.version })); }}>
            <textarea className="form-control" aria-label="Treść notatki" autoFocus rows={Math.min(12, Math.max(3, Math.ceil(draft.text.length / 80)))} maxLength={10000} value={draft.text} disabled={busy} onChange={event => change({ text: event.target.value })} />
            <div className="tw-mt-ps-4 tw-flex tw-flex-wrap tw-items-center tw-gap-ps-8"><PlaceSelect value={draft.place} options={places} disabled={busy} onChange={key => change({ place: key })} />
                <span className="push" /><button type="button" className={button.plain} disabled={busy} onClick={clear}>Anuluj</button>
                <button type="submit" className={button.primary} disabled={busy || (!draft.text.trim() && !note.photoIds.length)}>{busy ? "Zapisuję…" : "Zapisz"}</button></div>
        </form> : <>
            <p className={"tw-whitespace-pre-wrap" + (long && !open ? " tw-line-clamp-3" : "")}>{note.body}</p>
            {note.photoIds.length > 0 && <div className="tw-mt-ps-4 tw-flex tw-flex-wrap tw-gap-ps-8">{note.photoIds.map((id, index) => <a key={id} href={photoUrl(note, id)} target="_blank" rel="noreferrer">
                <img src={photoUrl(note, id)} alt={`Zdjęcie ${index + 1} do notatki`} loading="lazy" className="tw-h-[66px] tw-w-[88px] tw-rounded-ps-field tw-object-cover" /></a>)}</div>}
        </>}
        {mode === "remove" && <p role="alert" className="panel-warn tw-mt-ps-4">Usunąć notatkę na zawsze? <button type="button" className={link + " tw-text-ps-danger"} disabled={busy} onClick={() => void run(() => notesApi.remove(note.id))}>Usuń</button>{" "}
            <button type="button" className={link} disabled={busy} onClick={() => setRemoving(false)}>Zostaw</button></p>}
        {error && <p role="alert" className="panel-warn tw-mt-ps-4">{error.current ? "Ta notatka zmieniła się w międzyczasie. Twój tekst został, zapis zastąpi nowszą wersję." : error.message}</p>}
        {!mode && <p className={"tw-flex tw-gap-ps-8 " + muted}>{placeOf(note) !== place && <span>{where}</span>}
            {long && <button type="button" className={link + " tw-text-ps-sm"} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Zwiń" : "Rozwiń"}</button>}</p>}
    </li>;
}

/** Pole notatki i ostatnie wpisy miejsca razem ze wszystkim, co leży pod nim. `onAll` otwiera pełną listę gdzie indziej. */
export function Notes({ project, place, options, short, onAll }: { project: string; place: PlaceKey; options: PlaceOption[]; short?: number; onAll?: () => void }) {
    const [limit, setLimit] = useState(short ?? PAGE);
    const { data, error, reload } = useNotes(project, place, limit);
    if (error?.status === 403) return null;
    return <div>
        <Capture key={project + place} project={project} place={place} options={options} speech={data?.speech ?? false} />
        {error && <p role="alert" className="panel-warn tw-mt-ps-8">Nie udało się wczytać notatek. <button type="button" className={link} onClick={reload}>Ponów</button></p>}
        <ul aria-label="Notatki robocze" className="tw-mb-0 tw-list-none tw-p-0">{data?.notes.map(note => <NoteRow key={note.id} note={note} project={project} options={options} place={place} />)}</ul>
        {data && data.notes.length >= MAX_NOTES && data.total > MAX_NOTES ? <p className={"tw-mt-ps-8 " + muted}>Widać {MAX_NOTES} najnowszych notatek z {data.total}.</p>
            : data && data.total > data.notes.length && <button type="button" className={link + " tw-mt-ps-8 tw-text-ps-sm"} onClick={onAll ?? (() => setLimit(limit < PAGE ? PAGE : limit + PAGE))}>
            {limit < PAGE ? `Wszystkie notatki (${data.total})` : `Pokaż starsze (${data.total - data.notes.length})`}</button>}
    </div>;
}
