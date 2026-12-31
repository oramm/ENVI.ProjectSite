import { useEffect, useRef, useSyncExternalStore } from "react";
import { json } from "../Correspondence/correspondenceApi";
import MainSetup from "../React/MainSetupReact";
import ToolsFetch from "../React/Tools/ToolsFetch";
import { useRead } from "./useBoard";

/** Kształt odpowiedzi serwera: PS-nodeJS/src/topics/NoteRepository.ts. */
export type Note = {
    id: number; projectOurId: string; contractId: number | null; topicId: number | null; contractName: string | null; topicTitle: string | null;
    personId: number; personName: string; isByAgent: boolean; fromInspector?: boolean; body: string; tidyState: "PENDING" | "TIDIED" | "KEPT";
    version: number; createdAt: string; updatedAt: string; photoIds: number[];
};
type NotePage = { notes: Note[]; total: number; speech: boolean };
/** Miejsce notatki: „p” = projekt, „c12” = umowa, „t3” = temat. */
export type PlaceKey = string;
export type PlaceOption = { key: PlaceKey; label: string };
/** Na liście projektu: "topics" = tylko notatki z tematów, "project" = tylko pozostałe. */
export type Only = "" | "project" | "topics";

const url = (path: string) => `${MainSetup.serverUrl}v2/notes${path}`;
const send = <T,>(path: string, init: RequestInit): Promise<T> => ToolsFetch.fetchJsonWithSafeError(url(path), { ...init, cache: "no-store" });
const target = (project: string, place: PlaceKey) => place[0] === "c" ? { contractId: Number(place.slice(1)) } : place[0] === "t" ? { topicId: Number(place.slice(1)) } : { project };
export const placeOf = (note: Note): PlaceKey => note.topicId ? "t" + note.topicId : note.contractId ? "c" + note.contractId : "p";
export const photoUrl = (note: Note, photoId: number) => url(`/${note.id}/photos/${photoId}`);

export const notesApi = {
    list: (project: string, place: PlaceKey, limit: number, only: Only = "", signal?: AbortSignal) =>
        send<NotePage>("?" + new URLSearchParams({ ...Object.fromEntries(Object.entries(target(project, place)).map(([key, value]) => [key, String(value)])), limit: String(limit), ...(only && { only }) }), { ...json("GET"), signal }),
    create: (project: string, { place, text, photos }: Pick<Draft, "place" | "text" | "photos">, requestId: string) =>
        send<Note>("", json("POST", { ...target(project, place), body: text, ...(photos.length && { photos: photos.map(photo => photo.split(",")[1]) }), requestId })),
    update: (id: number, project: string, { place, text, version }: Draft) => send<Note>("/" + id, json("PUT", { ...target(project, place), body: text.trim(), version })),
    remove: (id: number) => send<{ id: number }>("/" + id, json("DELETE")),
    transcribe: (audio: Blob) => send<{ text: string }>("/transcription", { method: "POST", credentials: "include", headers: { "Content-Type": audio.type }, body: audio }),
};

/* --- Wspólny odczyt: notatka zapisana w temacie pojawia się też na liście projektu. --- */
const watchers = new Set<(moved: boolean) => void>();
/** Notatka doszła, znikła albo zmieniła miejsce, więc zmieniają się też liczby na tablicy. */
export const notesChanged = () => watchers.forEach(watcher => watcher(true));
/** Zmieniła się tylko treść. */
export const noteTidied = () => watchers.forEach(watcher => watcher(false));
export function useNotesChanged(onChange: (moved: boolean) => void) {
    const latest = useRef(onChange);
    latest.current = onChange;
    useEffect(() => {
        const watcher = (moved: boolean) => latest.current(moved);
        watchers.add(watcher);
        return () => { watchers.delete(watcher); };
    }, []);
}
const FRESH = 60_000;
/** Najwięcej, ile serwer oddaje naraz (MAX_PAGE w NoteController). */
export const MAX_NOTES = 2000;
export const isTidying = (note: Note) => note.tidyState === "PENDING" && Date.now() - Date.parse(note.updatedAt) < FRESH;

export function useNotes(project: string, place: PlaceKey, limit: number, only: Only = "") {
    const read = useRead<NotePage>(project && `${project}|${place}|${only}`, signal => notesApi.list(project, place, limit, only, signal));
    const reload = useRef(read.reload);
    reload.current = read.reload;
    useNotesChanged(() => reload.current());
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
export function appendDraft(key: string, place: PlaceKey, text: string) {
    const now = readDraft(key, place);
    writeDraft(key, { ...now, text: [now.text.trimEnd(), text].filter(Boolean).join("\n") });
}
export function useDraft(key: string, place: PlaceKey) {
    const draft = useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => readDraft(key, place));
    return {
        draft,
        change: (next: Partial<Draft>) => writeDraft(key, { ...readDraft(key, place), ...next }),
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
