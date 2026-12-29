import React, { useEffect, useRef, useState } from "react";
import MainSetup from "../React/MainSetupReact";
import { Address, BookEntry, dispatchApi } from "./dispatchApi";

export const addressText = ({ name, address }: Address) => name ? `${JSON.stringify(name)} <${address}>` : address;

const complete = (text: string) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$|<[^<>@\s]+@[^<>@\s]+>$/.test(text.trim());

const fold = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");

/** Granice adresu, w którym stoi kursor. Przecinek w cudzysłowie należy do nazwy. */
export function fragmentAt(value: string, caret: number) {
    let start = 0, quoted = false;
    for (let i = 0; i < value.length; i++) {
        if (value[i] === '"' && value[i - 1] !== "\\") quoted = !quoted;
        else if (!quoted && /[,;]/.test(value[i])) {
            if (i >= caret) return { start, end: i };
            start = i + 1;
        }
    }
    return { start, end: value.length };
}

/** Każde wpisane słowo musi zaczynać jakieś słowo nazwy, firmy albo adresu. Najpierw ci, z którymi pisano z tej skrzynki, potem z innych. */
export function findAddresses(book: BookEntry[], typed: string, mailboxId: number, taken = "") {
    const words = fold(typed).split(/[\s"<>@]+/).filter(Boolean);
    if (words.join("").length < 2) return [];
    const used = new Set(taken.toLowerCase().match(/[^\s,;<>"]+@[^\s,;<>"]+/g));
    const here = (entry: BookEntry) => entry.boxes[mailboxId] ?? 0;
    const all = (entry: BookEntry) => Object.values(entry.boxes).reduce((sum, count) => sum + count, 0);
    return book.filter(entry => {
        if (used.has(entry.address)) return false;
        const text = " " + fold(`${entry.name} ${entry.note} ${entry.address}`);
        return words.every(word => [" ", ".", "@", "-", "_", "\"", "„", "("].some(before => text.includes(before + word)));
    }).sort((a, b) => here(b) - here(a) || all(b) - all(a) || (a.name || a.address).localeCompare(b.name || b.address, "pl")).slice(0, 8);
}

let loaded: { person?: string; book: Promise<BookEntry[]> } | undefined;
/** Jeden odczyt na osobę; po błędzie następne wejście w pole próbuje znowu. */
function loadBook() {
    const person = MainSetup.currentUserOrNull?.systemEmail;
    if (!loaded || loaded.person !== person) {
        const book = dispatchApi.addresses();
        loaded = { person, book };
        book.catch(() => { if (loaded?.book === book) loaded = undefined; });
    }
    return loaded.book;
}

/** Pole „Do” i „DW”: zwykły tekst z adresami po przecinku i podpowiedziami po dwóch znakach. */
export function AddressInput({ id, value, onChange, readOnly, hold, mailboxId, taken, title, autoFocus }: {
    id: string; value: string; onChange: (value: string) => void; readOnly?: boolean; title?: string; autoFocus?: boolean;
    /** Wstrzymuje samoczynny zapis, dopóki adres jest niedokończony. */
    hold: (held: boolean) => void;
    mailboxId: number;
    /** Adresy, których nie warto już podpowiadać. */
    taken: string;
}) {
    const input = useRef<HTMLInputElement>(null);
    const [book, setBook] = useState<BookEntry[]>([]);
    const [caret, setCaret] = useState<number>();
    const [active, setActive] = useState(0);
    const next = useRef<number>();
    // Końcowy przecinek żyje tylko w polu: zapis zwraca same adresy i zabrałby go spod kursora.
    const [tail, setTail] = useState("");
    const shown = value + tail;
    const { start, end } = fragmentAt(shown, caret ?? shown.length);
    const typed = shown.slice(start, end).trim();
    const found = caret === undefined || readOnly || complete(typed) ? [] : findAddresses(book, typed, mailboxId, taken);
    const index = Math.min(active, found.length - 1);
    const listId = id + "-podpowiedzi";

    useEffect(() => () => hold(false), []);
    React.useLayoutEffect(() => {
        if (next.current === undefined) return;
        input.current?.setSelectionRange(next.current, next.current);
        next.current = undefined;
    }, [shown]);

    function pick(entry: BookEntry) {
        const before = shown.slice(0, start).trimEnd();
        const after = shown.slice(end).replace(/^[,;\s]+/, "");
        const head = `${before}${before && " "}${addressText(entry)}`;
        next.current = head.length + 2;
        onChange(after ? `${head}, ${after}` : head);
        setTail(after ? "" : ", ");
        setCaret(undefined);
        hold(false);
        input.current?.focus();
    }

    return <div className="mail-address">
        <input ref={input} id={id} value={shown} readOnly={readOnly} title={title} autoFocus={autoFocus} autoComplete="off"
            role="combobox" aria-autocomplete="list" aria-expanded={found.length > 0} aria-controls={listId} aria-activedescendant={found.length ? `${listId}-${index}` : undefined}
            onFocus={() => { if (!readOnly) loadBook().then(setBook, () => { /* Bez podpowiedzi adres można wpisać ręcznie. */ }); }}
            onChange={event => {
                const { value: now, selectionStart } = event.target;
                const at = selectionStart ?? now.length;
                const part = fragmentAt(now, at);
                const last = now.match(/[,;]\s*$/)?.[0] ?? "";
                const word = now.slice(part.start, part.end).trim();
                setCaret(at);
                setActive(0);
                hold(!!word && !complete(word));
                setTail(last);
                onChange(now.slice(0, now.length - last.length));
            }}
            onBlur={() => { setCaret(undefined); setTail(""); hold(false); }}
            onKeyDown={event => {
                if (!found.length) return;
                if (event.key === "ArrowDown" || event.key === "ArrowUp") setActive((index + (event.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
                else if (event.key === "Enter" || (event.key === "Tab" && !event.shiftKey)) pick(found[index]);
                else if (event.key === "Escape") setCaret(undefined);
                else return;
                event.preventDefault();
            }} />
        <ul id={listId} role="listbox" aria-label="Podpowiedzi adresów" hidden={!found.length} data-ui-open={found.length ? "" : undefined} className="ui-dropdown-menu">
            {found.map((entry, i) => <li key={entry.address} id={`${listId}-${i}`} role="option" aria-selected={i === index}
                // Kliknięcie nie może najpierw zabrać fokusu polu, bo lista by zniknęła.
                onMouseDown={event => event.preventDefault()} onClick={() => pick(entry)}>
                {entry.name || entry.address}
                <small>{[entry.name && entry.address, entry.note].filter(Boolean).join(" · ")}</small>
            </li>)}
        </ul>
    </div>;
}
