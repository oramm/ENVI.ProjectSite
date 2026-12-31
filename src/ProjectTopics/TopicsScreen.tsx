import { ScreenTitle } from "../React/MainWindow/ScreenTitle";
import React, { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DispatchEditor } from "../Correspondence/DispatchEditor";
import type { FeedRow } from "../Correspondence/feed";
import { PanelPlace } from "../Correspondence/FeedContext";
import { rowName } from "../Correspondence/feedText";
import { Icon, OpenDispatch, PanelFrame, Resizer, usePanelWidth } from "../Correspondence/PanelFrame";
import { FavoriteProjects, ProjectPicker, useFavorites } from "../Correspondence/ProjectBar";
import { useNarrow, useSplitTop } from "../Correspondence/splitLayout";
import { useDraftLeave } from "../Correspondence/useDraftLeave";
import MainSetup from "../React/MainSetupReact";
import { useSbAccess } from "../SecondBrain/sbAccessApi";
import { hasOpenOverlay } from "../View/ui";
import { contractName, counted, longDay, warsawDay } from "./boardText";
import { Filter, Item, Lead, Scope, visibleItems, visibleTopics } from "./boardView";
import { DictationProvider } from "./Dictation";
import { ContractItems, ItemPreview, SHOW, useItems } from "./ItemList";
import { Notes } from "./Notes";
import { useNotesChanged } from "./notesApi";
import { PlanningView } from "./PlanningView";
import { ByDate, ByPerson, Take } from "./StepLists";
import { AssignLetter, DoneForm, StepForm, TopicForm } from "./TopicForms";
import { TopicPanel } from "./TopicPanel";
import { Open, TopicsBoard } from "./TopicsBoard";
import type { BoardLetter, Step } from "./topicsApi";
import { AgentProvider, button, DirtyContext, UNSAVED, useLeaveGuard, useStored, VIEWS, ViewSwitch } from "./ui";
import { useBoard } from "./useBoard";
import "../Correspondence/FeedScreen.css";

const FILTERS = [["", "all", "Wszystkie"], ["moj-ruch", "mine", "Mój ruch"], ["czekamy", "waiting", "Czekamy"], ["po-terminie", "overdue", "Po terminie"]] as const;
/** Piętra panelu mieszkają w adresie: umowa › temat › pismo albo mail › wysyłka, osobno wszystkie notatki projektu. */
const NO_PANEL = { umowa: undefined, pisma: undefined, sprawa: undefined, pismo: undefined, wysylka: undefined, notatki: undefined };
/** Formularz otwarty w panelu; nie ma go w adresie. */
type Side = { kind: "new"; letter?: BoardLetter } | { kind: "assign"; letter: BoardLetter } | { kind: "step" | "done"; step: Step };

