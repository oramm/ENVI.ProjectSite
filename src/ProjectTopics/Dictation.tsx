import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faMicrophone, faStop } from "@fortawesome/free-solid-svg-icons";
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { appendDraft, Note, notesApi, notesChanged, noteTidied, PlaceKey, PlaceOption, useNotes } from "./notesApi";
import type { Board } from "./topicsApi";
import { button, link, muted } from "./ui";
import "./Dictation.css";

const MAX_SECONDS = 300;
const HIDE_AFTER = 15_000;
const CHECK_EVERY = 1500, CHECKS = 40;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const canRecord = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

/* --- Głośność z mikrofonu --- */
type Meter = { level: () => number | undefined; close: () => void };
/** Bez pomiaru (np. wstrzymany dźwięk na iPhonie) nagranie działa dalej, tylko fala stoi. */
function measure(stream: MediaStream): Meter {
    try {
        const audio = new AudioContext(), analyser = audio.createAnalyser(), wave = new Uint8Array(analyser.fftSize);
        audio.createMediaStreamSource(stream).connect(analyser);
        audio.resume().catch(() => undefined);
        return {
            level: () => {
                if (audio.state !== "running") return undefined;
                analyser.getByteTimeDomainData(wave);
                return wave.reduce((top, value) => Math.max(top, Math.abs(value - 128)), 0) / 128;
            },
            close: () => { audio.close().catch(() => undefined); },
        };
    } catch {
        return { level: () => undefined, close: () => undefined };
    }
}

/* --- Jedna notatka głosowa: od zgody na mikrofon do uporządkowanego tekstu --- */
type State = "asking" | "listening" | "transcribing" | "saving" | "tidying" | "done" | "denied" | "empty" | "failed" | "unsaved";
type Job = {
    id: string; project: string; place: PlaceKey; label: string; state: State; requestId: string;
    began: number; meter?: Meter; audio?: Blob; text?: string; note?: Note; message?: string;
    /** Serwer mógł już zapisać notatkę, więc ponowienie musi wysłać dokładnie to samo. */
    locked?: boolean;
};
/** W tych stanach nagranie albo tekst istnieje tylko w tej karcie przeglądarki. */
const isBusy = (job?: Job) => !!job && !["tidying", "done", "denied", "empty"].includes(job.state);

