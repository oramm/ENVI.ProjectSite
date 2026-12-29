import React, { useState } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";
import MainSetup from "../React/MainSetupReact";
import { detailFilters, filterSignature, LetterFilterChips, LetterFilterFields } from "../Letters/LettersList/LetterFilterBody";
import { loadSnapshot, writeSnapshot } from "../View/Resultsets/FilterableTable/tableSnapshot";
import { FormProvider } from "../View/Modals/FormContext";
import { psButtonClass } from "../View/psAppearance";
import type { Criteria } from "./feed";
import { FavoriteProjects, Project, ProjectPicker, useFavorites } from "./ProjectBar";

export type View = "QUEUE" | "ALL" | "IN" | "OUT" | "DRAFTS" | "HIDDEN" | "TRASH";
export const viewLabels: Record<View, string> = {
    QUEUE: "Do przejrzenia", ALL: "Wszystkie", IN: "Przychodzące", OUT: "Wychodzące", DRAFTS: "Robocze", HIDDEN: "Ukryte maile", TRASH: "Kosz szkiców",
};
/** Kolejkę, szkice, ukryte maile i kosz pokazujemy w całości: zakres dat dotyczy pism i maili. */
export const hasDates = (view: View) => view === "ALL" || view === "IN" || view === "OUT";

const hasLetters = (view: View) => hasDates(view) || view === "QUEUE";
/** Użytkownik zewnętrzny nie ma dostępu do listy projektów. */
const hasProjects = () => !MainSetup.isRoleAllowed(MainSetup.LETTERS_READ_ONLY_ROLES);

const SNAPSHOT = "filtersableTableSnapshot_contractsLetters";
const empty = { searchText: "", creationDateFrom: "", creationDateTo: "", statuses: [], approvedDocumentationFilter: "", _entities: [], _project: null,
    _contract: null, _case: null, withoutLetter: false, onlyLetters: false, mine: true };
export const defaultFilters = (): FieldValues => ({ ...empty,
    creationDateFrom: MainSetup.LettersFilterInitState.CREATION_DATE_FROM, creationDateTo: MainSetup.LettersFilterInitState.CREATION_DATE_TO });

export function savedFilters(): FieldValues {
    const { criteria } = loadSnapshot(SNAPSHOT);
    return Object.keys(criteria).length ? { ...empty, ...criteria } : defaultFilters();
}
export function rememberFilters(criteria: FieldValues) {
    try { writeSnapshot(SNAPSHOT, { criteria }); }
    catch { /* Bez pamięci przeglądarki filtry działają, tylko nie wracają po powrocie na ekran. */ }
}

export function toCriteria(values: FieldValues, view: View): Criteria {
    const { searchText, creationDateFrom, creationDateTo, statuses, _entities, _project, _contract, _case, approvedDocumentationFilter, withoutLetter, onlyLetters, mine } = values;
    const dates = hasDates(view);
    return {
        filter: view === "QUEUE" ? "ATTENTION" : dates ? "ALL" : view as Criteria["filter"],
        direction: view === "IN" || view === "OUT" ? view : undefined,
        searchText: searchText?.trim() || undefined,
        dateFrom: dates && creationDateFrom || undefined,
        dateTo: dates && creationDateTo || undefined,
        statuses: statuses?.length ? statuses : undefined,
        entityIds: _entities?.length ? _entities.map((entity: { id: number }) => entity.id) : undefined,
        projectOurId: _project?.ourId, contractId: _contract?.id, caseId: _case?.id,
        documentation: approvedDocumentationFilter || undefined,
        withoutLetter: withoutLetter || undefined,
        onlyLetters: hasLetters(view) && onlyLetters || undefined,
        mine: hasProjects() && mine && !_project && !_contract && !_case || undefined,
    };
}

