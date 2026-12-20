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
    id, rows, prepare, searchPending, resultNumber, renderRow, rowKey, activeRowId, className,
}: IncrementalOptions<T> & {
    id: string;
    rowKey?: (row: T) => string;
    activeRowId: number | string;
    className: string;
    rows: T[];
    renderRow: (row: T, index: number) => React.ReactElement;
}) {
    // Tylko nowe wyszukanie zaczyna od początku. Edycja i wybór zachowują zamontowane wiersze.
    const navigation = useNavigationType();
    const list = useRef<HTMLDivElement>(null);
    const [restoreIndex] = useState(() => navigation === "POP" && activeRowId
        ? rows.findIndex(row => (rowKey?.(row) ?? row.id) === activeRowId) : -1);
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
        // Domyślne płynne przewijanie Bootstrapa przy długiej liście zostawia fokus poza ekranem.
        target.scrollIntoView?.({ block: "center", behavior: "instant" });
    }, [restoreIndex]);

    useLayoutEffect(() => {
        if (complete) return;
        function finishMounting() {
            flushSync(() => setProgress({ resultNumber, count: rows.length }));
        }
        // Tab może wejść z filtra. Przeglądarka wybierze cel już z pełnej listy.
        function onKeyDown(event: KeyboardEvent) {
            if (event.key === "Tab") finishMounting();
        }
        window.addEventListener("beforeprint", finishMounting);
        document.addEventListener("keydown", onKeyDown, true);
        return () => {
            window.removeEventListener("beforeprint", finishMounting);
            document.removeEventListener("keydown", onKeyDown, true);
        };
    }, [complete, resultNumber, rows.length]);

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
            {searchPending ? "Wyszukiwanie…" : (rows.length > 0 || resultNumber > 0) &&
                `${complete ? "Lista gotowa" : "Uzupełnianie listy"}. Liczba wyników: ${rows.length}.`}
        </span>
        <div ref={list} className={className}>
            {rows.slice(0, progress.count).map(renderRow)}
        </div>
    </>;
}