function useJob() {
    const [job, show] = useState<Job>();
    // Kroki trwają dłużej niż jedno narysowanie ekranu, więc czytają stan stąd.
    const now = useRef<Job>();
    const left = useRef(false);
    const recorder = useRef<MediaRecorder>();
    const set = (next?: Job) => { now.current = next; show(next); };
    const patch = (id: string, next: Partial<Job>) => { if (now.current?.id === id) set({ ...now.current, ...next }); };
    // Wyjście z ekranu kończy nagranie; tekst czeka wtedy w polu notatki swojego miejsca.
    // shortcut: nagranie, którego nie udało się zamienić na tekst, wtedy przepada; trzymać je w IndexedDB, gdy komuś się to zdarzy.
    useEffect(() => {
        left.current = false;
        return () => { left.current = true; if (recorder.current?.state === "recording") recorder.current.stop(); if (now.current?.state === "unsaved") keep(); };
    }, []);
    const busy = isBusy(job);
    useEffect(() => {
        if (!busy) return;
        const stay = (event: BeforeUnloadEvent) => event.preventDefault();
        window.addEventListener("beforeunload", stay);
        return () => window.removeEventListener("beforeunload", stay);
    }, [busy]);

    async function start(project: string, place: PlaceKey, label: string) {
        if (isBusy(now.current)) return;
        const id = crypto.randomUUID();
        set({ id, requestId: id, project, place, label, state: "asking", began: Date.now() });
        let stream: MediaStream | undefined;
        try {
            const input = stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const release = () => input.getTracks().forEach(track => track.stop());
            // Zgoda przyszła po rezygnacji albo po wyjściu z ekranu: nikt nie widzi, że mikrofon działa.
            if (now.current?.id !== id || left.current) return release();
            const current = new MediaRecorder(input, { audioBitsPerSecond: 32_000 });
            const parts: Blob[] = [], meter = measure(input);
            const limit = setTimeout(() => { if (current.state === "recording") current.stop(); }, MAX_SECONDS * 1000);
            current.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
            current.onstop = () => {
                clearTimeout(limit);
                release();
                meter.close();
                if (now.current?.id !== id) return;
                patch(id, { audio: new Blob(parts, { type: current.mimeType || "audio/webm" }), meter: undefined });
                void transcribe(id, left.current);
            };
            current.start();
            recorder.current = current;
            patch(id, { state: "listening", began: Date.now(), meter });
        } catch (error) {
            stream?.getTracks().forEach(track => track.stop());
            patch(id, { state: "denied", message: (error as Error).name === "NotFoundError" ? "Na tym urządzeniu nie ma mikrofonu." : "Przeglądarka nie dała dostępu do mikrofonu. Zezwól na mikrofon w ustawieniach strony." });
        }
    }
    /** `unfinished`: osoba wyszła z ekranu, zanim skończyła mówić, więc sama zdecyduje, czy to zapisać. */
    async function transcribe(id: string, unfinished = false) {
        patch(id, { state: "transcribing", message: undefined });
        let text: string;
        try {
            ({ text } = await notesApi.transcribe(now.current!.audio!));
        } catch (error) {
            return patch(id, { state: "failed", message: (error as Error).message });
        }
        if (!text) return patch(id, { state: "empty", audio: undefined });
        patch(id, { text, audio: undefined });
        if (unfinished) return keep();
        await store(id);
    }
    /** Oddaje tekst do pola notatki w tym samym miejscu. */
    function keep() {
        const { project, place, text } = now.current!;
        appendDraft(`${project}|${place}`, place, text!);
        set(undefined);
    }
    async function store(id: string) {
        patch(id, { state: "saving", message: undefined });
        const { project, place, text, requestId } = now.current!;
        let note: Note;
        try {
            note = await notesApi.create(project, { place, text: text!, photos: [] }, requestId);
        } catch (error) {
            if (left.current) return keep();
            const { status, message } = error as Error & { status?: number };
            const refused = !!status && status < 500;
            return patch(id, { state: "unsaved", locked: !refused, message: refused ? message : "Nie ma potwierdzenia z serwera. Ponów, a notatka nie zapisze się dwa razy.", ...(refused && { requestId: crypto.randomUUID() }) });
        }
        patch(id, { state: "tidying", note });
        notesChanged();
        if (note.tidyState === "PENDING") {
            for (let check = 0; check < CHECKS && note.tidyState === "PENDING" && now.current?.id === id && !left.current; check++) {
                await new Promise(resolve => setTimeout(resolve, CHECK_EVERY));
                const page = await notesApi.list(project, place, 20).catch(() => undefined);
                note = page?.notes.find(item => item.id === note.id) ?? note;
            }
            noteTidied();
        }
        patch(id, { state: "done", note });
    }
    return {
        job, start: (project: string, place: PlaceKey, label: string) => void start(project, place, label),
        stop: () => { if (recorder.current?.state === "recording") recorder.current.stop(); },
        /** Zamyka pasek; trwające nagranie znika bez wysłania. */
        close: () => { set(undefined); if (recorder.current?.state === "recording") recorder.current.stop(); },
        move: (place: PlaceKey, label: string) => patch(now.current!.id, { place, label }),
        resend: () => void transcribe(now.current!.id), save: () => void store(now.current!.id), keep,
    };
}

/* --- Wspólne dla całego ekranu: jedno nagranie naraz --- */
type Dictation = Partial<Pick<ReturnType<typeof useJob>, "job" | "start" | "stop">> & {
    /** Serwer umie zamienić głos na tekst. */
    speech: boolean;
    /** Liczba notatek projektu; brak = jeszcze nie wiadomo albo osoba ich nie widzi. */
    total?: number; places: (project: string) => PlaceOption[];
};
const DictationContext = createContext<Dictation>({ speech: false, places: () => [] });
export const useDictation = () => useContext(DictationContext);

export function DictationProvider({ project, board, onShow, children }: React.PropsWithChildren<{ project: string; board?: Board; onShow: (project: string, place: PlaceKey) => void }>) {
    const { job, ...actions } = useJob();
    const { data, error } = useNotes(project, "p", 1);
    const speech = !!data?.speech && canRecord(), total = error?.status === 403 ? undefined : data?.total;
    const value = useMemo<Dictation>(() => {
        const projectOf = new Map(board?.contracts.map(contract => [contract.id, contract.projectOurId]));
        return { job, speech, total, start: actions.start, stop: actions.stop, places: ourId => [{ key: "p", label: "Cały projekt" },
            ...(board?.topics ?? []).filter(topic => projectOf.get(topic.contractId) === ourId).map(topic => ({ key: "t" + topic.id, label: `Temat: ${topic.title}` }))] };
    }, [job, speech, total, board]);
    return <DictationContext.Provider value={value}>
        {children}
        <p aria-live="polite" className="tw-sr-only">{job && TITLES[job.state]}</p>
        {job && <Dock key={job.id} job={job} actions={actions} places={value.places(job.project)} onShow={onShow} />}
    </DictationContext.Provider>;
}

