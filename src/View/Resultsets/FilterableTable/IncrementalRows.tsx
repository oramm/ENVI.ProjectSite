import React, { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useNavigationType } from "react-router-dom";

export type IncrementalOptions<T> = {
    prepare: (rows: T[]) => void;
    searchPending: boolean;
    resultNumber: number;
};

const FIRST_SCREEN = 30;
const BATCH = 20;

export function IncrementalRows<T extends { id: number }>({
    id, rows, prepare, searchPending, resultNumber, renderRow, activeRowId, className,
}: IncrementalOptions<T> & {
    id: string;
    activeRowId: number;
    className: string;
    rows: T[];
    renderRow: (row: T, index: number) => React.ReactElement;
}) {
    // Tylko nowe wyszukanie zaczyna od początku. Edycja i wybór zachowują zamontowane wiersze.
    const navigation = useNavigationType();
    const list = useRef<HTMLDivElement>(null);
    const [restoreIndex] = useState(() => navigation === "POP" && activeRowId
        ? rows.findIndex(row => row.id === activeRowId) : -1);
    const [progress, setProgress] = useState({
        resultNumber, count: Math.max(FIRST_SCREEN, restoreIndex + BATCH),
    });
    if (progress.resultNumber !== resultNumber) setProgress({ resultNumber, count: FIRST_SCREEN });
    const complete = progress.count >= rows.length;
    const firstMark = useRef(-1);
    const lastMark = useRef(-1);

    useLayoutEffect(() => {
        const target = list.current?.children[restoreIndex];
        if (!(target instanceof HTMLElement) || target === document.activeElement) return;
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
        target.scrollIntoView?.({ block: "center" });
    }, [restoreIndex]);

    useLayoutEffect(() => {
        if (complete) return;
        function beforePrint() {
            flushSync(() => setProgress({ resultNumber, count: rows.length }));
        }
        window.addEventListener("beforeprint", beforePrint);
        return () => window.removeEventListener("beforeprint", beforePrint);
    }, [complete, resultNumber, rows.length]);

    function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
        if (complete || searchPending || event.key !== "Tab" || event.shiftKey || event.defaultPrevented) return;
        // Portale modali również propagują zdarzenia przez React.
        if (!event.currentTarget.contains(event.target as Node)) return;
        // Ostatnia kontrolka nie musi być w ostatnim wierszu. Kolejność fokusu ustala przeglądarka.
        flushSync(() => setProgress({ resultNumber, count: progress.count + BATCH }));
    }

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

    return <>
        <span className="visually-hidden" role="status">
            {!complete && `Uzupełnianie listy. Liczba wyników: ${rows.length}.`}
        </span>
        <div ref={list} className={className} onKeyDown={onKeyDown}>
            {rows.slice(0, progress.count).map(renderRow)}
        </div>
    </>;
}