export function TopicsScreen() {
    const [url, setUrl] = useSearchParams();
    // Ekran pokazuje adres dopiero po pytaniu o niezapisany tekst, więc „Wstecz” go nie gubi.
    const [params, setParams] = useState(url);
    const view = VIEWS.find(([key]) => key === params.get("widok"))?.[0] ?? "";
    const planning = params.get("widok") === "planowanie";
    const projectId = params.get("projekt") ?? "";
    const filter: Filter = FILTERS.find(([key]) => key === params.get("filtr"))?.[1] ?? "all";
    const leadParam = params.get("prowadzi");
    const lead: Lead = leadParam === "nikt" ? null : Number(leadParam) || undefined;
    const selected = Number(params.get("sprawa")) || undefined;
    const me = MainSetup.currentUser?.enviId;
    const whole = params.get("zakres") === "wszystkie";
    const scope: Scope = { filter, lead, me };
    const asked = useRef(false);
    function change(next: Record<string, string | undefined>, replace = false) {
        const all = new URLSearchParams(url);
        for (const [key, value] of Object.entries(next)) if (value) all.set(key, value); else all.delete(key);
        if (all.toString() === url.toString()) return;
        asked.current = true;
        setUrl(all, { replace });
    }
    const contractId = Number(params.get("umowa")) || undefined;
    const itemKey = /^(letter|mail|dispatch):\d+$/.test(params.get("pismo") ?? "") ? params.get("pismo")! : undefined;
    const dispatchId = Number(params.get("wysylka")) || undefined;
    const allNotes = params.has("notatki");

    const favorites = useFavorites(true);
    const favoriteIds = favorites.items?.map(item => item.ourId) ?? [];
    // Starsze zamknięte dotyczą projektu, dla którego ktoś je rozwinął.
    const [closedOf, setClosedOf] = useState("");
    const allClosed = !view && !!projectId && closedOf === projectId;
    const { data: board, error, reload } = useBoard(view ? whole ? ["all"] : favoriteIds : projectId ? [projectId] : [], allClosed);
    // Kafelek pokazuje liczbę swoich notatek.
    useNotesChanged(moved => { if (moved) reload(); });
    const today = board?.today ?? warsawDay(new Date());
    const [agent, setAgent] = useStored("ps-topics-agent", "claude");
    const access = useSbAccess(true);

    const [side, setSide] = useState<Side>();
    const [editNow, setEditNow] = useState(false);
    const [notice, setNotice] = useState("");
    const dirty = useRef(false);
    useLeaveGuard(dirty);
    const closeForm = useRef<() => void>();
    /** Zgoda na porzucenie formularza tematu; wraca, gdy osoba zostaje w szkicu nad nim. */
    const dropped = useRef(false);
    function leave() {
        if (dirty.current && !window.confirm(UNSAVED)) return false;
        dropped.current = dirty.current;
        dirty.current = false;
        return true;
    }
    const { leave: draftLeave, turn, leaveThen, setBlocked, notice: blockedNotice } = useDraftLeave();
    function stay() {
        dirty.current ||= dropped.current;
        dropped.current = false;
    }
    useLayoutEffect(() => {
        const own = asked.current;
        asked.current = false;
        if (url.toString() === params.toString()) {
            // Osoba wróciła tu, zanim zapis szkicu się skończył, więc przejście już nie obowiązuje.
            turn.current++;
            setBlocked(undefined);
            return;
        }
        const apply = () => {
            dropped.current = false;
            setParams(url);
        };
        // Pismo otwiera się nad tematem, więc jego formularz zostaje; znika dopiero z innym tematem, widokiem albo projektem.
        if (!own && (side || ["projekt", "widok", "sprawa"].some(key => url.get(key) !== params.get(key)))) {
            if (!leave()) { setUrl(params); return; }
            setSide(undefined);
        }
        if (url.get("wysylka") === params.get("wysylka")) apply();
        else void leaveThen(() => {
            apply();
            // Wysyłka mogła zmienić pismo, kolejkę i krok na tablicy.
            if (dispatchId) { items.refresh(); reload(); }
        }, false, () => { stay(); setUrl(params); });
    }, [url]);

    useEffect(() => { document.title = "Tematy projektów"; }, []);
    const firstFavorite = favoriteIds[0];
    useEffect(() => { if (!planning && !view && !projectId && firstFavorite) change({ projekt: firstFavorite }, true); }, [planning, view, projectId, firstFavorite]);

    // --- Przechodzenie między widokami ---
    function go(next: Record<string, string | undefined>) {
        if (!leave()) return;
        setSide(undefined);
        setNotice("");
        change(next);
    }
    function openTopic(id: number, edit = false, over: { umowa?: string } = { umowa: undefined }) {
        if (!leave()) return;
        setSide(undefined);
        setEditNow(edit);
        setNotice("");
        clearMessage();
        change({ ...NO_PANEL, ...over, sprawa: String(id) });
    }
    function openContract(id: number, show?: string) {
        if (!leave()) return;
        setSide(undefined);
        clearMessage();
        change({ ...NO_PANEL, umowa: String(id), pisma: show ?? (id === contractId ? params.get("pisma") ?? undefined : undefined) });
    }
    function openSide(next: Side) {
        if (!leave()) return;
        void leaveThen(() => {
            change(NO_PANEL);
            setSide(next);
            setNotice("");
        }, false, stay);
    }
    function closePanel() {
        if (!leave()) return;
        setSide(undefined);
        clearMessage();
        change(NO_PANEL);
    }
    /** Jedno piętro wyżej; z najwyższego wraca się na tablicę. */
    function up() {
        if (side || floors.length < 2) return closePanel();
        if (!dispatchId && !itemKey && !leave()) return;
        clearMessage();
        clearNotice();
        change(dispatchId ? { wysylka: undefined } : itemKey ? { pismo: undefined } : { sprawa: undefined });
    }
    function show(next: string) {
        // Otwarty temat z innego projektu zabiera ze sobą swoją tablicę.
        const contract = board?.contracts.find(item => item.id === board.topics.find(topic => topic.id === selected)?.contractId);
        go({ widok: next, ...(!next && contract && { projekt: contract.projectOurId }) });
    }
    /** Lista notatek należy do projektu z adresu, więc cudzy projekt otwiera się razem ze swoją tablicą. */
    const openNotes = (ourId = projectId) => go({ ...NO_PANEL, notatki: "1", ...(ourId !== projectId && { projekt: ourId, widok: undefined }) });
    const open: Open = {
        topic: openTopic, feed: openContract, notes: () => openNotes(), create: () => openSide({ kind: "new" }), assign: letter => openSide({ kind: "assign", letter }),
        item: (item: Item, done) => {
            if (item.topicId) openTopic(item.topicId);
            else if (item.letter) openSide({ kind: "assign", letter: item.letter });
            else openSide({ kind: done ? "done" : "step", step: item.step! });
        },
    };
    const take: Take = { onTopic: id => openTopic(id), onStale: reload, onTaken: message => { setNotice(message); reload(); items.refresh(); } };
    const savedTopic = (id: number, message: string) => { reload(); dirty.current = false; openTopic(id); setNotice(message); };

    // --- Piętra panelu ---
    const rows = useRef(new Map<string, FeedRow>());
    /** Pozycja, z której otwarto wysyłkę: z niej jest umowa i sprawa w nagłówku. */
    const dispatchRows = useRef(new Map<number, FeedRow>());
    const openDispatch = (id: number, row?: FeedRow) => { if (row) dispatchRows.current.set(id, row); clearMessage(); change({ wysylka: String(id) }); };
    const [, redraw] = useState(0);
    const { items, message, clearMessage, notice: sendNotice, clearNotice } = useItems({
        board, open: !!(contractId || selected || itemKey), place: url.toString(), openDispatch,
        onOpen: row => { rows.current.set(row.key, row); change({ pismo: row.key, wysylka: undefined }); },
        onGone: () => { if (itemKey) change({ pismo: undefined }); },
        onChanged: () => { setNotice(""); reload(); },
        openTopic: id => openTopic(id, false, { umowa: params.get("umowa") ?? undefined }),
    });
    const topicContract = [...board?.topics ?? [], ...board?.closedTopics ?? []].find(topic => topic.id === selected);
    const shownContract = board?.contracts.find(contract => contract.id === (contractId ?? topicContract?.contractId));
    const itemRow = itemKey ? rows.current.get(itemKey) : undefined;
    const dispatchRow = dispatchId ? dispatchRows.current.get(dispatchId) ?? itemRow : undefined;
    const panelProject = shownContract?.projectOurId ?? projectId;
    // Każde piętro zostaje zamontowane pod następnym, więc powrót trafia w ten sam wiersz i przewinięcie.
    const floors = side ? [] : [
        allNotes && { key: "notes", label: "Notatki projektu", node: <PanelFrame title="Notatki projektu" context={`${projectId} · cały projekt i jego tematy`} onClose={closePanel}>
            <Notes key={projectId} project={projectId} place="p" label="Cały projekt" onTopic={id => openTopic(id)} /></PanelFrame> },
        contractId && { key: "contract-" + contractId, label: "", node: <ContractItems key={contractId} contractId={contractId} name={shownContract && contractName(shownContract)} items={items} onClose={closePanel}
            show={params.get("pisma") ?? ""} onShow={key => change({ pisma: SHOW.some(([known]) => known === key) ? key : undefined }, true)} /> },
        selected && { key: `topic-${selected}|${editNow}`, label: topicContract?.title ?? "Temat", node: <TopicPanel id={selected} board={board} today={today} startEditing={editNow} items={items} onOpen={id => openTopic(id)}
            onContract={(id, loose) => openContract(id, loose ? "bez-sprawy" : undefined)} onNotes={openNotes} onChanged={() => { setNotice(""); reload(); }} onClose={closePanel} formOpen={closeForm} /> },
        itemKey && { key: itemKey, label: itemRow ? rowName(itemRow) : "Pismo lub mail", node: <ItemPreview itemKey={itemKey} known={itemRow} notice={sendNotice} items={items} onNoticeClose={clearNotice} onClose={closePanel}
            onRow={row => { rows.current.set(row.key, row); redraw(n => n + 1); }} /> },
        dispatchId && { key: "dispatch-" + dispatchId, label: "Mail", node: <DispatchEditor id={dispatchId} leave={draftLeave} onDiscarded={() => setBlocked(undefined)} onClose={closePanel} onRemoved={() => change({ wysylka: undefined })}
            tools={itemKey && <button type="button" className="panel-ghost" onClick={up}>{itemKey.startsWith("letter") ? "Wróć do pisma" : "Wróć do maila"}</button>}
            onLoaded={() => { if (document.activeElement === document.body) focusPanel(); }} context={dispatchRow && <PanelPlace row={dispatchRow} />} /> },
    ].filter((floor): floor is { key: string; label: string; node: JSX.Element } => !!floor);
    const path = [
        panelProject && { label: panelProject, go: closePanel },
        shownContract && !allNotes && { label: contractName(shownContract), go: () => openContract(shownContract.id), here: floors.length === 1 && !!contractId },
        ...floors.filter(floor => floor.label).map(floor => ({ label: floor.label, go: () => { clearMessage(); clearNotice(); change({ ...(floor.key !== itemKey && { pismo: undefined }), wysylka: undefined }); }, here: floor === floors[floors.length - 1] })),
    ].filter((step): step is { label: string; go: () => void; here?: boolean } => !!step);

    // --- Fokus i Escape ---
    const list = useRef<HTMLElement>(null);
    const aside = useRef<HTMLElement>(null);
    const panelKey = side ? side.kind : floors[floors.length - 1]?.key;
    const floorFocus = useRef(new Map<string, HTMLElement>());
    const topicWidth = usePanelWidth("ps-topics-panel", 27);
    const letterWidth = usePanelWidth("ps-topics-letter-panel", 40);
    // Pismo i mail czyta się w szerszym panelu; temat zachowuje swoją szerokość.
    const letterOpen = !side && !!(itemKey || dispatchId);
    const [width, setWidth] = letterOpen ? letterWidth : topicWidth;
    const focusPanel = () => aside.current?.querySelector<HTMLElement>("#panel-title")?.focus({ preventScroll: true });
    const [wide, setWide] = useState(false);
    const before = useRef<HTMLElement | null>();
    useEffect(() => {
        if (panelKey) {
            const kept = floorFocus.current.get(panelKey);
            if (kept?.isConnected) kept.focus({ preventScroll: true }); else focusPanel();
        }
        else if (before.current) {
            const { topic } = before.current.dataset;
            (before.current.isConnected ? before.current : list.current?.querySelector<HTMLElement>(`[data-topic="${topic}"]`))?.focus({ preventScroll: true });
        }
    }, [panelKey]);
    const escape = useRef<() => void>();
    escape.current = panelKey ? () => {
        if (closeForm.current && !itemKey && !dispatchId) { if (leave()) closeForm.current(); }
        else if (full) setWide(false);
        else up();
    } : undefined;
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || !escape.current || hasOpenOverlay()) return;
            event.preventDefault();
            escape.current();
        };
        document.addEventListener("keydown", onKey, true);
        return () => document.removeEventListener("keydown", onKey, true);
    }, []);
    const narrow = useNarrow();
    const full = wide && !narrow && !!panelKey;
    const covered = (narrow || full) && !!panelKey;
    useLayoutEffect(() => { list.current?.toggleAttribute("inert", covered); }, [covered]);
    const split = useRef<HTMLDivElement>(null);
    const top = useSplitTop(split);

    const leads = useMemo(() => [...new Map(board?.topics.flatMap(topic => topic.leadPersonId ? [[topic.leadPersonId, topic.leadName ?? ""] as const] : [])).entries()].sort((a, b) => a[1].localeCompare(b[1], "pl")), [board]);
    const shownTopics = board && !view ? visibleTopics(board, scope) : [];
    const shownItems = board && view ? visibleItems(board, scope) : [];
    const count = (ids: (number | undefined)[]) => new Set(ids).size;
    const projectOf = new Map(board?.contracts.map(contract => [contract.id, contract.projectOurId]));
    const summary = !board ? "" : view ? `${counted.items(shownItems.length)} · ${counted.projects(new Set([...shownItems, ...(view === "osoby" ? visibleTopics(board, scope) : [])].map(item => projectOf.get(item.contractId))).size)}`
        : `${counted.openTopics(shownTopics.length)} · ${counted.contracts(count(shownTopics.map(topic => topic.contractId)))}`;
    const favorite = favorites.items?.find(item => item.ourId === projectId);
    const project = projectId ? favorite ?? { id: 0, ourId: projectId, ...board?.projects.find(item => item.ourId === projectId) } : null;

    // Otwarcie panelu rysuje ekran kilka razy z rzędu; tablica i wybór projektu zmieniają się tylko ze swoimi danymi.
    const latest = useRef({ open, go });
    latest.current = { open, go };
    const boardTopic = side ? undefined : selected;
    // Najpierw rysuje się pismo, a tablica składa terminy zaraz po nim.
    const boardLetter = useDeferredValue(letterOpen);
    const boardView = useMemo(() => {
        const now = () => latest.current.open;
        return board && !view && !planning && <TopicsBoard key={projectId} board={board} scope={{ filter, lead, me }} selected={boardTopic} letterOpen={boardLetter} allClosed={allClosed} onAllClosed={() => setClosedOf(projectId)}
            open={{ topic: (...args) => now().topic(...args), item: (...args) => now().item(...args), assign: letter => now().assign(letter), create: () => now().create(), feed: id => now().feed(id), notes: () => now().notes() }} />;
    }, [board, view, planning, projectId, filter, lead, me, boardTopic, boardLetter, allClosed]);
    const picker = useMemo(() => <ProjectPicker required project={project} favorites={favorites} onPick={picked => { if (picked) latest.current.go({ ...NO_PANEL, projekt: picked.ourId }); }} />,
        [project?.id, project?.ourId, project?.alias, project?.name, favorites.items, favorites.busy]);

    const needsFavorites = view ? !whole : !projectId;
    const state = error?.status === 403 ? <div className="feed-empty" role="alert"><h2>Brak uprawnień</h2><p>Nie masz dostępu do tematów tego projektu. Może go nadać administrator.</p></div>
        : error && !board ? <div className="feed-empty" role="alert"><h2>Nie udało się wczytać tematów</h2><p>{error.status && error.status < 500 ? error.message : "Sprawdź połączenie i spróbuj ponownie."}</p>
            <div><button type="button" className={button.primary} onClick={reload}>Ponów</button></div></div>
        : favorites.items && !favorites.items.length && needsFavorites ? <div className="feed-empty"><h2>Nie masz ulubionych projektów</h2>
            <p>{view ? "Ten widok zbiera kroki z ulubionych projektów. Otwórz projekt na tablicy i oznacz go gwiazdką." : "Wybierz projekt powyżej. Gwiazdka obok pola doda go do ulubionych i następnym razem otworzy się od razu."}</p>
            {view && <div><button type="button" className={button.primary} onClick={() => show("")}>Przejdź do tablicy</button> <button type="button" className={button.outline} onClick={() => go({ zakres: "wszystkie" })}>Pokaż wszystkie projekty</button></div>}</div>
        : !board && !(favorites.error && !favorites.items && needsFavorites) ? <p role="status" className="feed-empty">Wczytuję tematy…</p> : null;

    const sidePanel = side && board && (side.kind === "new" ? <PanelFrame title="Nowy temat" onClose={closePanel}>
        <TopicForm board={board} letter={side.letter} contracts={board.contracts.filter(contract => !side.letter || contract.projectOurId === projectOf.get(side.letter.contractId))}
            onCancel={closePanel} onStale={reload} onSaved={topic => savedTopic(topic.id, "Dodano temat.")} /></PanelFrame>
        : side.kind === "assign" ? <PanelFrame title="Pismo bez tematu" onClose={closePanel}>
            <AssignLetter letter={side.letter} board={board} onNew={() => setSide({ kind: "new", letter: side.letter })} onCancel={closePanel} onStale={reload} onSaved={id => savedTopic(id, "Przypisano pismo.")} /></PanelFrame>
        : <PanelFrame title="Krok umowy bez tematu" context={(() => { const contract = board.contracts.find(item => item.id === side.step.contractId); return contract && contractName(contract); })()} onClose={closePanel}>
            {(() => {
                const form = { onCancel: closePanel, onStale: reload, onSaved: (message: string) => { reload(); dirty.current = false; setSide(undefined); setNotice(message); } };
                return side.kind === "done" ? <DoneForm step={side.step} today={today} {...form} /> : <StepForm step={side.step} contractId={side.step.contractId} letters={[]} {...form} />;
            })()}</PanelFrame>);

    return <DirtyContext.Provider value={dirty}><AgentProvider value={{ choice: agent, setChoice: setAgent, denied: access.state === "denied" }}>
        <main ref={split as React.RefObject<HTMLElement> as React.RefObject<HTMLDivElement>} className={"feed-split tw-font-ps tw-text-ps-text" + (panelKey ? " open" : "")}
            style={{ "--feed-top": top + "px" } as React.CSSProperties}><DictationProvider project={panelProject} board={board} onShow={(ourId, place) => { if (place === "p") openNotes(ourId); else openTopic(Number(place.slice(1))); }}>
            <section ref={list} className="feed-pane tw-bg-ps-surface-subtle" aria-label="Tematy projektów" onFocus={event => { if (event.target.dataset.topic || !panelKey) before.current = event.target; }}>
                {planning && notice && <p role="status" className="feed-message">{notice}</p>}
                {planning ? <PlanningView projectId={projectId} board={board} onRetry={error && reload} selected={side ? undefined : selected} letterOpen={letterOpen} open={open} take={take} allClosed={allClosed} onAllClosed={() => setClosedOf(projectId)} onLeave={() => go({ widok: undefined })}
                    onProject={(ourId, replace) => { if (replace) change({ projekt: ourId }, true); else go({ ...NO_PANEL, projekt: ourId }); }} /> : <>
                <div className="feed-tools tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-bg-ps-surface !tw-px-[24px]">
                    <div className="feed-line">
                        <ScreenTitle title="Tematy projektów" />
                        <ViewSwitch view={view} onChange={show} />
                        <span className="push feed-muted">{longDay(today)}</span>
                        <button type="button" className={button.outline} onClick={() => go({ ...NO_PANEL, widok: "planowanie", projekt: undefined, filtr: undefined, prowadzi: undefined })}>Planowanie</button>
                    </div>
                    <div className="feed-line">
                        {view ? <div className="feed-segments" role="group" aria-label="Projekty">
                            <button type="button" aria-pressed={!whole} onClick={() => go({ zakres: undefined })}>Moje projekty ({favoriteIds.length})</button>
                            <button type="button" aria-pressed={whole} onClick={() => go({ zakres: "wszystkie" })}>Wszystkie projekty</button></div>
                            : picker}
                        <FavoriteProjects project={view ? null : project} favorites={favorites} onPick={picked => { if (picked) go({ ...NO_PANEL, widok: undefined, projekt: picked.ourId }); }} />
                    </div>
                    <div className="feed-line">
                        <div className="feed-segments max-sm:[&>button]:tw-whitespace-nowrap max-sm:[&>button]:!tw-px-ps-8 max-sm:[&>button]:tw-text-ps-sm" role="group" aria-label="Filtr">{FILTERS.map(([key, value, name]) => <button key={key} type="button" aria-pressed={value === filter} onClick={() => go({ filtr: key })}>{name}</button>)}</div>
                        <label className="tw-inline-flex tw-items-center tw-gap-ps-8">Prowadzi
                            <select className="feed-button" value={leadParam ?? ""} onChange={event => go({ prowadzi: event.target.value })}>
                                <option value="">Wszyscy</option><option value="nikt">Nikt</option>
                                {lead && !leads.some(([id]) => id === lead) && <option value={lead}>Wybrana osoba</option>}
                                {leads.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                            </select></label>
                        <span className="push feed-muted" role="status">{summary}</span>
                    </div>
                </div>
                {notice && <p role="status" className="feed-message">{notice}</p>}
                {error && board && error.status !== 403 && <p role="alert" className="feed-message feed-due">Nie udało się odświeżyć tablicy, widzisz poprzedni stan. <button type="button" className="feed-link" onClick={reload}>Ponów</button></p>}
                {state ?? (board && (view === "daty" ? <ByDate board={board} scope={scope} selected={selected} onOpen={open.item} onTopic={take.onTopic} />
                    : view === "osoby" ? <ByPerson board={board} scope={scope} selected={selected} onOpen={open.item} {...take} />
                    : boardView))}
                </>}
            </section>
            {panelKey && <aside ref={aside} className={"feed-side" + (full ? " full" : "")} style={{ "--feed-panel": width + "%" } as React.CSSProperties} {...(side ? { "aria-labelledby": "panel-title" } : { "aria-label": path[path.length - 1]?.label ?? "Panel" })}>
                {!narrow && !full && <Resizer width={width} setWidth={setWidth} />}
                {side ? sidePanel : <>
                    <nav className="panel-path" aria-label="Miejsce w projekcie">
                        <button type="button" className="panel-ghost" aria-label={floors.length > 1 ? "Wróć piętro wyżej" : "Wróć do tablicy"} onClick={up}>←</button>
                        <ol>{path.map((step, index) => <li key={index}>{step.here ? <span aria-current="page" title={step.label}>{step.label}</span>
                            : <button type="button" className="feed-link" title={step.label} onClick={step.go}>{step.label}</button>}</li>)}</ol>
                        {!narrow && <button type="button" className="panel-ghost" aria-pressed={full} aria-label="Cały ekran" title={full ? "Zmniejsz panel" : "Cały ekran"} onClick={() => setWide(!full)}><Icon name="full" /></button>}
                    </nav>
                    {message && <p role={message.failed ? "alert" : "status"} className={"feed-message panel-message" + (message.failed ? " feed-due" : "")}>{message.text}</p>}
                    {blockedNotice}
                    <OpenDispatch value={openDispatch}><div className="feed-layers">{[...floors].reverse().map((floor, index) => <div key={floor.key} className="feed-layer" ref={layer => { layer?.toggleAttribute("inert", index > 0); }}
                        onFocus={event => { floorFocus.current.set(floor.key, event.target as HTMLElement); }}>{floor.node}</div>)}</div></OpenDispatch>
                </>}
            </aside>}
        </DictationProvider></main>
    </AgentProvider></DirtyContext.Provider>;
}
