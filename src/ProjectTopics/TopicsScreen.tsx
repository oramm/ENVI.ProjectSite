import { ScreenTitle } from "../React/MainWindow/ScreenTitle";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PanelFrame } from "../Correspondence/PanelFrame";
import { FavoriteProjects, ProjectPicker, useFavorites } from "../Correspondence/ProjectBar";
import { useNarrow, useSplitTop } from "../Correspondence/splitLayout";
import MainSetup from "../React/MainSetupReact";
import { useSbAccess } from "../SecondBrain/sbAccessApi";
import { contractName, counted, longDay, warsawDay } from "./boardText";
import { Filter, Item, Lead, Scope, visibleItems, visibleTopics } from "./boardView";
import { PlanningView } from "./PlanningView";
import { ByDate, ByPerson } from "./StepLists";
import { AssignLetter, DirtyContext, DoneForm, StepForm, TopicForm } from "./TopicForms";
import { TopicPanel } from "./TopicPanel";
import { Open, TopicsBoard } from "./TopicsBoard";
import type { BoardLetter, Step } from "./topicsApi";
import { AgentProvider, button, useStored } from "./ui";
import { useBoard } from "./useBoard";
import "../Correspondence/FeedScreen.css";

const VIEWS = [["", "Tablica"], ["daty", "Według daty"], ["osoby", "Według osób"]] as const;
const FILTERS = [["", "all", "Wszystkie"], ["moj-ruch", "mine", "Mój ruch"], ["czekamy", "waiting", "Czekamy"], ["po-terminie", "overdue", "Po terminie"]] as const;
/** Panel inny niż otwarta sprawa (ta jest w adresie). */
type Side = { kind: "new"; letter?: BoardLetter } | { kind: "assign"; letter: BoardLetter } | { kind: "step" | "done"; step: Step };

