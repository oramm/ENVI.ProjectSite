import React, { useRef, useState } from "react";
import { dispatchPath } from "./dispatchApi";

const icons = {
    close: "M6 6l12 12M18 6L6 18",
    full: "M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7",
    send: "M21 3L10 14M21 3l-7 18-4-7-7-4z",
    trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
};
export const Icon = ({ name }: { name: keyof typeof icons }) => <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>;

/** Stały układ panelu obok listy: nagłówek, przewijana treść i pasek działań. */
export function PanelFrame({ title, context, tools, footer, onClose, children }: React.PropsWithChildren<{
    title: string; context?: React.ReactNode; tools?: React.ReactNode; footer?: React.ReactNode; onClose: () => void;
}>) {
    return <>
        <header className="panel-head">
            <div className="tw-min-w-0 tw-flex-1">
                <h2 id="panel-title" tabIndex={-1}>{title}</h2>
                {context && <div className="feed-muted">{context}</div>}
            </div>
            {tools}
            <button type="button" className="panel-ghost" aria-label="Zamknij panel" onClick={onClose}>
                <Icon name="close" />
            </button>
        </header>
        <div className="panel-body">{children}</div>
        {footer && <footer className="panel-foot">{footer}</footer>}
    </>;
}

const MIN_PANEL = 420;
const MIN_LIST = 500;
/** Szerokość panelu w procentach ekranu, zapamiętana w tej przeglądarce osobno dla każdego ekranu. */
export function usePanelWidth(key: string, initial: number) {
    const [width, setWidth] = useState(() => { try { return Number(localStorage.getItem(key)) || initial; } catch { return initial; } });
    return [width, (next: number) => {
        setWidth(next);
        try { localStorage.setItem(key, String(next)); } catch { /* Szerokość obowiązuje do końca wizyty. */ }
    }] as const;
}
/** Uchwyt między listą a panelem. */
export function Resizer({ width, setWidth }: { width: number; setWidth: (width: number) => void }) {
    const handle = useRef<HTMLDivElement>(null);
    function apply(percent: number) {
        const total = handle.current?.closest(".feed-split")?.clientWidth || 1440;
        const next = Math.round(Math.max(MIN_PANEL / total * 100, Math.min((total - MIN_LIST) / total * 100, percent)) * 10) / 10;
        setWidth(next);
    }
    return <div ref={handle} className="feed-resizer" role="separator" aria-orientation="vertical" aria-label="Szerokość panelu" title="Przeciągnij, aby zmienić szerokość"
        tabIndex={0} aria-valuenow={Math.round(width)} aria-valuemin={0} aria-valuemax={100}
        onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerMove={event => {
            const box = event.currentTarget.hasPointerCapture(event.pointerId) && event.currentTarget.closest(".feed-split")?.getBoundingClientRect();
            if (box) apply((box.right - event.clientX) / box.width * 100);
        }}
        onKeyDown={event => {
            const step = { ArrowLeft: 2, ArrowRight: -2 }[event.key];
            if (step) { event.preventDefault(); apply(width + step); }
        }}><i /></div>;
}

/** Otwarcie szkicu albo wysyłki w miejscu, w którym pracuje osoba: ekran „Pisma” podstawia tu swój panel. */
const Opener = React.createContext<(id: number) => void>(id => { window.location.hash = dispatchPath(id); });
export const OpenDispatch = Opener.Provider;
export const useOpenDispatch = () => React.useContext(Opener);
