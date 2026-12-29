import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { psButtonClass, psTone } from "../View/psAppearance";
import { claudeLink } from "./boardText";
import type { BoardContract } from "./topicsApi";

/** Czy otwarty formularz ma niezapisany tekst; ekran pyta, zanim go porzuci. */
export const DirtyContext = createContext<React.MutableRefObject<boolean>>({ current: false });
export const UNSAVED = "Masz niezapisany tekst. Porzucić go?";

// Przeglądarka woła nasłuchy w kolejności dodania, więc ten powstaje przy ładowaniu aplikacji, przed routerem.
let onBack: ((event: PopStateEvent) => void) | undefined;
window.addEventListener("popstate", event => onBack?.(event));

/** Pyta o niezapisany tekst przy wyjściu z całego ekranu: menu, „Wstecz” i zamknięcie karty. HashRouter nie ma własnej blokady. */
export function useLeaveGuard(dirty: React.MutableRefObject<boolean>) {
    const index = useRef<number>();
    useEffect(() => { index.current = window.history.state?.idx; });
    useEffect(() => {
        const screen = (hash: string) => hash.split("?")[0];
        const mine = screen(window.location.hash);
        const stay = () => {
            if (!dirty.current || !window.confirm(UNSAVED)) return dirty.current;
            dirty.current = false;
            return false;
        };
        const onClick = (event: MouseEvent) => {
            const target = (event.target as Element).closest?.("a")?.getAttribute("href");
            if (!target?.startsWith("#/") || screen(target) === mine || event.ctrlKey || event.metaKey || !stay()) return;
            event.preventDefault();
            event.stopPropagation();
        };
        onBack = event => {
            const now = window.history.state?.idx;
            if (screen(window.location.hash) === mine || !stay()) return;
            // Router nie widzi tej zmiany, a przeglądarka wraca na swój wpis historii.
            event.stopImmediatePropagation();
            // Wejście zwykłym odnośnikiem nie ma numeru wpisu; wychodzi się wtedy prawie zawsze przez „Wstecz”.
            window.history.go(index.current === undefined || now === undefined ? 1 : index.current - now);
        };
        const onUnload = (event: BeforeUnloadEvent) => { if (dirty.current) event.preventDefault(); };
        document.addEventListener("click", onClick, true);
        window.addEventListener("beforeunload", onUnload);
        return () => {
            document.removeEventListener("click", onClick, true);
            onBack = undefined;
            window.removeEventListener("beforeunload", onUnload);
        };
    }, []);
}

export const link = "tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-font-ps-medium tw-text-ps-link tw-no-underline hover:tw-underline";
export const muted = "tw-text-ps-sm tw-text-ps-text-secondary";
export const box = "tw-rounded-ps-md tw-border tw-border-solid tw-border-ps-border tw-bg-ps-surface";
export const button = {
    primary: psButtonClass("primary")!,
    outline: psButtonClass("outline-primary")!,
    plain: psButtonClass("secondary")!,
};

export function Tag({ tone = "neutral", children, ...rest }: React.HTMLAttributes<HTMLSpanElement> & { tone?: "neutral" | "success" | "warning" | "error" }) {
    return <span {...rest} className={"tw-inline-flex tw-shrink-0 tw-items-center tw-rounded-ps-field tw-px-ps-8 tw-py-ps-2 tw-text-ps-xs tw-font-ps-semibold " + psTone[tone]}>{children}</span>;
}
export const VIEWS = [["", "Tablica"], ["daty", "Według daty"], ["osoby", "Według osób"]] as const;
export type View = typeof VIEWS[number][0];
export const ViewSwitch = ({ view, onChange }: { view: View; onChange: (view: View) => void }) =>
    <div className="feed-segments max-sm:[&>button]:tw-whitespace-nowrap max-sm:[&>button]:!tw-px-ps-8 max-sm:[&>button]:tw-text-ps-sm" role="group" aria-label="Widok">{VIEWS.map(([key, name]) => <button key={key} type="button" aria-pressed={key === view} onClick={() => { if (key !== view) onChange(key); }}>{name}</button>)}</div>;
