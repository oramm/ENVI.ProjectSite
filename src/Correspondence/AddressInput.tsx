import React, { useEffect, useRef, useState } from "react";
import MainSetup from "../React/MainSetupReact";
import { Address, BookEntry, dispatchApi } from "./dispatchApi";

export const addressText = ({ name, address }: Address) => name ? `${JSON.stringify(name)} <${address}>` : address;

/** Jak na serwerze, z dodatkową kontrolą końcówki domeny. */
const EMAIL = /^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i;

/** Jeden adresat w polu: `text` idzie do zapisu, brak `address` to wpis do poprawy. */
export type Recipient = { text: string; name: string; address: string };

/** Rozkłada wpisany albo wklejony tekst na adresatów. Dzieli przecinek, średnik, nowa linia i sam koniec adresu; znaki w cudzysłowie należą do nazwy. */
export function parseRecipients(value: string): Recipient[] {
    const found: Recipient[] = [];
    let words: string[] = [];
    const add = (address: string) => {
        const name = words.join(" ").replace(/^['(]+|[')]+$/g, "").trim();
        const known = name.includes("@") ? "" : name;
        if (!found.some(item => item.address.toLowerCase() === address.toLowerCase())) found.push({ name: known, address, text: addressText({ name: known, address }) });
        words = [];
    };
    const reject = () => {
        const text = words.join(" ").trim();
        if (text) found.push({ name: "", address: "", text });
        words = [];
    };
    const tokens = value.match(/"(?:\\.|[^"\\])*"|<[^<>]*>|[,;\n]|[^\s,;"<>]+|["<>]/g) ?? [];
    tokens.forEach((token, i) => {
        if (/^[,;\n]$/.test(token)) return reject();
        if (token.length > 1 && token[0] === '"') return void words.push(token.slice(1, -1).replace(/\\(.)/g, "$1"));
        const bare = token.replace(/^[<("'\s]+|[>)"'.\s]+$/g, "").replace(/^mailto:/i, "");
        // „jan@x.pl <jan@x.pl>”: pierwszy adres jest tylko nazwą.
        if (EMAIL.test(bare) && !(token[0] !== "<" && /^<.*@.*>$/.test(tokens[i + 1] ?? "") && tokens[i + 1].toLowerCase().includes(bare.toLowerCase()))) return add(bare);
        if (bare) words.push(token);
    });
    reject();
    return found;
}

/** Tekst zawiera znak końca adresu poza cudzysłowem. */
const separated = (text: string) => /[,;\n]/.test(text.replace(/"(?:\\.|[^"\\])*("|$)/g, ""));

const fold = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");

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

let loaded: { person?: string; at: number; book: Promise<BookEntry[]> } | undefined;
/** Po dodaniu kontaktu: następne wejście w pole pobiera książkę od nowa. */
export const forgetAddressBook = () => { loaded = undefined; };
/** Jeden odczyt na osobę na 10 minut, bo kontakty przybywają z poczty; po błędzie następne wejście w pole próbuje znowu. */
function loadBook() {
    const person = MainSetup.currentUserOrNull?.systemEmail;
    if (!loaded || loaded.person !== person || Date.now() - loaded.at > 600_000) {
        const book = dispatchApi.addresses();
        loaded = { person, at: Date.now(), book };
        book.catch(() => { if (loaded?.book === book) loaded = undefined; });
    }
    return loaded.book;
}

/** Pole „Do” i „DW”: gotowi adresaci jako pigułki, dalej zwykły tekst z podpowiedziami po dwóch znakach. */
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
    /** Tekst w trakcie pisania i lista sprzed niego; na zewnątrz idą razem, żeby nic nie zginęło przy zamknięciu szkicu. */
    const [typing, setTyping] = useState<{ text: string; base: string }>();
    const [closed, setClosed] = useState(false);
    const [active, setActive] = useState(0);
    const text = typing?.text ?? "";
    const items = parseRecipients(typing ? typing.base : value);
    const found = !typing || closed || readOnly || parseRecipients(text).some(item => item.address) ? [] : findAddresses(book, text, mailboxId, taken);
    const index = Math.min(active, found.length - 1);
    const listId = id + "-podpowiedzi", errorId = id + "-blad";
    const wrong = items.some(item => !item.address);

    useEffect(() => () => hold(false), []);

    const join = (parts: string[]) => parts.filter(Boolean).join(", ");
    /** Ustawia pigułki i tekst za nimi. */
    function put(list: Recipient[], rest = "") {
        const base = join(parseRecipients(join(list.map(item => item.text))).map(item => item.text));
        setTyping(rest ? { text: rest, base } : undefined);
        setClosed(false);
        setActive(0);
        hold(!!rest.trim());
        const now = join([base, rest.trim()]);
        if (now !== value) onChange(now);
    }
    const commit = () => { if (typing) put([...items, ...parseRecipients(text)]); };
    function change(now: string) {
        const parsed = parseRecipients(now);
        const done = parsed.length > 0 && parsed.every(item => item.address);
        if (separated(now) || (done && /\s$/.test(now))) {
            // Ostatni, jeszcze niedokończony kawałek zostaje do dopisania.
            const rest = !/[,;\n]\s*$/.test(now) && !parsed[parsed.length - 1]?.address ? parsed.pop()?.text : "";
            put([...items, ...parsed], rest);
        } else put(items, now);
    }
    function pick(entry: BookEntry) {
        put([...items, { ...entry, text: addressText(entry) }]);
        input.current?.focus();
    }
    function remove(item: Recipient, rest = "") {
        put([...items.filter(other => other !== item), ...parseRecipients(text)], rest);
        input.current?.focus();
    }

    return <div className="mail-address">
        {items.length > 0 && <ul className="mail-recipients" aria-label={`Adresaci w polu ${id === "cc" ? "DW" : "Do"}`}
            // Wyjście z pola mogłoby przesunąć pigułki spod myszy, zanim kliknięcie się skończy.
            onMouseDown={event => event.preventDefault()}>
            {items.map((item, i) => <li key={i + item.text} className={item.address ? undefined : "wrong"} title={item.address || "To nie jest poprawny adres e-mail"}>
                <button type="button" disabled={readOnly} aria-label={`Popraw ${item.text}`} onClick={() => remove(item, item.text)}>{item.name || item.address || item.text}</button>
                {!readOnly && <button type="button" aria-label={`Usuń ${item.text}`} onClick={() => remove(item)}>×</button>}
            </li>)}
        </ul>}
        <input ref={input} id={id} value={text} readOnly={readOnly} title={title} autoFocus={autoFocus} autoComplete="off" autoCapitalize="off" spellCheck={false}
            aria-invalid={wrong || undefined} aria-describedby={wrong ? errorId : undefined}
            role="combobox" aria-autocomplete="list" aria-expanded={found.length > 0} aria-controls={listId} aria-activedescendant={found.length ? `${listId}-${index}` : undefined}
            onFocus={() => { if (!readOnly) loadBook().then(setBook, () => { /* Bez podpowiedzi adres można wpisać ręcznie. */ }); }}
            onChange={event => change(event.target.value)}
            onPaste={event => {
                // Pole jednoliniowe skleiłoby adresy wklejone jeden pod drugim.
                const pasted = event.clipboardData.getData("text");
                if (readOnly || !/\n/.test(pasted.trim())) return;
                event.preventDefault();
                const { selectionStart, selectionEnd } = event.currentTarget;
                change(text.slice(0, selectionStart ?? text.length) + pasted.replace(/\r/g, "") + text.slice(selectionEnd ?? text.length));
            }}
            onBlur={commit}
            onKeyDown={event => {
                if (event.key === "Backspace" && !text && items.length && !readOnly) remove(items[items.length - 1]);
                else if (found.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) setActive((index + (event.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
                else if (found.length && (event.key === "Enter" || (event.key === "Tab" && !event.shiftKey))) pick(found[index]);
                else if (event.key === "Enter" && text.trim()) commit();
                else if (found.length && event.key === "Escape") setClosed(true);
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
        {wrong && <small id={errorId} role="alert" className="mail-address-error">Popraw wpis zaznaczony na czerwono. To nie jest pełny adres e-mail.</small>}
    </div>;
}
