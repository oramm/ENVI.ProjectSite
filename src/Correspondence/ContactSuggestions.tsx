import React, { useEffect, useState } from "react";
import MainSetup from "../React/MainSetupReact";
import RepositoryReact from "../React/RepositoryReact";
import { psButtonClass } from "../View/psAppearance";
import { forgetAddressBook } from "./AddressInput";
import { RecordPicker } from "./RecordPicker";

type Named = { id: number; name: string };
type Person = Named & { surname: string; entity?: string; _entity?: { name?: string } };
type Suggestion = { address: string; name: string; surname: string; entity: Named | null; similar: Person[] };
/** `done`: opis tego, co się stało z adresem; `undo` = pominięcie można cofnąć. */
type Row = Suggestion & { done?: string; undo?: boolean };

const people = (count: number) => `${count} ${count === 1 ? "osoba" : [2, 3, 4].includes(count % 10) && ![12, 13, 14].includes(count % 100) ? "osoby" : "osób"}`;
const personLabel = (person: Person) => {
    const company = person.entity ?? person._entity?.name;
    return `${person.name} ${person.surname}` + (company && company !== "brak" ? ` (${company})` : "");
};
const decide = (body: object) => RepositoryReact.request("correspondenceContacts", "PUT", body);

/** Osoby z otwartego maila, których nie ma w kontaktach. Doczytuje się po treści; bez odpowiedzi serwera nic nie pokazuje. */
export function ContactSuggestions({ messageId }: { messageId: number }) {
    const [rows, setRows] = useState<Row[]>([]);
    const [noCompanyId, setNoCompanyId] = useState<number | null>(null);
    const [open, setOpen] = useState(false);
    const [edited, setEdited] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!MainSetup.isRoleAllowed(MainSetup.STAFF_ROLES)) return;
        const stop = new AbortController();
        RepositoryReact.request<{ noCompanyId: number | null; items: Suggestion[] }>(`correspondenceMessages/${messageId}/contacts`, "GET", undefined, stop.signal)
            .then(result => { if (!stop.signal.aborted) { setRows(result.items ?? []); setNoCompanyId(result.noCompanyId ?? null); } },
                () => { /* To tylko pomoc przy mailu; błąd nie przeszkadza w czytaniu. */ });
        return () => stop.abort();
    }, [messageId]);

    async function run(address: string, action: () => Promise<unknown>, result: Pick<Row, "done" | "undo">) {
        setBusy(true);
        setError("");
        try {
            await action();
            setRows(now => now.map(row => row.address === address ? { ...row, done: undefined, undo: undefined, ...result } : row));
            setEdited("");
            forgetAddressBook();
        } catch (e) { setError(e instanceof Error ? e.message : "Nie udało się zapisać kontaktu."); }
        finally { setBusy(false); }
    }
    const link = (address: string, person: Person) => void run(address, () => decide({ address, personId: person.id }), { done: `Dopisano adres: ${personLabel(person)}` });

    if (!rows.length) return null;
    const left = rows.filter(row => !row.done).length;
    return <section className="contact-new" aria-label="Osoby spoza kontaktów">
        <button type="button" className="panel-ghost link" aria-expanded={open} onClick={() => setOpen(!open)}>
            {left ? `Spoza kontaktów: ${people(left)}` : "Kontakty z tego maila uzupełnione"} <span aria-hidden="true">{open ? "▴" : "▾"}</span>
        </button>
        {open && <>
            {error && <p role="alert" className="contact-new-error">{error}</p>}
            <ul>{rows.map(row => <li key={row.address}>
                {row.done ? <div className="contact-new-row" role="status">
                    <span className="contact-new-who"><span className="feed-muted">{row.address}</span>{row.done}</span>
                    {row.undo && <button type="button" className="panel-ghost link" disabled={busy} aria-label={`Cofnij pominięcie ${row.address}`}
                        onClick={() => void run(row.address, () => decide({ address: row.address, undo: true }), {})}>Cofnij</button>}
                </div> : <>
                    <div className="contact-new-row">
                        <span className="contact-new-who"><strong>{`${row.name} ${row.surname}`.trim() || row.address}</strong>
                            <span className="feed-muted">{[row.surname && row.address, row.entity?.name].filter(Boolean).join(" · ") || "firma nieznana"}</span></span>
                        {edited !== row.address && <>
                            <button type="button" className="panel-ghost link" disabled={busy} aria-label={`Dodaj ${row.address} do kontaktów`} onClick={() => { setError(""); setEdited(row.address); }}>Dodaj</button>
                            <button type="button" className="panel-ghost" disabled={busy} aria-label={`Pomiń ${row.address}`} title="Nikt w PS nie zobaczy już tej podpowiedzi"
                                onClick={() => void run(row.address, () => decide({ address: row.address, personId: null }), { done: "Pominięto na stałe, dla wszystkich", undo: true })}>Pomiń</button>
                        </>}
                    </div>
                    {row.similar.map(person => <div key={person.id} className="contact-new-row contact-new-similar">
                        <span className="contact-new-who">Czy to {personLabel(person)}?</span>
                        <button type="button" className="panel-ghost link" disabled={busy} aria-label={`Dopisz ${row.address} do: ${personLabel(person)}`} onClick={() => link(row.address, person)}>Tak, dopisz adres</button>
                    </div>)}
                    {edited === row.address && <ContactForm row={row} noCompanyId={noCompanyId} busy={busy} onCancel={() => { setError(""); setEdited(""); }}
                        onLink={person => link(row.address, person)}
                        onSave={person => void run(row.address, () => RepositoryReact.request("person", "POST", person), { done: `Dodano do kontaktów: ${person.name} ${person.surname}` })} />}
                </>}
            </li>)}</ul>
        </>}
    </section>;
}

