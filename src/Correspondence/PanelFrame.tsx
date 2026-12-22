import React from "react";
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

/** Otwarcie szkicu albo wysyłki w miejscu, w którym pracuje osoba: ekran „Pisma” podstawia tu swój panel. */
const Opener = React.createContext<(id: number) => void>(id => { window.location.hash = dispatchPath(id); });
export const OpenDispatch = Opener.Provider;
export const useOpenDispatch = () => React.useContext(Opener);