export function MicButton({ project, place, label, wide }: { project: string; place: PlaceKey; label: string; wide?: boolean }) {
    const { speech, job, start, stop } = useDictation();
    if (!speech) return null;
    const on = isRecording(job, project, place), blocked = !on && isBusy(job);
    const name = on ? "Zakończ nagranie" : "Dyktuj notatkę";
    // Zablokowany przycisk zostaje w kolejności klawisza Tab, więc fokus nie ginie po zakończeniu nagrania.
    return <button type="button" aria-label={on || wide ? name : `${name}: ${label}`} title={blocked ? "Najpierw dokończ poprzednią notatkę głosową" : name} aria-disabled={blocked || undefined}
        onClick={() => { if (on) stop!(); else if (!blocked) start!(project, place, label); }}
        className={"tw-inline-flex tw-shrink-0 tw-items-center tw-justify-center tw-gap-ps-8 tw-border tw-border-solid tw-font-ps-semibold tw-h-[36px] max-[639.98px]:tw-h-[44px] "
            + (wide ? "tw-rounded-[22px] tw-px-ps-16 " : "tw-w-[36px] tw-rounded-full max-[639.98px]:tw-w-[44px] ")
            + (on ? "dictation-on tw-border-ps-danger tw-bg-ps-danger tw-text-ps-on-primary" : "tw-border-ps-border-strong tw-bg-ps-primary-subtle tw-text-ps-link " + (blocked ? "tw-cursor-default tw-opacity-50" : "hover:tw-bg-ps-primary hover:tw-text-ps-on-primary"))}>
        <FontAwesomeIcon icon={on ? faStop : faMicrophone} />{wide && name}</button>;
}
export const isRecording = (job: Job | undefined, project: string, place: PlaceKey) => job?.state === "listening" && job.project === project && job.place === place;

/* --- Pasek na dole ekranu --- */
const TITLES: Record<State, string> = {
    asking: "Włączam mikrofon…", listening: "Słucham", transcribing: "Zamieniam głos na tekst…", saving: "Zapisuję notatkę…", tidying: "Zapisane. Porządkuję zapis…", done: "Notatka gotowa",
    denied: "Mikrofon nie działa", empty: "W nagraniu nie słychać mowy", failed: "Nie udało się zamienić głosu na tekst", unsaved: "Notatka nie jest jeszcze zapisana",
};
const STEPS = ["Słucham", "Zamieniam na tekst", "Porządkuję zapis"];
const STEP_OF: Partial<Record<State, number>> = { asking: 0, listening: 0, transcribing: 1, saving: 1, tidying: 2 };
const BARS = Array.from({ length: 36 }, (_, index) => index);
const QUIET = 0.02, QUIET_AFTER = 4000;

/** Fala rośnie od prawdziwego głosu, więc widać, że mikrofon naprawdę słyszy. */
function Voice({ meter, began }: { meter: Meter; began: number }) {
    const wave = useRef<HTMLDivElement>(null);
    const [silent, setSilent] = useState(false);
    const [seconds, setSeconds] = useState(0);
    useEffect(() => {
        const bars = [...wave.current!.children] as HTMLElement[], levels = bars.map(() => 0);
        const every = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 500 : 80;
        let quiet = 0;
        const timer = setInterval(() => {
            setSeconds(Math.min(MAX_SECONDS, Math.floor((Date.now() - began) / 1000)));
            const level = meter.level();
            if (level === undefined) return;
            levels.shift();
            levels.push(level);
            // Pierwiastek podnosi cichą mowę, żeby fala nie leżała płasko.
            bars.forEach((bar, index) => { bar.style.height = `${4 + Math.min(1, Math.sqrt(levels[index]) * 1.3) * 32}px`; });
            quiet = level < QUIET ? quiet + every : 0;
            setSilent(quiet >= QUIET_AFTER);
        }, every);
        return () => clearInterval(timer);
    }, [meter, began]);
    return <>
        <div ref={wave} className="dictation-wave" aria-hidden="true">{BARS.map(bar => <i key={bar} />)}</div>
        <span className="tw-tabular-nums">{clock(seconds)} <span className={muted}>z {clock(MAX_SECONDS)}</span></span>
        {silent && <p role="alert" className="tw-order-last tw-basis-full tw-text-ps-sm tw-text-ps-danger">Nie słyszę Cię. Sprawdź, czy mikrofon nie jest wyciszony.</p>}
    </>;
}

