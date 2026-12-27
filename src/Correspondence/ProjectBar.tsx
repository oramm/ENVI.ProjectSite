import React, { useCallback, useEffect, useRef, useState } from "react";
import { Dropdown } from "react-bootstrap";
import { AsyncTypeahead } from "react-bootstrap-typeahead";
import type { TypeaheadRef } from "react-bootstrap-typeahead";
import MainSetup from "../React/MainSetupReact";
import ToolsFetch from "../React/Tools/ToolsFetch";
import { json } from "./correspondenceApi";

export type Project = { id: number; ourId: string; alias?: string | null; name?: string | null };
const SHORTCUTS = 5;
const about = (project: Project) => project.alias || project.name || "";

const request = <T,>(path: string, init: RequestInit): Promise<T> =>
    ToolsFetch.fetchJsonWithSafeError(MainSetup.serverUrl + path, { ...init, cache: "no-store" });

/** Ulubione są przypisane do osoby na serwerze, więc idą za nią na każdy komputer. */
export function useFavorites(enabled: boolean) {
    const [items, setItems] = useState<Project[]>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!enabled) return;
        let current = true;
        setError("");
        request<Project[]>("v2/favorite-projects", json("GET")).then(result => { if (current) setItems(result); })
            .catch(() => { if (current) setError("Nie udało się pobrać ulubionych projektów."); });
        return () => { current = false; };
    }, [enabled, attempt]);
    async function toggle(project: Project) {
        if (busy) return;
        const remove = items?.some(item => item.ourId === project.ourId);
        setBusy(true);
        setError("");
        try { setItems(await request<Project[]>("v2/favorite-projects/" + encodeURIComponent(project.ourId), json(remove ? "DELETE" : "PUT"))); }
        catch { setError("Nie udało się zapisać ulubionych. Spróbuj ponownie."); }
        finally { setBusy(false); }
    }
    return { items, busy, error, toggle, reload: () => setAttempt(attempt + 1) };
}
type Favorites = ReturnType<typeof useFavorites>;
type Pick = { project?: Project | null; onPick: (project: Project | null) => void; favorites: Favorites };
/** `required`: ekran zawsze pokazuje jeden projekt, więc wyboru nie da się wyczyścić. */
type Picker = Pick & { required?: boolean; /** Zakres listy bez wybranego projektu. */ empty?: string };

