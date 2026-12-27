import React, { useLayoutEffect, useRef, useState } from "react";

/** Koniec strzałki: element z `data-anchor` równym `to`, a gdy go nie ma (umowa zwinięta), `or`. */
export type Target = { to: string; or?: string; label: string; dashed?: boolean };
type Line = { path: string; dashed?: boolean };
type Label = { text: string; x: number; y: number; width: number };

const GAP = 24;
const LANE = 17;
const COLOR = "var(--ps-relation)";

function route(wrap: HTMLElement, from: string, targets: Target[]) {
    const lines: Line[] = [];
    const labels: Label[] = [];
    const zero = wrap.getBoundingClientRect();
    const find = (key?: string) => key ? wrap.querySelector<HTMLElement>(`[data-anchor="${key}"]`) : null;
    const rect = (element: Element) => {
        const box = element.getBoundingClientRect();
        return { left: box.left - zero.left, right: box.right - zero.left, top: box.top - zero.top, bottom: box.bottom - zero.top, width: box.width };
    };
    const place = (card: Element) => {
        const grid = rect(card.closest("[data-grid]")!);
        const pitch = (grid.width + GAP) / 3;
        const column = Math.round((rect(card).left - grid.left) / pitch);
        // Przerwy między kolumnami: 0 (za pierwszą) i 1 (za drugą).
        return { column, lane: grid.top - LANE, gutter: (n: number) => grid.left + pitch * (n + 1) - GAP / 2 };
    };
    const source = find(from);
    const grid = source?.closest("[data-grid]");
    // W jednej kolumnie nie ma przerw na linie; powiązania zostają w panelu tematu.
    if (!source || !grid || getComputedStyle(grid).gridTemplateColumns.split(" ").length < 3) return { lines, labels };
    const card = rect(source);
    const start = place(source);
    const groups = new Map<HTMLElement, { labels: string[]; dashed: boolean }>();
    for (const target of targets) {
        const element = find(target.to) ?? find(target.or);
        if (!element) continue;
        const group = groups.get(element) ?? { labels: [], dashed: true };
        if (!group.labels.includes(target.label)) group.labels.push(target.label);
        group.dashed &&= !!target.dashed;
        groups.set(element, group);
    }
    const terms = wrap.querySelector("[data-terms]");
    let index = 0;
    for (const [element, { labels: names, dashed }] of groups) {
        const shift = (index % 4) * 5 - 7;
        const exit = Math.min(card.top + 34 + index * 13, card.bottom - 8);
        index++;
        const end = rect(element);
        const text = names.join(", ");
        const isCard = !!element.closest("[data-grid]");
        if (terms?.contains(element)) {
            const list = rect(terms);
            const middle = (end.top + end.bottom) / 2;
            const y = Math.max(list.top + 56, Math.min(middle, list.bottom - 10));
            const x = list.right + 14 + shift;
            const across = start.column > 0 ? `H${start.gutter(start.column - 1) + shift}V${start.lane + shift / 2}H${x}` : `H${x}`;
            lines.push({ path: `M${card.left} ${exit}${across}V${y}H${list.right + 2}`, dashed });
            if (!labels.some(item => item.text === text && item.x === list.right + 34)) labels.push({ text, x: list.right + 34, y: exit, width: 56 });
            continue;
        }
        const finish = isCard ? place(element) : undefined;
        const nearest = start.column === 0 ? 0 : start.column === 2 ? 1 : !finish || finish.column === 0 ? 0 : 1;
        const side = nearest < start.column ? card.left : card.right;
        const out = start.gutter(nearest) + shift;
        if (!finish) {
            // „Pilne” i nagłówek zwiniętej umowy: dojście od dołu nagłówka.
            const y = end.bottom + 12;
            const x = end.left + Math.min(end.width / 2, 60);
            lines.push({ path: `M${side} ${exit}H${out}V${y}H${x}V${end.bottom + 3}`, dashed });
            labels.push({ text, x: x + (x > out ? -70 : 70), y, width: 180 });
            continue;
        }
        const into = finish.column === 0 ? 0 : finish.column === 2 ? 1 : nearest;
        const enter = finish.gutter(into) + shift;
        const lane = end.top - LANE;
        const x = enter < end.left ? end.right - 24 : end.left + 24;
        const cross = enter === out ? "" : `V${finish.lane}H${enter}`;
        lines.push({ path: `M${side} ${exit}H${out}${cross}V${lane}H${x}V${end.top - 2}`, dashed });
        labels.push({ text, x: (end.left + end.right) / 2, y: lane, width: end.width - 60 });
    }
    return { lines, labels };
}

/** Strzałki klikniętego tematu. Leżą pod kafelkami i nie przechwytują kliknięć; to samo mówi słowami panel tematu. */
export function Arrows({ from, targets }: { from: string; targets: Target[] }) {
    const layer = useRef<HTMLDivElement>(null);
    const [{ lines, labels }, setDrawn] = useState<ReturnType<typeof route>>({ lines: [], labels: [] });
    useLayoutEffect(() => {
        const element = layer.current!.parentElement!;
        let frame = 0;
        const draw = () => {
            const next = route(element, from, targets);
            setDrawn(now => JSON.stringify(now) === JSON.stringify(next) ? now : next);
        };
        const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
        draw();
        const observer = new ResizeObserver(later);
        observer.observe(element);
        document.addEventListener("scroll", later, true);
        return () => { cancelAnimationFrame(frame); observer.disconnect(); document.removeEventListener("scroll", later, true); };
    });
    return <div ref={layer} aria-hidden="true" data-arrows className="tw-pointer-events-none tw-absolute tw-inset-0">
        <svg className="tw-absolute tw-inset-0 tw-h-full tw-w-full tw-overflow-visible" fill="none" stroke={COLOR} strokeWidth={2}>
            <defs><marker id="topic-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill={COLOR} stroke="none" /></marker></defs>
            {lines.map(({ path, dashed }) => <path key={path} d={path} strokeDasharray={dashed ? "6 5" : undefined} markerEnd="url(#topic-arrow)" />)}
        </svg>
        {labels.map(({ text, x, y, width }) => <span key={text + x + y} style={{ left: x, top: y, maxWidth: width, transform: "translate(-50%, -50%)" }}
            className="tw-absolute tw-truncate tw-rounded-ps-pill tw-border tw-border-solid tw-border-ps-relation-border tw-bg-ps-surface tw-px-ps-8 tw-text-ps-xs tw-font-ps-semibold tw-text-ps-relation-fg">{text}</span>)}
    </div>;
}