function Dock({ job, actions, places, onShow }: { job: Job; actions: Omit<ReturnType<typeof useJob>, "job">; places: PlaceOption[]; onShow: (project: string, place: PlaceKey) => void }) {
    const { state, note } = job;
    const root = useRef<HTMLDivElement>(null);
    const [held, setHeld] = useState(false);
    const [removing, setRemoving] = useState<"ask" | "busy" | "failed">();
    const step = STEP_OF[state];
    // Kliknięty przycisk znika razem ze stanem; fokus zostaje wtedy na pasku.
    useEffect(() => { if (!document.activeElement || document.activeElement === document.body) root.current?.focus({ preventScroll: true }); }, [state]);
    useEffect(() => {
        if (state !== "done" || held || removing) return;
        const timer = setTimeout(actions.close, HIDE_AFTER);
        return () => clearTimeout(timer);
    }, [state, held, removing]);
    const options = places.some(option => option.key === job.place) ? places : [{ key: job.place, label: job.label }, ...places];
    const where = options.find(option => option.key === job.place)!.label;
    async function remove() {
        setRemoving("busy");
        try {
            await notesApi.remove(note!.id);
            notesChanged();
            actions.close();
        } catch {
            setRemoving("failed");
        }
    }
    const act = (label: string, onClick: () => void, look = link) => <button type="button" className={look} onClick={onClick}>{label}</button>;
    return <div ref={root} role="region" aria-label="Dyktowanie notatki" tabIndex={-1} className="dictation" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}
        onFocus={event => { if (event.target !== event.currentTarget) setHeld(true); }} onBlur={() => setHeld(false)}>
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-x-ps-12 tw-gap-y-ps-8">
            {state === "listening" && <span className="dictation-dot" aria-hidden="true" />}
            <b className={"tw-font-ps-semibold " + (state === "done" ? "tw-text-ps-success-fg" : "")}>{state === "done" && "✓ "}{TITLES[state]}</b>
            {state === "listening" && <Voice meter={job.meter!} began={job.began} />}
            {["transcribing", "saving", "tidying"].includes(state) && <div className="dictation-wave work" aria-hidden="true">{BARS.map(bar => <i key={bar} style={{ animationDelay: `${bar * 45}ms` }} />)}</div>}
            {state === "done" && <span className={muted}>{where}</span>}
            {state === "asking" && <><span className="push" />{act("Porzuć", actions.close)}</>}
            {state === "listening" && <>{act("Porzuć", actions.close)}{act("Gotowe", actions.stop, button.primary)}</>}
        </div>
        {state === "asking" && <p className={muted}>Jeśli przeglądarka zapyta o mikrofon, zezwól.</p>}
        {(state === "listening" || (state === "unsaved" && !job.locked)) && <label className={"tw-flex tw-items-center tw-gap-ps-4 " + muted}>Notatka do:
            <select aria-label="Miejsce notatki" value={job.place} onChange={event => actions.move(event.target.value, options.find(option => option.key === event.target.value)!.label)}
                className="tw-min-w-0 tw-max-w-[340px] tw-flex-1 tw-truncate tw-border-0 tw-bg-transparent tw-font-ps-semibold tw-text-ps-link">{options.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select></label>}
        {(state === "transcribing" || state === "saving") && <p className={muted}>Możesz już pracować dalej. Notatka sama trafi do: <b>{where}</b></p>}
        {(job.message || state === "empty") && <p role="alert">{job.message ?? "Sprawdź mikrofon i spróbuj jeszcze raz."}</p>}
        {(note?.body || job.text) && ["unsaved", "tidying", "done"].includes(state) && <p className={"dictation-text" + (state === "tidying" ? " work" : "")}>{note?.body ?? job.text}</p>}
        {step !== undefined && <ol className="dictation-steps" aria-hidden="true">{STEPS.map((name, index) => <li key={name} className={index < step ? "past" : index === step ? "now" : ""}>{index < step && "✓ "}{name}</li>)}</ol>}
        {removing === "ask" || removing === "busy" ? <p role="alert">Usunąć notatkę na zawsze? <button type="button" className={link + " tw-text-ps-danger"} disabled={removing === "busy"} onClick={() => void remove()}>Usuń</button>{" "}
            <button type="button" className={link} disabled={removing === "busy"} onClick={() => setRemoving(undefined)}>Zostaw</button></p>
            : step === undefined && <div className="tw-flex tw-flex-wrap tw-gap-ps-16">
                {state === "done" && <>{act("Pokaż na liście", () => { onShow(job.project, job.place); actions.close(); })}{act("Usuń", () => setRemoving("ask"))}</>}
                {state === "failed" && <>{act("Wyślij ponownie", actions.resend, button.primary)}{act("Porzuć nagranie", actions.close)}</>}
                {state === "unsaved" && <>{act("Ponów zapis", actions.save, button.primary)}{act("Zostaw w polu notatki", actions.keep)}</>}
                {(state === "denied" || state === "empty") && act("Spróbuj ponownie", () => actions.start(job.project, job.place, job.label), button.primary)}
                {["done", "denied", "empty"].includes(state) && <><span className="push" />{act("Zamknij", actions.close)}</>}</div>}
        {removing === "failed" && <p role="alert" className="tw-text-ps-danger">Nie udało się usunąć notatki. Spróbuj ponownie.</p>}
    </div>;
}