const Star = ({ full }: { full: boolean }) => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill={full ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
    <path d="m8 1.6 1.9 4 4.4.6-3.2 3 .8 4.4L8 11.5l-3.9 2.1.8-4.4-3.2-3 4.4-.6z" /></svg>;

/** Wybór projektu. Lista zmienia się dopiero po wskazaniu projektu, a nie w trakcie pisania. */
export function ProjectPicker({ project, onPick, favorites, required, empty = "Wszystkie projekty" }: Picker) {
    const field = useRef<TypeaheadRef>(null);
    const input = useRef<HTMLDivElement>(null);
    const [typing, setTyping] = useState(false);
    const [options, setOptions] = useState<Project[]>([]);
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState(false);
    const query = useRef(0);
    // Stała funkcja: nowa przy każdym renderze kasowałaby wyszukiwanie czekające na koniec pisania.
    const find = useCallback(async (searchText: string) => {
        const mine = ++query.current;
        setLoading(true);
        setFailed(false);
        const found = await request<Project[]>("projects", json("POST", { orConditions: [{ searchText, onlyKeyData: true }] })).catch(() => undefined);
        if (mine !== query.current) return;
        setLoading(false);
        setFailed(!found);
        setOptions(found ?? []);
    }, []);
    const isEmpty = () => !input.current?.querySelector("input")?.value.trim();
    function leave() {
        if (!typing) return;
        // Wymazane pole oznacza brak wybranego projektu; niedokończony wpis wraca do poprzedniego wyboru.
        const emptied = isEmpty();
        setTyping(false);
        if (emptied && project && !required) onPick(null);
        else if (!project) field.current?.clear();
    }
    const favorite = !!project && !!favorites.items?.some(item => item.ourId === project.ourId);
    return <div className="feed-project">
        <div className="feed-project-field" ref={input}>
            <AsyncTypeahead id="feed-project-options" ref={field} inputProps={{ "aria-label": "Projekt", title: project ? about(project) : undefined }} placeholder="Wybierz projekt"
                align="left" labelKey="ourId" minLength={2} filterBy={() => true} highlightOnlyResult useCache={false} isLoading={loading} options={options} onSearch={find}
                promptText="Wpisz oznaczenie lub nazwę" searchText="Szukam…" emptyLabel={failed ? "Nie udało się pobrać projektów." : "Nie ma takiego projektu."}
                selected={typing || !project ? [] : [project]}
                onInputChange={() => setTyping(true)}
                onChange={([picked]) => {
                    if (!picked) { setTyping(true); return; }
                    const { id, ourId, alias, name } = picked as Project;
                    setTyping(false);
                    onPick({ id, ourId, alias, name });
                }}
                onBlur={leave}
                onKeyDown={event => {
                    if ((event as unknown as React.KeyboardEvent).key !== "Enter") return;
                    event.preventDefault();
                    if (isEmpty()) leave();
                }}
                renderMenuItemChildren={option => <><b>{(option as Project).ourId}</b><span className="feed-project-about">{about(option as Project)}</span></>} />
            {project && !typing && !required && <button type="button" className="feed-project-clear" aria-label={"Pokaż " + empty.toLowerCase()} title={"Pokaż " + empty.toLowerCase()}
                onClick={() => { onPick(null); field.current?.focus(); }}>×</button>}
        </div>
        {project && favorites.items && <button type="button" className="feed-button feed-star" aria-pressed={favorite} aria-disabled={favorites.busy} style={typing ? { visibility: "hidden" } : undefined} onClick={() => void favorites.toggle(project)}
            aria-label={favorite ? `Usuń projekt ${project.ourId} z ulubionych` : `Dodaj projekt ${project.ourId} do ulubionych`} title={favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"}>
            <Star full={favorite} />{!favorites.items.length && <span className="feed-star-text">Dodaj do ulubionych</span>}
        </button>}
    </div>;
}

/** Skróty do ulubionych: na szerokiej liście pierwsze pięć widać od razu, na wąskiej wszystkie są w jednym menu. */
export function FavoriteProjects({ project, onPick, favorites }: Pick) {
    const items = favorites.items ?? [];
    const more = items.slice(SHORTCUTS);
    const isOn = (item: Project) => item.ourId === project?.ourId;
    const pick = (item: Project) => onPick(isOn(item) ? null : item);
    // Dwa menu zamiast ukrytych pozycji w jednym: strzałki zatrzymują się na pozycji ukrytej przez CSS.
    const menu = (list: Project[], className: string, label: React.ReactNode) => <Dropdown className={className}>
        <Dropdown.Toggle as="button" type="button" bsPrefix="feed-button feed-caret">{label}</Dropdown.Toggle>
        <Dropdown.Menu className="feed-menu">
            {list.map(item => <Dropdown.Item key={item.ourId} as="button" type="button" aria-current={isOn(item) || undefined} onClick={() => pick(item)}>
                <b>{item.ourId}</b><span className="feed-project-about">{about(item)}</span></Dropdown.Item>)}
        </Dropdown.Menu>
    </Dropdown>;
    return <>
        {items.length > 0 && <div className="feed-favorites" role="group" aria-label="Ulubione projekty">
            {items.slice(0, SHORTCUTS).map((item, index) => <button key={item.ourId} type="button" className="feed-button feed-favorite" aria-pressed={isOn(item)} title={about(item) || undefined}
                onClick={() => pick(item)}>{index === 0 && <Star full />}{item.ourId}</button>)}
            {more.length > 0 && menu(more, "feed-favorites-wide", `Więcej (${more.length})`)}
            {menu(items, "feed-favorites-narrow", <><Star full /> Ulubione <span className="feed-favorites-count">({items.length})</span></>)}
        </div>}
        {favorites.error && <span role="alert" className="feed-due">{favorites.error}{!favorites.items && <> <button type="button" className="feed-link" onClick={favorites.reload}>Ponów</button></>}</span>}
    </>;
}