export function TopicsScreen() {
    const [params, setParams] = useSearchParams();
    const view = VIEWS.find(([key]) => key === params.get("widok"))?.[0] ?? "";
    const planning = params.get("widok") === "planowanie";
    const projectId = params.get("projekt") ?? "";
    const filter: Filter = FILTERS.find(([key]) => key === params.get("filtr"))?.[1] ?? "all";
    const leadParam = params.get("prowadzi");
    const lead: Lead = leadParam === "nikt" ? null : Number(leadParam) || undefined;
    const selected = Number(params.get("sprawa")) || undefined;
    const me = MainSetup.currentUser?.enviId;
    const scope: Scope = { filter, lead, me };
    const change = (next: Record<string, string | undefined>, replace = false) => setParams(now => {
        const all = new URLSearchParams(now);
        for (const [key, value] of Object.entries(next)) if (value) all.set(key, value); else all.delete(key);
        return all;
    }, { replace });

    const favorites = useFavorites(true);
    const favoriteIds = favorites.items?.map(item => item.ourId) ?? [];
    // Starsze zamknięte dotyczą projektu, dla którego ktoś je rozwinął.
    const [closedOf, setClosedOf] = useState("");
    const allClosed = !view && !!projectId && closedOf === projectId;
    const { data: board, error, reload } = useBoard(view ? favoriteIds : projectId ? [projectId] : [], allClosed);
    const today = board?.today ?? warsawDay(new Date());
    const [agent, setAgent] = useStored("ps-topics-agent", "claude");
    const access = useSbAccess(true);

    const [side, setSide] = useState<Side>();
    const [editNow, setEditNow] = useState(false);
    const [notice, setNotice] = useState("");
    const dirty = useRef(false);
    const closeForm = useRef<() => void>();
    const leave = () => !dirty.current || window.confirm("Masz niezapisany tekst. Porzucić go?");

    useEffect(() => { document.title = "Sprawy projektów"; }, []);
    const firstFavorite = favoriteIds[0];
    useEffect(() => { if (!planning && !view && !projectId && firstFavorite) change({ projekt: firstFavorite }, true); }, [planning, view, projectId, firstFavorite]);

    // --- Przechodzenie między widokami ---
    function go(next: Record<string, string | undefined>) {
        if (!leave()) return;
        setSide(undefined);
        setNotice("");
        change(next);
    }
    function openTopic(id: number, edit = false) {
        if (!leave()) return;
        setSide(undefined);
        setEditNow(edit);
        setNotice("");
        change({ sprawa: String(id) });
    }
    function openSide(next: Side) {
        if (!leave()) return;
        change({ sprawa: undefined });
        setSide(next);
        setNotice("");
    }
    function closePanel() {
        if (!leave()) return;
        setSide(undefined);
        change({ sprawa: undefined });
    }
    function show(next: string) {
        // Otwarta sprawa z innego projektu zabiera ze sobą swoją tablicę.
        const contract = board?.contracts.find(item => item.id === board.topics.find(topic => topic.id === selected)?.contractId);
        go({ widok: next, ...(!next && contract && { projekt: contract.projectOurId }) });
    }
    const open: Open = {
        topic: openTopic, create: () => openSide({ kind: "new" }), assign: letter => openSide({ kind: "assign", letter }),
        item: (item: Item, done) => {
            if (item.topicId) openTopic(item.topicId);
            else if (item.letter) openSide({ kind: "assign", letter: item.letter });
            else openSide({ kind: done ? "done" : "step", step: item.step! });
        },
    };
    const savedTopic = (id: number, message: string) => { reload(); dirty.current = false; openTopic(id); setNotice(message); };

    // --- Fokus i Escape ---
    const list = useRef<HTMLElement>(null);
    const aside = useRef<HTMLElement>(null);
    const panelKey = side ? side.kind : selected ? "topic-" + selected : undefined;
    const before = useRef<HTMLElement | null>();
    useEffect(() => {
        if (panelKey) aside.current?.querySelector<HTMLElement>("#panel-title")?.focus({ preventScroll: true });
        else if (before.current) {
            const { topic } = before.current.dataset;
            (before.current.isConnected ? before.current : list.current?.querySelector<HTMLElement>(`[data-topic="${topic}"]`))?.focus({ preventScroll: true });
        }
    }, [panelKey]);
    const escape = useRef<() => void>();
    escape.current = panelKey ? () => {
        if (closeForm.current) { if (leave()) closeForm.current(); }
        else closePanel();
    } : undefined;
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || !escape.current || document.querySelector(".modal.show, .dropdown-menu.show, .popover")) return;
            event.preventDefault();
            escape.current();
        };
        document.addEventListener("keydown", onKey, true);
        return () => document.removeEventListener("keydown", onKey, true);
    }, []);
    const narrow = useNarrow();
    const covered = narrow && !!panelKey;
    useLayoutEffect(() => { list.current?.toggleAttribute("inert", covered); }, [covered]);
    const split = useRef<HTMLDivElement>(null);
    const top = useSplitTop(split);

    const leads = useMemo(() => [...new Map(board?.topics.flatMap(topic => topic.leadPersonId ? [[topic.leadPersonId, topic.leadName ?? ""] as const] : [])).entries()].sort((a, b) => a[1].localeCompare(b[1], "pl")), [board]);
    const shownTopics = board && !view ? visibleTopics(board, scope) : [];
    const shownItems = board && view ? visibleItems(board, scope) : [];
    const count = (ids: (number | undefined)[]) => new Set(ids).size;
    const projectOf = new Map(board?.contracts.map(contract => [contract.id, contract.projectOurId]));
    const summary = !board ? "" : view ? `${counted.steps(shownItems.length)} · ${counted.projects(new Set(shownItems.map(item => projectOf.get(item.contractId))).size)}`
        : `${counted.ledTopics(shownTopics.length)} · ${counted.contracts(count(shownTopics.map(topic => topic.contractId)))}`;
    const favorite = favorites.items?.find(item => item.ourId === projectId);
    const project = projectId ? favorite ?? { id: 0, ourId: projectId, ...board?.projects.find(item => item.ourId === projectId) } : null;

    const state = error?.status === 403 ? <div className="feed-empty" role="alert"><h2>Brak uprawnień</h2><p>Nie masz dostępu do spraw tego projektu. Może go nadać administrator.</p></div>
        : error && !board ? <div className="feed-empty" role="alert"><h2>Nie udało się wczytać spraw</h2><p>{error.status && error.status < 500 ? error.message : "Sprawdź połączenie i spróbuj ponownie."}</p>
            <div><button type="button" className={button.primary} onClick={reload}>Ponów</button></div></div>
        : favorites.items && !favorites.items.length && (view || !projectId) ? <div className="feed-empty"><h2>Nie masz ulubionych projektów</h2>
            <p>{view ? "Ten widok zbiera kroki z ulubionych projektów. Otwórz projekt na tablicy i oznacz go gwiazdką." : "Wybierz projekt powyżej. Gwiazdka obok pola doda go do ulubionych i następnym razem otworzy się od razu."}</p>
            {view && <div><button type="button" className={button.primary} onClick={() => show("")}>Przejdź do tablicy</button></div>}</div>
        : !board && !(favorites.error && !favorites.items && (view || !projectId)) ? <p role="status" className="feed-empty">Wczytuję sprawy…</p> : null;

    const sidePanel = side && board && (side.kind === "new" ? <PanelFrame title="Nowa sprawa" onClose={closePanel}>
        <TopicForm board={board} letter={side.letter} contracts={board.contracts.filter(contract => !side.letter || contract.projectOurId === projectOf.get(side.letter.contractId))}
            onCancel={closePanel} onStale={reload} onSaved={topic => savedTopic(topic.id, "Dodano sprawę.")} /></PanelFrame>
        : side.kind === "assign" ? <PanelFrame title="Pismo bez sprawy" onClose={closePanel}>
            <AssignLetter letter={side.letter} board={board} onNew={() => setSide({ kind: "new", letter: side.letter })} onCancel={closePanel} onStale={reload} onSaved={id => savedTopic(id, "Przypisano pismo.")} /></PanelFrame>
        : <PanelFrame title="Krok umowy bez sprawy" context={(() => { const contract = board.contracts.find(item => item.id === side.step.contractId); return contract && contractName(contract); })()} onClose={closePanel}>
            {(() => {
                const form = { onCancel: closePanel, onStale: reload, onSaved: (message: string) => { reload(); dirty.current = false; setSide(undefined); setNotice(message); } };
                return side.kind === "done" ? <DoneForm step={side.step} today={today} {...form} /> : <StepForm step={side.step} contractId={side.step.contractId} letters={[]} {...form} />;
            })()}</PanelFrame>);

    return <DirtyContext.Provider value={dirty}><AgentProvider value={{ choice: agent, setChoice: setAgent, denied: access.state === "denied" }}>
        <main ref={split as React.RefObject<HTMLElement> as React.RefObject<HTMLDivElement>} className={"feed-split tw-font-ps tw-text-ps-text" + (panelKey ? " open" : "")}
            style={{ "--feed-top": top + "px", "--feed-panel": "27%" } as React.CSSProperties}>
            <section ref={list} className="feed-pane tw-bg-ps-surface-subtle" aria-label="Sprawy projektów" onFocus={event => { if (event.target.dataset.topic || !panelKey) before.current = event.target; }}>
                {planning ? <PlanningView projectId={projectId} board={board} onRetry={error && reload} selected={side ? undefined : selected} onTopic={openTopic} onLeave={() => go({ widok: undefined })}
                    onProject={(ourId, replace) => { if (replace) change({ projekt: ourId }, true); else go({ projekt: ourId, sprawa: undefined }); }} /> : <>
                <div className="feed-tools tw-border-0 tw-border-b tw-border-solid tw-border-ps-border tw-bg-ps-surface !tw-px-[24px]">
                    <div className="feed-line">
                        <ScreenTitle title="Sprawy projektów" />
                        <div className="feed-segments" role="group" aria-label="Widok">{VIEWS.map(([key, name]) => <button key={key} type="button" aria-pressed={key === view} onClick={() => { if (key !== view) show(key); }}>{name}</button>)}</div>
                        <span className="push feed-muted">{longDay(today)}</span>
                        <button type="button" className={button.outline} onClick={() => go({ widok: "planowanie", projekt: undefined, sprawa: undefined, filtr: undefined, prowadzi: undefined })}>Planowanie</button>
                    </div>
                    <div className="feed-line">
                        {view ? <b className="tw-font-ps-semibold">Wszystkie ulubione ({favoriteIds.length})</b>
                            : <ProjectPicker required project={project} favorites={favorites} onPick={picked => { if (picked) go({ projekt: picked.ourId, sprawa: undefined }); }} />}
                        <FavoriteProjects project={view ? null : project} favorites={favorites} onPick={picked => { if (picked) go({ widok: undefined, projekt: picked.ourId, sprawa: undefined }); }} />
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
                {state ?? (board && (view === "daty" ? <ByDate board={board} scope={scope} selected={selected} onOpen={open.item} />
                    : view === "osoby" ? <ByPerson board={board} scope={scope} selected={selected} onOpen={open.item} />
                    : <TopicsBoard key={projectId} board={board} scope={scope} selected={side ? undefined : selected} open={open} allClosed={allClosed} onAllClosed={() => setClosedOf(projectId)} />))}
                </>}
            </section>
            {panelKey && <aside ref={aside} className="feed-side" aria-labelledby="panel-title">
                {side ? sidePanel : <TopicPanel key={`${selected}|${editNow}`} id={selected!} board={board} today={today} startEditing={editNow} onOpen={openTopic} onChanged={() => { setNotice(""); reload(); }} onClose={closePanel} formOpen={closeForm} />}
            </aside>}
        </main>
    </AgentProvider></DirtyContext.Provider>;
}
