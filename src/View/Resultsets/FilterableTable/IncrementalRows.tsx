import React, { useLayoutEffect, useRef, useState } from "react";

export type IncrementalOptions<T> = {
    prepare: (rows: T[]) => void;
    searchPending: boolean;
    resultNumber: number;
};

const FIRST_SCREEN = 30;
const BATCH = 20;

export function IncrementalRows<T>({
    id, rows, prepare, searchPending, resultNumber, renderRow,
}: IncrementalOptions<T> & {
    id: string;
    rows: T[];
    renderRow: (row: T, index: number) => React.ReactElement;
}) {
    // Tylko nowe wyszukanie zaczyna od początku. Edycja i wybór zachowują zamontowane wiersze.
    const [progress, setProgress] = useState({ resultNumber, count: FIRST_SCREEN });
    if (progress.resultNumber !== resultNumber) setProgress({ resultNumber, count: FIRST_SCREEN });
    const complete = progress.count >= rows.length;
    const firstMark = useRef(-1);
    const lastMark = useRef(-1);

    useLayoutEffect(() => prepare(rows), [prepare, rows]);
    useLayoutEffect(() => {
        if (!rows.length || searchPending) return;
        if (firstMark.current !== resultNumber) {
            firstMark.current = resultNumber;
            performance.mark?.(id + ":firstScreenReady");
        }
        if (complete) {
            if (lastMark.current !== resultNumber) {
                lastMark.current = resultNumber;
                performance.mark?.(id + ":allRowsMounted");
            }
            return;
        }
        // Po klatce oddajemy przeglądarce także możliwość obsługi wejścia.
        let timer: number | undefined;
        const frame = requestAnimationFrame(() => {
            timer = window.setTimeout(() => setProgress({ resultNumber, count: progress.count + BATCH }), 0);
        });
        return () => {
            cancelAnimationFrame(frame);
            window.clearTimeout(timer);
        };
    }, [id, resultNumber, progress.count, rows.length, complete, searchPending]);

    return <>{rows.slice(0, progress.count).map(renderRow)}</>;
}
