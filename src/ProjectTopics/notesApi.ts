import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { json } from "../Correspondence/correspondenceApi";
import MainSetup from "../React/MainSetupReact";
import ToolsFetch from "../React/Tools/ToolsFetch";
import { useRead } from "./useBoard";

/** Kształt odpowiedzi serwera: PS-nodeJS/src/topics/NoteRepository.ts. */
export type Note = {
    id: number; projectOurId: string; contractId: number | null; topicId: number | null; contractName: string | null; topicTitle: string | null;
    personId: number; personName: string; isByAgent: boolean; body: string; tidyState: "PENDING" | "TIDIED" | "KEPT";
    version: number; createdAt: string; updatedAt: string; photoIds: number[];
};
type NotePage = { notes: Note[]; total: number; speech: boolean };
/** Miejsce notatki: „p” = projekt, „c12” = umowa, „t3” = sprawa. */
export type PlaceKey = string;
export type PlaceOption = { key: PlaceKey; label: string };

const url = (path: string) => `${MainSetup.serverUrl}v2/notes${path}`;
const send = <T,>(path: string, init: RequestInit): Promise<T> => ToolsFetch.fetchJsonWithSafeError(url(path), { ...init, cache: "no-store" });
const target = (project: string, place: PlaceKey) => place[0] === "c" ? { contractId: Number(place.slice(1)) } : place[0] === "t" ? { topicId: Number(place.slice(1)) } : { project };
export const placeOf = (note: Note): PlaceKey => note.topicId ? "t" + note.topicId : note.contractId ? "c" + note.contractId : "p";
export const photoUrl = (note: Note, photoId: number) => url(`/${note.id}/photos/${photoId}`);

export const notesApi = {
    list: (project: string, place: PlaceKey, limit: number, signal?: AbortSignal) =>
        send<NotePage>("?" + new URLSearchParams({ ...Object.fromEntries(Object.entries(target(project, place)).map(([key, value]) => [key, String(value)])), limit: String(limit) }), { ...json("GET"), signal }),
    create: (project: string, { place, text, photos }: Draft, requestId: string) =>
        send<Note>("", json("POST", { ...target(project, place), body: text, ...(photos.length && { photos: photos.map(photo => photo.split(",")[1]) }), requestId })),
    update: (id: number, project: string, { place, text, version }: Draft) => send<Note>("/" + id, json("PUT", { ...target(project, place), body: text.trim(), version })),
    remove: (id: number) => send<{ id: number }>("/" + id, json("DELETE")),
    transcribe: (audio: Blob) => send<{ text: string }>("/transcription", { method: "POST", credentials: "include", headers: { "Content-Type": audio.type }, body: audio }),
};

/* --- Wspólny odczyt: notatka zapisana w sprawie pojawia się też na liście projektu. --- */
const watchers = new Set<() => void>();
export const notesChanged = () => watchers.forEach(reload => reload());
const FRESH = 60_000;
/** Najwięcej, ile serwer oddaje naraz (MAX_PAGE w NoteController). */
export const MAX_NOTES = 2000;
export const isTidying = (note: Note) => note.tidyState === "PENDING" && Date.now() - Date.parse(note.updatedAt) < FRESH;

export function useNotes(project: string, place: PlaceKey, limit: number) {
    const read = useRead<NotePage>(`${project}|${place}`, signal => notesApi.list(project, place, limit, signal));
    const reload = useRef(read.reload);
    reload.current = read.reload;
    useEffect(() => {
        const watcher = () => reload.current();
        watchers.add(watcher);
        return () => { watchers.delete(watcher); };
    }, []);
    // Więcej notatek doczytujemy na tej samej liście, bez czyszczenia ekranu.
    const loaded = useRef(limit);
    useEffect(() => { if (loaded.current !== limit) { loaded.current = limit; reload.current(); } }, [limit]);
    const { data, error } = read;
    useEffect(() => {
        if (error?.status === 403 || !data?.notes.some(note => note.tidyState === "PENDING")) return;
        // Po awarii modelu serwer ponawia sam, przez godzinę; wtedy i po błędzie sieci wystarczy zaglądać rzadko.
        const timer = setTimeout(() => reload.current(), !error && data.notes.some(isTidying) ? 3000 : FRESH);
        return () => clearTimeout(timer);
    }, [data, error]);
    return read;
}

/* --- Szkic: żyje poza komponentem, więc przeżywa zamknięcie panelu; tekst także zamknięcie strony. --- */
export type Draft = {
    place: PlaceKey; text: string; photos: string[];
    /** Poprawiana wersja istniejącej notatki; brak = nowa notatka. */
    version?: number;
    /** Zapis trwa, także gdy panel zamknięto i otwarto ponownie. */
    saving?: boolean;
};
const drafts = new Map<string, Draft>();
const listeners = new Set<() => void>();
const storageKey = (key: string) => `ps-note|${MainSetup.currentUser?.enviId}|${key}`;