export const Move = ({ ours }: { ours: boolean }) => <Tag tone={ours ? "success" : "warning"}>{ours ? "Nasz ruch" : "Czekamy na"}</Tag>;

export const Outside = ({ href, children }: React.PropsWithChildren<{ href: string | null }>) =>
    href ? <a className={link + " tw-whitespace-nowrap tw-text-ps-sm"} href={href} target="_blank" rel="noreferrer">{children}</a> : null;

/** Miejsca umowy poza tablicą. Czego nie przypisano w PS, tego nie ma na ekranie. */
export const ContractLinks = ({ contract }: { contract: Pick<BoardContract, "fidmanUrl" | "chatUrl" | "gdFolderUrl"> }) => <>
    <Outside href={contract.fidmanUrl}>FIDman</Outside><Outside href={contract.chatUrl}>Czat</Outside><Outside href={contract.gdFolderUrl}>Dysk</Outside></>;

/** Szczegóły umowy w PS; stamtąd wraca się w to samo miejsce tablicy. */
export function ContractLink({ id, className, children }: React.PropsWithChildren<{ id: number; className?: string }>) {
    const { pathname, search } = useLocation();
    const dirty = useContext(DirtyContext);
    return <Link to={`/contract/${id}`} state={{ from: pathname + search }} className={className ?? link + " tw-whitespace-nowrap tw-text-ps-sm"}
        onClick={event => { if (dirty.current && !event.ctrlKey && !event.metaKey && !window.confirm(UNSAVED)) event.preventDefault(); }}>{children}</Link>;
}

/** Wybór zapamiętany w tej przeglądarce; bez pamięci działa do końca wizyty. */
export function useStored(key: string, initial: string) {
    const [value, setValue] = useState(() => { try { return localStorage.getItem(key) ?? initial; } catch { return initial; } });
    return [value, (next: string) => {
        setValue(next);
        try { localStorage.setItem(key, next); } catch { /* Wybór obowiązuje do końca wizyty. */ }
    }] as const;
}

type Agent = { choice: string; setChoice: (choice: string) => void; denied: boolean };
const AgentContext = createContext<Agent>({ choice: "claude", setChoice: () => {}, denied: false });
export const AgentProvider = AgentContext.Provider;

/** Otwiera rozmowę z agentem na komputerze osoby. Claude Code ma adres z treścią, dla Codexa kopiujemy polecenie. */
export function AgentButton({ label, prompt, small, hint }: { label: string; prompt: string; small?: boolean; hint?: string }) {
    const { choice, setChoice, denied } = useContext(AgentContext);
    const [message, setMessage] = useState("");
    const [draft, setDraft] = useState("");
    async function copy() {
        try {
            await navigator.clipboard.writeText(prompt);
            setDraft("");
            setMessage("Skopiowano polecenie. Wklej je w nowej rozmowie w Codex.");
        } catch {
            setMessage("Przeglądarka nie pozwoliła skopiować. Skopiuj tekst poniżej i wklej go w Codex.");
            setDraft(prompt);
        }
    }
    if (denied && !small) return <p className={muted}>Nie masz dostępu do agenta. Może go nadać administrator. Kroki i pisma prowadzisz tu samodzielnie.</p>;
    const look = small ? button.outline : button.primary;
    return <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-ps-8">
        {denied ? <button type="button" className={look} disabled>{label}</button>
            : choice === "codex" ? <button type="button" className={look} onClick={() => void copy()}>{label}</button>
            : <a className={look + " tw-no-underline " + (small ? "hover:tw-bg-ps-primary-subtle" : "hover:tw-bg-ps-primary-hover hover:tw-text-ps-on-primary")} href={claudeLink(prompt)}>{label}</a>}
        {!denied && <select className="feed-button" aria-label="Program agenta" value={choice} onChange={event => { setChoice(event.target.value); setMessage(""); setDraft(""); }}>
            <option value="claude">Claude Code</option><option value="codex">Codex</option>
        </select>}
        {hint && <p className={"tw-basis-full " + muted}>{hint}</p>}
        {message && <p role="status" className={"tw-basis-full " + muted}>{message}</p>}
        {draft && <textarea className="ui-form-control" aria-label="Polecenie dla agenta" readOnly rows={5} value={draft} />}
    </div>;
}
