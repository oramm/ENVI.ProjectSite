import React, { useState } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";
import MainSetup from "../React/MainSetupReact";
import { detailFilters, filterSignature, LetterFilterChips, LetterFilterFields } from "../Letters/LettersList/LetterFilterBody";
import { loadSnapshot, writeSnapshot } from "../View/Resultsets/FilterableTable/tableSnapshot";
import { FormProvider } from "../View/Modals/FormContext";
import { psButtonClass } from "../View/psAppearance";
import type { Criteria } from "./feed";
import { FavoriteProjects, Project, ProjectPicker, useFavorites } from "./ProjectBar";

export type View = "ALL" | "IN" | "OUT" | "DRAFTS" | "HIDDEN" | "TRASH";
export const viewLabels: Record<View, string> = {
    ALL: "Wszystkie", IN: "Przychodzące", OUT: "Wychodzące", DRAFTS: "Robocze", HIDDEN: "Ukryte maile", TRASH: "Kosz szkiców",
};
/** Szkice, ukryte maile i kosz pokazujemy w całości: zakres dat dotyczy pism i maili. */
export const hasDates = (view: View) => view === "ALL" || view === "IN" || view === "OUT";

const SNAPSHOT = "filtersableTableSnapshot_contractsLetters";
const empty = { searchText: "", creationDateFrom: "", creationDateTo: "", statuses: [], approvedDocumentationFilter: "", _entities: [], _project: null,
    _contract: null, _case: null, withoutLetter: false, attention: false };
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
    const { searchText, creationDateFrom, creationDateTo, statuses, _entities, _project, _contract, _case, approvedDocumentationFilter, withoutLetter, attention } = values;
    const dates = hasDates(view);
    return {
        filter: !dates ? view as Criteria["filter"] : attention ? "ATTENTION" : "ALL",
        direction: view === "IN" || view === "OUT" ? view : undefined,
        searchText: searchText?.trim() || undefined,
        dateFrom: dates && creationDateFrom || undefined,
        dateTo: dates && creationDateTo || undefined,
        statuses: statuses?.length ? statuses : undefined,
        entityIds: _entities?.length ? _entities.map((entity: { id: number }) => entity.id) : undefined,
        projectOurId: _project?.ourId, contractId: _contract?.id, caseId: _case?.id,
        documentation: approvedDocumentationFilter || undefined,
        withoutLetter: withoutLetter || undefined,
    };
}

/** Szukanie, filtry i zakres listy. Pola mają własny stan: pisanie w nich nie renderuje listy. */
export function FeedTools({ form, applied, view, setView, onSearch, onProject, onReset, mail, draftCount, attentionCount, narrow }: {
    form: UseFormReturn<FieldValues>; applied: FieldValues; view: View; setView: (view: View) => void;
    onSearch: (values: FieldValues) => void; onProject: (project: Project | null) => void; onReset: () => void; mail: boolean; draftCount?: number; attentionCount?: number; narrow: boolean;
}) {
    const [open, setOpen] = useState(false);
    // Użytkownik zewnętrzny nie ma dostępu do listy projektów.
    const projects = !MainSetup.isRoleAllowed(MainSetup.LETTERS_READ_ONLY_ROLES);
    const favorites = useFavorites(projects);
    const choice = { project: applied._project as Project | null, onPick: onProject, favorites };
    const shortcuts = projects && <FavoriteProjects {...choice} />;
    const values = form.watch();
    const count = detailFilters(values, hasDates(view)).length;
    const changed = filterSignature(values) !== filterSignature(applied);
    const views: View[] = mail ? ["ALL", "IN", "OUT", "DRAFTS"] : ["ALL", "IN", "OUT"];
    const label = (item: View) => viewLabels[item] + (item === "DRAFTS" && draftCount != null ? ` (${draftCount})` : "");
    const special = view === "HIDDEN" || view === "TRASH";
    const filters = <button type="button" className="feed-button" aria-expanded={open} aria-controls="feed-filters" onClick={() => setOpen(!open)}>Filtry{count > 0 && ` (${count})`}</button>;
    const fields = open && <div className="feed-filters" id="feed-filters">
        <LetterFilterFields />
        <div className="feed-line feed-options">
            {mail && <>
                <label><input type="checkbox" {...form.register("withoutLetter")} /> Tylko maile bez pisma</label>
                <label><input type="checkbox" {...form.register("attention")} /> Tylko wymagające reakcji{attentionCount != null && ` (${attentionCount})`}</label>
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
            {narrow && projects && <div className="feed-line"><ProjectPicker {...choice} />{shortcuts}</div>}
            <div className="feed-line feed-query">
                {!narrow && projects && <ProjectPicker {...choice} />}
                <input {...form.register("searchText")} type="search" maxLength={200} aria-label="Szukaj pism i maili"
                    placeholder={narrow ? "Numer, wykonawca, miasto…" : "Numer, opis, wykonawca, adresat, miasto, kontrakt, sprawa…"} />
                <button className={psButtonClass("primary")}>Szukaj</button>
                {!narrow && filters}
            </div>
            {!narrow && fields}
            <div className="feed-line">
                {narrow ? <select aria-label="Zakres" className="form-select" value={view} onChange={event => setView(event.target.value as View)}>
                    {(special ? [...views, view] : views).map(item => <option key={item} value={item}>{label(item)}</option>)}
                </select> : <div className="feed-segments" role="group" aria-label="Zakres">
                    {views.map(item => <button key={item} type="button" aria-pressed={item === view} onClick={() => setView(item)}>{label(item)}</button>)}
                </div>}
                {narrow ? filters : shortcuts}
                {special && <button type="button" className="feed-filter" aria-label={"Wróć do wszystkich: " + viewLabels[view]} onClick={() => setView("ALL")}><span>{viewLabels[view]}</span><b aria-hidden="true">×</b></button>}
                <LetterFilterChips dates={hasDates(view)} />
            </div>
            {narrow && fields}
            {changed && <p role="status" className="feed-changed">Filtry zmienione. Kliknij „Szukaj”, żeby odświeżyć listę.</p>}
        </form>
    </FormProvider>;
}