/** Szukanie, filtry i zakres listy. Pola mają własny stan: pisanie w nich nie renderuje listy. */
export function FeedTools({ form, applied, view, setView, onSearch, onProject, onScope, onOnlyLetters, onReset, mail, draftCount, attentionCount, mineEmpty, narrow }: {
    form: UseFormReturn<FieldValues>; applied: FieldValues; view: View; setView: (view: View) => void;
    onSearch: (values: FieldValues) => void; onProject: (project: Project | null) => void;
    onScope: (mine: boolean) => void; onOnlyLetters: (only: boolean) => void; onReset: () => void; mail: boolean; draftCount?: number; attentionCount?: number; mineEmpty?: boolean; narrow: boolean;
}) {
    const [open, setOpen] = useState(false);
    const projects = hasProjects();
    const favorites = useFavorites(projects);
    const mine = !!applied.mine && !mineEmpty;
    const unscoped = !applied._project && !applied._contract && !applied._case;
    const choice = { empty: mine ? "Moje projekty" : "Wszystkie projekty", project: applied._project as Project | null, onPick: onProject, favorites };
    const shortcuts = projects && <FavoriteProjects {...choice} />;
    const scope = projects && <div className="feed-segments" role="group" aria-label="Zakres projektów">
        {([[true, "Moje projekty"], [false, "Wszystkie projekty"]] as const).map(([own, name]) => <button key={name} type="button" aria-pressed={unscoped && own === mine}
            disabled={own && mineEmpty} title={own ? mineEmpty ? "Nie masz przypisanych ani ulubionych projektów" : "Projekty, do których masz przypisanie, i ulubione" : undefined}
            onClick={() => onScope(own)}>{name}</button>)}
    </div>;
    const values = form.watch();
    const count = detailFilters(values, hasDates(view)).length;
    const changed = filterSignature(values) !== filterSignature(applied);
    const views: View[] = mail ? ["QUEUE", "ALL", "IN", "OUT", "DRAFTS"] : ["ALL", "IN", "OUT"];
    const label = (item: View) => {
        const count = item === "DRAFTS" ? draftCount : item === "QUEUE" ? attentionCount : undefined;
        return viewLabels[item] + (count != null ? ` (${count})` : "");
    };
    const special = view === "HIDDEN" || view === "TRASH";
    const filters = <button type="button" className="feed-button" aria-expanded={open} aria-controls="feed-filters" onClick={() => setOpen(!open)}>Filtry{count > 0 && ` (${count})`}</button>;
    const fields = open && <div className="feed-filters" id="feed-filters">
        <LetterFilterFields />
        <div className="feed-line feed-options">
            {mail && <>
                <label><input type="checkbox" {...form.register("withoutLetter")} /> Tylko maile bez pisma</label>
            </>}
            <span className="push" />
            {mail && <>
                <button type="button" className="feed-link" onClick={() => setView("HIDDEN")}>Ukryte maile</button>
                <button type="button" className="feed-link" onClick={() => setView("TRASH")}>Kosz szkiców</button>
            </>}
            <button type="button" className="feed-button" onClick={onReset}>Wyczyść filtry</button>
        </div>
    </div>;
    return <FormProvider value={form}>
        <form role="search" autoComplete="off" className="feed-search" onSubmit={form.handleSubmit(onSearch)}>
            {narrow && projects && <div className="feed-line">{scope}<ProjectPicker {...choice} />{shortcuts}</div>}
            <div className="feed-line feed-query">
                {!narrow && projects && <div className="feed-scope">{scope}<ProjectPicker {...choice} /></div>}
                <input {...form.register("searchText")} type="search" maxLength={200} aria-label="Szukaj pism i maili"
                    placeholder={narrow ? "Numer, wykonawca, miasto…" : "Numer, opis, wykonawca, adresat, miasto, kontrakt, sprawa…"} />
                <button className={psButtonClass("primary")}>Szukaj</button>
                {!narrow && filters}
            </div>
            {!narrow && fields}
            <div className="feed-line">
                {narrow ? <select aria-label="Zakres" className="ui-form-select" value={view} onChange={event => setView(event.target.value as View)}>
                    {(special ? [...views, view] : views).map(item => <option key={item} value={item}>{label(item)}</option>)}
                </select> : <div className="feed-segments" role="group" aria-label="Zakres">
                    {views.map(item => <button key={item} type="button" aria-pressed={item === view} onClick={() => setView(item)}>{label(item)}</button>)}
                </div>}
                {mail && hasLetters(view) && <label className="feed-only"><input type="checkbox" checked={!!applied.onlyLetters} onChange={event => onOnlyLetters(event.target.checked)} /> Tylko pisma</label>}
                {narrow ? filters : shortcuts}
                {special && <button type="button" className="feed-filter" aria-label={"Wróć do wszystkich: " + viewLabels[view]} onClick={() => setView("ALL")}><span>{viewLabels[view]}</span><b aria-hidden="true">×</b></button>}
                <LetterFilterChips dates={hasDates(view)} />
            </div>
            {narrow && fields}
            {changed && <p role="status" className="feed-changed">Filtry zmienione. Kliknij „Szukaj”, żeby odświeżyć listę.</p>}
        </form>
    </FormProvider>;
}
