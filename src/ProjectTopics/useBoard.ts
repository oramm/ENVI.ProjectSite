import { useEffect, useRef, useState } from "react";
import { Board, TopicDetails, topicsApi } from "./topicsApi";

type HttpError = Error & { status?: number };

/** Odczyt z ochroną przed spóźnioną odpowiedzią: nowy klucz albo ponowny odczyt przerywa poprzedni. */
export function useRead<T>(key: string | undefined, read: (signal: AbortSignal) => Promise<T>) {
    const [result, setResult] = useState<{ key: string; data: T }>();
    const [error, setError] = useState<{ key: string; status?: number; message: string }>();
    const [turn, setTurn] = useState(0);
    const latest = useRef(read);
    latest.current = read;
    useEffect(() => {
        if (!key) return;
        const controller = new AbortController();
        latest.current(controller.signal).then(data => {
            if (controller.signal.aborted) return;
            setResult({ key, data });
            setError(undefined);
        }, (e: HttpError) => { if (!controller.signal.aborted) setError({ key, status: e.status, message: e.message }); });
        return () => controller.abort();
    }, [key, turn]);
    return {
        // Poprzednie dane tego samego klucza zostają na ekranie w trakcie odświeżania.
        data: result?.key === key ? result?.data : undefined,
        error: error?.key === key ? error : undefined,
        reload: () => setTurn(n => n + 1),
    };
}

export function useBoard(projects: string[], allClosed: boolean) {
    const key = projects.length ? projects.join(",") : undefined;
    // Starsze zamknięte doczytujemy na tej samej tablicy, więc zmiana `allClosed` nie czyści ekranu.
    const read = useRead<Board>(key, signal => topicsApi.board(projects, allClosed, signal));
    const first = useRef(true);
    useEffect(() => {
        if (!first.current && allClosed) read.reload();
        first.current = false;
    }, [allClosed]);
    return read;
}
export const useTopic = (id: number | undefined) =>
    useRead<TopicDetails>(id ? String(id) : undefined, signal => topicsApi.details(id!, signal));