type NewPerson = { name: string; surname: string; position: string; cellphone: string; email: string; _entity: { id: number } };

function ContactForm({ row, noCompanyId, busy, onSave, onLink, onCancel }: {
    row: Suggestion; noCompanyId: number | null; busy: boolean;
    onSave: (person: NewPerson) => void; onLink: (person: Person) => void; onCancel: () => void;
}) {
    const [fields, setFields] = useState({ name: row.name, surname: row.surname, position: "", cellphone: "" });
    const [company, setCompany] = useState(row.entity);
    const [companies, setCompanies] = useState<Named[]>();
    const [persons, setPersons] = useState<Person[]>();
    const [error, setError] = useState("");
    const id = React.useId();
    /** Listy są duże, więc pobieramy je dopiero, gdy ktoś chce wybierać. */
    const load = <T,>(route: string, set: (items: T[]) => void) => {
        setError("");
        RepositoryReact.request<T[]>(route, "POST", { orConditions: [{}] }).then(set, () => setError("Nie udało się pobrać listy. Spróbuj ponownie."));
    };
    const field = (key: keyof typeof fields, label: string, maxLength: number, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => <div>
        <label htmlFor={id + key}>{label}</label>
        <input id={id + key} value={fields[key]} maxLength={maxLength} autoComplete="off" onChange={event => setFields({ ...fields, [key]: event.target.value })} {...more} />
    </div>;

    return <form className="contact-new-form" onSubmit={event => {
        event.preventDefault();
        const entityId = company?.id ?? noCompanyId;
        const clean = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.trim()])) as typeof fields;
        if (!clean.name || !clean.surname) return setError("Wpisz imię i nazwisko.");
        if (!entityId) return setError("Wybierz firmę.");
        if (row.address.length > 50) return setError("Ten adres jest za długi dla kontaktu (najwyżej 50 znaków).");
        onSave({ ...clean, email: row.address, _entity: { id: entityId } });
    }}>
        {field("name", "Imię", 50, { required: true, autoFocus: true })}
        {field("surname", "Nazwisko", 50, { required: true })}
        {field("position", "Stanowisko", 200)}
        {field("cellphone", "Telefon", 25, { type: "tel" })}
        <div className="wide"><span className="contact-new-label">Firma</span>
            {companies ? <RecordPicker options={companies} placeholder="Wybierz firmę…" label={item => item.name} autoFocus onPick={item => { setCompany(item); setCompanies(undefined); }} />
                : <span>{company?.name ?? "bez firmy"} <button type="button" className="panel-ghost link" onClick={() => load<Named>("entities", setCompanies)}>{company ? "Zmień" : "Wybierz"}</button></span>}
        </div>
        {error && <p role="alert" className="contact-new-error wide">{error}</p>}
        <div className="wide contact-new-row">
            <button type="submit" className={psButtonClass("primary")} disabled={busy}>Dodaj do kontaktów</button>
            <button type="button" className="panel-ghost" onClick={onCancel}>Anuluj</button>
        </div>
        <div className="wide">
            {persons ? <RecordPicker options={persons} placeholder="Wybierz osobę z kontaktów…" label={personLabel} disabled={busy} autoFocus onPick={onLink} />
                : <button type="button" className="panel-ghost link" onClick={() => load<Person>("persons", setPersons)}>Ta osoba jest już w kontaktach z innym adresem</button>}
        </div>
    </form>;
}