function readDraft(key: string, place: PlaceKey): Draft {
    let draft = drafts.get(storageKey(key));
    if (!draft) {
        let stored: Partial<Draft> = {};
        try { stored = JSON.parse(localStorage.getItem(storageKey(key)) ?? "{}"); } catch { /* Bez pamięci przeglądarki szkic żyje do końca wizyty. */ }
        draft = { place: stored.place || place, text: stored.text || "", photos: [], version: stored.version };
        drafts.set(storageKey(key), draft);
    }
    return draft;
}
function writeDraft(key: string, next: Draft) {
    drafts.set(storageKey(key), next);
    try {
        // shortcut: zdjęcia nie mieszczą się w pamięci przeglądarki; przenieść do IndexedDB, gdy ktoś straci je przez odświeżenie strony.
        if (next.text) localStorage.setItem(storageKey(key), JSON.stringify({ place: next.place, text: next.text, version: next.version }));
        else localStorage.removeItem(storageKey(key));
    } catch { /* jw. */ }
    listeners.forEach(listener => listener());
}
export function useDraft(key: string, place: PlaceKey) {
    const draft = useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => readDraft(key, place));
    return {
        draft,
        change: (next: Partial<Draft>) => writeDraft(key, { ...readDraft(key, place), ...next }),
        append: (text: string) => { const now = readDraft(key, place); writeDraft(key, { ...now, text: [now.text.trimEnd(), text].filter(Boolean).join("\n") }); },
        clear: () => writeDraft(key, { place, text: "", photos: [] }),
        /** Zapisany tekst znika; to, co w trakcie zapisu dopisało dyktowanie, zostaje. */
        saved: (sent: string) => { const { text } = readDraft(key, place); writeDraft(key, { place, text: text.startsWith(sent.trimEnd()) ? text.slice(sent.trimEnd().length).trim() : text, photos: [] }); },
    };
}

/* --- Zdjęcie --- */
const MAX_SIDE = 1600;
export async function shrinkPhoto(file: File): Promise<string> {
    const image = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return canvas.toDataURL("image/jpeg", 0.8);
}

/* --- Nagranie --- */
export const MAX_SECONDS = 300;
export const canRecord = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
type Recording = { state: "idle" | "recording" | "sending" | "failed"; seconds: number; message?: string };

/** Nagranie jest w pamięci karty tylko do chwili, gdy wróci tekst; po błędzie sieci można je wysłać jeszcze raz. */
export function useRecorder(onText: (text: string) => void) {
    const [status, setStatus] = useState<Recording>({ state: "idle", seconds: 0 });
    const recorder = useRef<MediaRecorder>();
    const audio = useRef<Blob>();
    const alive = useRef(false);
    const asking = useRef(false);
    const deliver = useRef(onText);
    deliver.current = onText;
    // Zamknięcie panelu kończy nagranie, a tekst i tak trafia do szkicu.
    useEffect(() => {
        alive.current = true;
        return () => { alive.current = false; if (recorder.current?.state === "recording") recorder.current.stop(); };
    }, []);

    async function upload() {
        setStatus(now => ({ state: "sending", seconds: now.seconds }));
        try {
            const { text } = await notesApi.transcribe(audio.current!);
            audio.current = undefined;
            if (text) deliver.current(text);
            setStatus({ state: "idle", seconds: 0, message: text ? undefined : "W nagraniu nie słychać mowy." });
        } catch (error) {
            setStatus(now => ({ state: "failed", seconds: now.seconds, message: (error as Error).message }));
        }
    }
    async function start() {
        if (asking.current) return;
        asking.current = true;
        let stream: MediaStream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch {
            return setStatus({ state: "idle", seconds: 0, message: "Przeglądarka nie dała dostępu do mikrofonu. Zezwól na mikrofon w ustawieniach strony." });
        } finally {
            asking.current = false;
        }
        // Zgoda przyszła po zamknięciu panelu: nikt nie widzi, że mikrofon działa.
        if (!alive.current) return stream.getTracks().forEach(track => track.stop());
        const current = new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });
        const parts: Blob[] = [];
        const began = Date.now();
        const timer = setInterval(() => {
            const seconds = Math.floor((Date.now() - began) / 1000);
            if (seconds >= MAX_SECONDS && current.state === "recording") current.stop();
            else setStatus({ state: "recording", seconds });
        }, 500);
        current.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
        current.onstop = () => {
            clearInterval(timer);
            stream.getTracks().forEach(track => track.stop());
            audio.current = new Blob(parts, { type: current.mimeType || "audio/webm" });
            void upload();
        };
        recorder.current = current;
        current.start();
        setStatus({ state: "recording", seconds: 0 });
    }
    return {
        ...status, start: () => void start(), stop: () => recorder.current?.stop(), retry: () => void upload(),
        discard: () => { audio.current = undefined; setStatus({ state: "idle", seconds: 0 }); },
    };
}
