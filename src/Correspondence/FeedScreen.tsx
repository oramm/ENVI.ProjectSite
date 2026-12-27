import { ScreenTitle } from "../React/MainWindow/ScreenTitle";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Dropdown, Form } from "react-bootstrap";
import { FieldValues, useForm } from "react-hook-form";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { IncomingLetterAddNewModalButton, OurLetterAddNewModalButton } from "../Letters/LettersList/Modals/LetterModalButtons";
import { formatDate } from "../Letters/LettersList/LetterRowContent";
import MainSetup from "../React/MainSetupReact";
import { psButtonClass } from "../View/psAppearance";
import { fetchSyncStatus, formatSyncTime, MailboxSyncStatus, setAutoSync, setMessageHidden, syncLabel, syncMailboxes } from "./correspondenceApi";
import CorrespondencePage from "./CorrespondencePage";
import { Dispatch, dispatchApi, dispatchError, ReplyKind } from "./dispatchApi";
import { DispatchEditor, LeaveDraft } from "./DispatchEditor";
import { NewMessage } from "./DraftActions";
import { FeedRow, fetchFeed, LetterRow, RegisterLetter, RelatedMode, rowDelivery } from "./feed";
import { PanelPlace, projectOf } from "./FeedContext";
import { FeedActions, FeedItem } from "./FeedItem";
import { RowPreview, SendNotice, SendProblem } from "./FeedPanel";
import { defaultFilters, FeedTools, hasDates, rememberFilters, savedFilters, toCriteria, View } from "./FeedTools";
import { isApproved, isSent, letterNumber, plural, relatedTo } from "./feedText";
import { useMailAccess } from "./MailAccess";
import { OpenDispatch, PanelFrame } from "./PanelFrame";
import type { Project } from "./ProjectBar";
import { useNarrow, useSplitTop } from "./splitLayout";
import { useFeed } from "./useFeed";
import "./FeedScreen.css";

/** Adres ekranu: rejestr, dawna „Korespondencja” z zakładką w `folder` albo odnośnik do jednej wysyłki. */
export function FeedScreen() {
    const [params] = useSearchParams();
    const { id } = useParams();
    const { access, refresh } = useMailAccess();
    const folder = params.get("folder");
    if (["mailboxId", "contractId", "projectOurId", "caseId"].some(key => params.has(key)) || folder === "INBOX" || folder === "SENT") {
        if (typeof access === "number") return <CorrespondencePage />;
        return <main className="container">{access === "loading" ? <p role="status">Sprawdzam dostęp do poczty…</p>
            : access === "error" ? <p role="alert">Nie udało się sprawdzić dostępu do poczty. <button onClick={refresh}>Ponów</button></p>
            : <p>Brak dostępu do poczty.</p>}</main>;
    }
    return <LettersScreen key={`${folder}|${id}`} folder={folder} dispatchId={Number(id) || undefined} />;
}

type Panel = { row?: FeedRow } & (
    | { kind: "row"; row: FeedRow; assignCase?: boolean }
    | { kind: "dispatch"; id: number; full?: boolean; route?: boolean }
    | { kind: "notice"; row: LetterRow; problem: SendProblem }
);
const PANEL_WIDTH = "ps-letters-panel";
const savedWidth = () => { try { return Number(localStorage.getItem(PANEL_WIDTH)) || 43; } catch { return 43; } };
const MIN_PANEL = 420;
const MIN_LIST = 500;
/** shortcut: przy kilku tysiącach wierszy ekran zacina się na sekundy; więcej dopiero po rysowaniu samych widocznych wierszy. */
const LOAD_ALL_LIMIT = 1000;

/** Uchwyt między listą a panelem. Szerokość w procentach zostaje w tej przeglądarce. */
function Resizer({ width, setWidth }: { width: number; setWidth: (width: number) => void }) {
    const handle = useRef<HTMLDivElement>(null);
    function apply(percent: number) {
        const total = handle.current?.closest(".feed-split")?.clientWidth || 1440;
        const next = Math.round(Math.max(MIN_PANEL / total * 100, Math.min((total - MIN_LIST) / total * 100, percent)) * 10) / 10;
        setWidth(next);
        try { localStorage.setItem(PANEL_WIDTH, String(next)); } catch { /* Szerokość obowiązuje do końca wizyty. */ }
    }
    return <div ref={handle} className="feed-resizer" role="separator" aria-orientation="vertical" aria-label="Szerokość panelu" title="Przeciągnij, aby zmienić szerokość"
        tabIndex={0} aria-valuenow={Math.round(width)} aria-valuemin={0} aria-valuemax={100}
        onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerMove={event => {
            const box = event.currentTarget.hasPointerCapture(event.pointerId) && event.currentTarget.closest(".feed-split")?.getBoundingClientRect();
            if (box) apply((box.right - event.clientX) / box.width * 100);
        }}
        onKeyDown={event => {
            const step = { ArrowLeft: 2, ArrowRight: -2 }[event.key];
            if (step) { event.preventDefault(); apply(width + step); }
        }}><i /></div>;
}

/** Które skrzynki serwer pobiera sam i kiedy ostatnio; administrator i kierownik ENVI tu to przełączają. */
function MailboxesMenu({ boxes, onOpen }: { boxes: MailboxSyncStatus[]; onOpen: () => Promise<unknown> }) {
    const canSwitch = MainSetup.isRoleAllowed(MainSetup.ADMIN_PANEL_ROLES);
    const [saving, setSaving] = useState<number>();
    const [failed, setFailed] = useState<{ id: number; message: string }>();
    async function toggle(box: MailboxSyncStatus) {
        if (saving !== undefined) return;
        setSaving(box.id);
        setFailed(undefined);
        try { await setAutoSync(box.id, !box.autoSync); await onOpen(); }
        catch (error) { setFailed({ id: box.id, message: error instanceof Error ? error.message : "Nie udało się zapisać zmiany." }); }
        finally { setSaving(undefined); }
    }
    const auto = boxes.filter(box => box.autoSync);
    const runs = auto.map(box => box.lastSuccessAt).filter((run): run is string => !!run).sort();
    return <Dropdown align="end" onToggle={open => { if (open) void onOpen(); }}>
        <Dropdown.Toggle as="button" type="button" bsPrefix="feed-link feed-boxes">
            Pobierane automatycznie: {auto.length} z {boxes.length}{runs.length > 0 && ` · ${formatSyncTime(new Date(runs[0]))}`}
        </Dropdown.Toggle>
        <Dropdown.Menu className="feed-menu" as="ul" aria-label="Pobieranie poczty">
            {boxes.map(box => <li key={box.id}>
                <b>{box.address}</b>{box.projectOurId && <span className="feed-muted"> · {box.projectOurId}</span>}
                <div className="feed-muted">{syncLabel(box)}</div>
                {canSwitch && <Form.Check type="switch" id={`auto-sync-${box.id}`} label="Pobieraj automatycznie" aria-label={`Pobieraj automatycznie ${box.address}`}
                    checked={!!box.autoSync} aria-busy={saving === box.id} onChange={() => void toggle(box)} />}
                {failed?.id === box.id && <div className="feed-due" role="alert">{failed.message}</div>}
                {box.error && <div className="feed-due">Błąd: {box.error}</div>}
            </li>)}
        </Dropdown.Menu>
    </Dropdown>;
}

function LettersScreen({ folder, dispatchId }: { folder: string | null; dispatchId?: number }) {
    const { access, refresh: retryAccess, refreshFailed, draftCount } = useMailAccess();
    const mail = typeof access === "number";
    const readOnly = MainSetup.isRoleAllowed(MainSetup.LETTERS_READ_ONLY_ROLES);
    const navigate = useNavigate();
    const narrow = useNarrow();

    const [applied, setApplied] = useState<FieldValues>(() => ({ ...savedFilters(), ...(folder === "ATTENTION" && { attention: true }) }));
    const form = useForm<FieldValues>({ defaultValues: applied });
    const [view, setView] = useState<View>(folder === "DRAFTS" || folder === "HIDDEN" || folder === "TRASH" ? folder : "ALL");
    const criteria = useMemo(() => toCriteria(applied, view), [applied, view]);
    const feed = useFeed(criteria);
    const [related, setRelated] = useState<{ row: FeedRow; mode: RelatedMode }>();
    const relatedCriteria = useMemo(() => related && { related: { kind: related.row.kind, id: related.row.id, mode: related.mode } }, [related]);
    const relatedFeed = useFeed(relatedCriteria);
    const reload = () => { feed.reload(); if (related) relatedFeed.reload(); };

    const [panel, setPanel] = useState<Panel | undefined>(dispatchId ? { kind: "dispatch", id: dispatchId, full: true, route: true } : undefined);
    const [width, setWidth] = useState(savedWidth);
    const leave = useRef<LeaveDraft>();
    const [blocked, setBlocked] = useState<{ next: () => unknown; kept?: boolean }>();
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const starting = useRef<string>();
    // Odpowiedź serwera przychodzi po czasie, więc porównujemy ją z panelem otwartym teraz.
    const panelNow = useRef(panel);
    panelNow.current = panel;
    const turn = useRef(0);

    useEffect(() => { document.title = "Pisma"; }, []);

    // --- Skrzynki i pobieranie poczty ---
    const [boxes, setBoxes] = useState<MailboxSyncStatus[]>();
    const [boxError, setBoxError] = useState("");
    const [syncing, setSyncing] = useState(false);
    const readBoxes = () => fetchSyncStatus().then(result => { setBoxes(result.mailboxes); setBoxError(""); })
        .catch(() => setBoxError("Nie udało się odczytać stanu skrzynek."));
    useEffect(() => { if (mail) void readBoxes(); }, [mail]);
    async function synchronize() {
        setSyncing(true);
        setNotice("");
        try {
            const { projectOurId, contractId } = criteria;
            const result = await syncMailboxes({ projectOurId, contractId });
            const failed = result.mailboxes.filter(box => box.error).map(box => box.address);
            if (failed.length) setNotice("Błąd synchronizacji: " + failed.join(", "));
            else if (result.remaining > (result.held ?? 0)) setNotice("Kliknij „Odśwież pocztę” ponownie, aby pobrać pozostałą pocztę.");
            void readBoxes();
            reload();
        } catch { setNotice("Nie udało się zsynchronizować poczty."); }
        finally { setSyncing(false); }
    }

    // --- Panel ---
    /** Zapisuje otwarty szkic i dopiero wtedy przechodzi dalej. Gdy zapis się nie uda, zostajemy w szkicu. */
    async function leaveThen(next: () => unknown, retry = false) {
        const mine = ++turn.current;
        const saved = !leave.current || await leave.current.save(retry);
        if (mine !== turn.current) return;
        if (saved) { setBlocked(undefined); await next(); }
        else setBlocked({ next, kept: leave.current?.kept });
    }
    const wasDispatch = panel?.kind === "dispatch";
    function show(next?: Panel) {
        setError("");
        setPanel(next);
        // Szkic mógł zmienić temat, adresatów albo stan wysyłki.
        if (wasDispatch) reload();
    }
    function close() {
        void leaveThen(() => {
            if (panel?.kind === "dispatch" && panel.route) {
                if (window.history.state?.idx > 0) navigate(-1); else navigate("/letters");
            } else show(undefined);
        });
    }
    const openDispatch = (id: number, row = panel?.row) => void leaveThen(() => show({ kind: "dispatch", id, row }));

    /** Tworzy szkic dla pozycji i otwiera go w panelu. */
    async function start(row: FeedRow, create: () => Promise<{ id: number } | undefined>) {
        // Drugie kliknięcie dwukliku nie może unieważnić pierwszego.
        if (starting.current === row.key) return;
        starting.current = row.key;
        await leaveThen(async () => {
            const mine = turn.current;
            setError("");
            try {
                const draft = await create();
                // Osoba mogła w tym czasie otworzyć coś innego; szkic zostaje wtedy na liście.
                // Drugi zapis obejmuje to, co dopisano w poprzednim szkicu podczas tworzenia nowego.
                if (draft && mine === turn.current) await leaveThen(() => show({ kind: "dispatch", id: draft.id, row }));
                else if (draft) reload();
            } catch (e) { setError(dispatchError(e)); }
        }).finally(() => { if (starting.current === row.key) starting.current = undefined; });
    }
    /** Zamyka panel pozycji, której już nie ma. */
    function forget(row: FeedRow) {
        const now = panelNow.current;
        if (now && (now.kind === "dispatch" ? row.kind === "dispatch" && now.id === row.id : now.row.key === row.key)) show(undefined);
    }
    const problem = (row: LetterRow, kind: SendProblem) => void leaveThen(() => show({ kind: "notice", row, problem: kind }));
    const unavailable = (e: unknown) => (e as { status?: number }).status === 404;
    const senders = (row: FeedRow) => boxes?.filter(box => box.canDispatch && box.projectOurId && box.projectOurId === projectOf(row)) ?? [];
    /** Projekt może mieć kilka skrzynek, a skrzynka może obsługiwać tylko jeden kontrakt, więc bierzemy pierwszą przyjętą przez serwer. */
    async function newMail(row: LetterRow, extra: object = {}) {
        for (const box of senders(row)) {
            try { return await dispatchApi.create({ kind: "NEW", mailboxId: box.id, regardingLetterId: row.id, ...extra }); }
            catch (e) { if (!unavailable(e)) throw e; }
        }
        problem(row, "MAILBOX");
    }
    async function formal(row: LetterRow) {
        try { return await dispatchApi.create({ letterId: row.id }); }
        catch (e) {
            if (!unavailable(e)) throw e;
            problem(row, "MAILBOX");
        }
    }

    const actions: FeedActions = {
        mail, readOnly,
        canSendFrom: mailboxId => !!boxes?.some(box => box.id === mailboxId && box.canDispatch),
        select: (row, assignCase) => {
            if (row.kind === "dispatch" && !row.dispatch.deletedAt) openDispatch(row.id, row);
            else void leaveThen(() => show({ kind: "row", row, assignCase }));
        },
        openDispatch,
        related: row => void leaveThen(() => {
            if (!related) scroll.current = [list.current?.scrollTop ?? 0, window.scrollY];
            if (narrow || wasDispatch) show(narrow ? undefined : { kind: "dispatch", id: (panel as { id: number }).id, row: panel?.row });
            setRelated({ row, mode: "CASE" });
        }),
        sendLetter: row => {
            const { delivery } = row;
            if (delivery) openDispatch(delivery.id, row);
            else if (!isApproved(row.letter.status) && !isSent(row.letter.status)) problem(row, "UNAPPROVED");
            else if (boxes && !senders(row).length) problem(row, "MAILBOX");
            else start(row, () => formal(row));
        },
        resend: row => start(row, async () => {
            const id = row.delivery?.id ?? (await dispatchApi.list(row.id))[0]?.id;
            // Pismo wysłane poza PS nie ma jeszcze żadnej wysyłki, więc powstaje pierwsza.
            if (!id) return formal(row);
            const last = await dispatchApi.get(id);
            if (last.state !== "SENT") return last;
            const addresses = (items: Dispatch["to"]) => items.map(item => item.address).join(", ");
            return newMail(row, { to: addresses(last.to), cc: addresses(last.cc), subject: last.subject, bodyText: last.bodyText,
                selection: last.attachments.flatMap(pin => pin.kind === "DRIVE" && !pin.unavailable ? [{ key: "DRIVE:" + pin.gdFileId }] : []) });
        }),
        writeAbout: row => start(row, () => newMail(row)),
        replyToLetter: row => start(row, async () => {
            const box = row.envelope && boxes?.some(item => item.id === row.envelope!.mailboxId && item.canDispatch);
            return box ? dispatchApi.create({ sourceMailId: row.envelope!.id, mailboxId: row.envelope!.mailboxId, kind: "REPLY" }) : newMail(row);
        }),
        reply: (row, sourceMailId, mailboxId, kind: ReplyKind) => start(row, () => dispatchApi.create({ sourceMailId, mailboxId, kind })),
        setHidden: async (row, hidden) => {
            setError("");
            try {
                await setMessageHidden(row.id, hidden);
                setNotice(hidden ? "Ukryto mail dla wszystkich w PS. Znajdziesz go w: Filtry, Ukryte maile." : "Przywrócono mail.");
                forget(row);
                reload();
            } catch (e) {
                setError((e as { status?: number }).status === 409 ? "Tego maila nie można ukryć, bo jest powiązany z pismem lub wysyłką." : dispatchError(e));
            }
        },
        removeDraft: async row => {
            if (row.kind !== "dispatch" || !window.confirm("Przenieść szkic do kosza? Możesz go przywrócić przez 30 dni.")) return;
            const open = panel?.kind === "dispatch" && panel.id === row.id;
            if (open && leave.current && !await leave.current.save()) { setBlocked({ next: () => actions.removeDraft(row), kept: leave.current.kept }); return; }
            setError("");
            try {
                // Otwarty szkic mógł przed chwilą zapisać nowszą wersję niż ta z listy.
                await dispatchApi.remove(open ? await dispatchApi.get(row.id) : { ...row.dispatch, id: row.id, version: row.dispatch.version } as Dispatch);
                forget(row);
                retryAccess();
            } catch (e) { setError(dispatchError(e)); reload(); }
        },
        changed: message => { setNotice(message ?? ""); reload(); },
        removed: (row, message) => { forget(row); actions.changed(message); },
    };
    const added = (letter: RegisterLetter) => actions.changed(`Dodano pismo ${letterNumber(letter.number)}.`);

    // Po odświeżeniu listy panel pokazuje świeże dane tego samego wiersza.
    const shown = related ? relatedFeed : feed;
    const fresh = (row: FeedRow) => [...shown.rows, ...feed.rows].find(item => item.key === row.key) ?? row;
    const row = panel?.row && fresh(panel.row);
    const [draft, setDraft] = useState<Dispatch>();
    const focusPanel = () => aside.current?.querySelector<HTMLElement>("#panel-title")?.focus({ preventScroll: true });
    const openId = panel?.kind === "dispatch" ? panel.id : undefined;
    const isSelected = (item: FeedRow) => openId ? item.kind === "dispatch" && item.id === openId : item.key === row?.key;
    /** Wiersz otwartego szkicu pokazuje to, co już zapisano, bez ponownego wczytywania listy. */
    const live = (item: FeedRow): FeedRow => draft && item.kind === "dispatch" && item.id === draft.id && item.id === openId
        ? { ...item, dispatch: { ...item.dispatch, version: draft.version, subject: draft.subject, to: draft.to, cc: draft.cc } } : item;
    const anySelected = shown.rows.some(isSelected);

    // --- Kontekst szkicu i liczba powiązanych ---
    const anchor = panel?.kind === "dispatch" ? draft?.id === openId && draft ? { kind: "dispatch" as const, id: draft.id } : undefined
        : row && !(row.kind === "dispatch" && row.dispatch.deletedAt) ? { kind: row.kind, id: row.id } : undefined;
    const anchorKey = anchor && `${anchor.kind}:${anchor.id}|${draft && openId ? [draft.caseId, draft.contractId, draft.letterId, draft.regardingLetterId, draft.state] : ""}`;
    const [links, setLinks] = useState<{ key: string; count: number; place?: FeedRow }>();
    useEffect(() => {
        if (!anchor || !anchorKey) return;
        const controller = new AbortController();
        const letterId = draft?.letterId;
        const target = openId && letterId ? { kind: "letter" as const, id: letterId } : anchor;
        fetchFeed({ related: { ...target, mode: "CASE" } }, controller.signal).then(page => {
            if (controller.signal.aborted) return;
            const counts = page.relatedCounts;
            setLinks({ key: anchorKey, count: Math.max(counts?.CASE ?? 0, counts?.DIRECT ?? 0),
                place: page.rows.find(item => item.key === `${target.kind}:${target.id}` || !!openId && rowDelivery(item)?.id === openId) });
        }).catch(() => { /* Liczba i kontekst są dodatkiem; podgląd działa bez nich. */ });
        return () => controller.abort();
    }, [anchorKey]);
    const current = links?.key === anchorKey ? links : undefined;

    // --- Powrót do wyników, fokus i Escape ---
    const list = useRef<HTMLElement>(null);
    const aside = useRef<HTMLElement>(null);
    const scroll = useRef<[number, number]>();
    const relatedKey = useRef<string>();
    /** Fokus na tytule wiersza, a gdy wiersza już nie ma, na początku listy. */
    function focusRow(keys: (string | undefined)[]) {
        const target = Array.from(list.current?.querySelectorAll<HTMLElement>("button[data-row-key]") ?? []).find(item => keys.includes(item.dataset.rowKey) && !item.closest("[hidden]"));
        (target ?? list.current?.querySelector<HTMLElement>(".feed-tools:not([hidden]) :is(input[type=search], .feed-back)"))?.focus({ preventScroll: !target });
    }
    const full = panel?.kind === "dispatch" && !!panel.full && !narrow;
    // Zasłonięta lista nie przyjmuje fokusu; atrybut znika przed oddaniem jej fokusu. React 18 nie zna jeszcze `inert`.
    const covered = !!panel && (narrow || full);
    useLayoutEffect(() => { list.current?.toggleAttribute("inert", covered); }, [covered]);
    useLayoutEffect(() => {
        if (list.current) list.current.scrollTop = related ? 0 : scroll.current?.[0] ?? 0;
        if (narrow && scroll.current) window.scrollTo(0, related ? 0 : scroll.current[1]);
        if (!related) scroll.current = undefined;
        if (related) list.current?.querySelector<HTMLElement>(".feed-back")?.focus({ preventScroll: true });
        else if (relatedKey.current) focusRow([relatedKey.current]);
        relatedKey.current = related?.row.key;
    }, [related?.row.key]);
    const back = () => { setRelated(undefined); };

    const panelKey = panel && (panel.kind === "dispatch" ? "dispatch:" + panel.id : panel.row.key);
    const returnKeys = useRef<(string | undefined)[]>();
    useEffect(() => {
        if (panel) {
            returnKeys.current = [panel.row?.key, panelKey];
            // Podgląd wybrany z listy zostawia fokus na wierszu, żeby dało się przechodzić dalej.
            if (narrow || panel.kind !== "row") focusPanel();
        } else if (returnKeys.current) {
            focusRow(returnKeys.current);
            returnKeys.current = undefined;
        }
    }, [panelKey, panel?.kind]);

    // Wiersz z fokusem zniknął po odświeżeniu listy (usunięty, ukryty, przywrócony).
    const focused = useRef<Element>();
    useEffect(() => {
        if (focused.current && !focused.current.isConnected && document.activeElement === document.body && !covered) focusRow([]);
    }, [shown.rows]);

    const setFull = (value: boolean) => setPanel(now => now?.kind === "dispatch" ? { ...now, full: value } : now);
    const escape = useRef<() => void>();
    escape.current = !panel ? undefined : full ? () => setFull(false) : close;
    useEffect(() => {
        // Najpierw zamyka się to, co leży wyżej: menu, okno albo podpowiedź.
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || !escape.current || document.querySelector(".modal.show, .dropdown-menu.show, .popover")) return;
            event.preventDefault();
            escape.current();
        };
        document.addEventListener("keydown", onKey, true);
        return () => document.removeEventListener("keydown", onKey, true);
    }, []);

    // Lista i panel przewijają się osobno, więc ekran wypełnia dokładnie miejsce między menu a stopką.
    const split = useRef<HTMLDivElement>(null);
    const top = useSplitTop(split);

    function search(values: FieldValues) {
        setApplied({ ...values });
        rememberFilters(values);
        setNotice("");
        back();
        feed.reload();
    }
    /** Projekt zmienia listę od razu. Tekst i filtry czekające na „Szukaj” zostają w polach. */
    function pickProject(project: Project | null) {
        const choose = (values: FieldValues) => ({ _project: project,
            ...(project && values._contract && values._contract._project?.ourId !== project.ourId && { _contract: null, _case: null }) });
        Object.entries(choose(form.getValues())).forEach(([name, value]) => form.setValue(name, value));
        const next = { ...applied, ...choose(applied) };
        setApplied(next);
        rememberFilters(next);
        setNotice("");
    }
    function reset(values: FieldValues) {
        form.reset(values);
        search(values);
    }

    const chosen = applied._project ?? applied._contract?._project;
    const senderPlace = { projectId: chosen?.id, projectOurId: chosen?.ourId, contractId: applied._contract?.id };
    const { searchText, creationDateFrom: from, creationDateTo: to } = applied;
    const range = hasDates(view) && (from || to) ? ` utworzonych${from ? " od " + formatDate(from) : ""}${to ? " do " + formatDate(to) : ""}` : "";
    const total = shown.page?.total ?? shown.rows.length;
    const counted = plural(total, "pozycję", "pozycje", "pozycji");

    const results = (source: typeof feed, timeline: boolean) => <>
        {source.error && <p role="alert" className="feed-message">Nie udało się pobrać listy. Spróbuj ponownie. <button type="button" className={psButtonClass("outline-primary")} onClick={source.reload}>Ponów</button></p>}
        <div className="feed-count" role="status">{source.busy && !source.rows.length ? "Ładuję…" : source.outdated ? "Szukam…" : timeline
            ? `${plural(total, "pozycja", "pozycje", "pozycji")} · od najstarszej · bez ograniczenia dat`
            : `Znaleziono ${counted}${source.rows.length < total ? `, widać ${source.rows.length}` : ""} · najnowsze na górze`}</div>
        <ul className={"feed-list" + (source.outdated ? " outdated" : "")} aria-busy={source.busy}>
            {source.rows.map(item => <FeedItem key={item.key} row={live(item)} selected={isSelected(item) || (!!openId && !anySelected && item.key === row?.key)}
                relatedCount={isSelected(item) ? current?.count : undefined} actions={actions} timeline={timeline} />)}
        </ul>
        {source.page?.nextCursor && !source.outdated && <div className="feed-message feed-line">
            <button type="button" className={psButtonClass("outline-primary")} disabled={source.busy} onClick={() => source.more()}>
                {source.busy ? "Ładuję…" : timeline ? "Pokaż nowsze" : "Pokaż starsze"}</button>
            {total <= LOAD_ALL_LIMIT
                ? <button type="button" className={psButtonClass("outline-primary")} disabled={source.busy} onClick={() => source.more(Infinity)}>Wczytaj wszystkie ({total})</button>
                : <span className="feed-muted">Aby wczytać wszystkie naraz, zawęź wynik do {LOAD_ALL_LIMIT} pozycji.</span>}
        </div>}
    </>;

    const counts = relatedFeed.page?.relatedCounts;
    const place = related && (related.row.kind === "letter" ? related.row.item?._cases : related.row.context?.case && [related.row.context.case]);
    const caseLabel = place?.length === 1 ? `Cała sprawa: ${place[0]._displayNumber ?? ""} ${place[0]._type?.name ?? ""}`.trim() : place?.length ? "Wszystkie sprawy pozycji" : "Projekt bez sprawy";
    const modes: [RelatedMode, string][] = [["CASE", caseLabel], ["DIRECT", "Tylko powiązane bezpośrednio"]];
    const modeLabel = ([mode, label]: [RelatedMode, string]) => label + (counts ? ` (${counts[mode]})` : "");

    return <main ref={split as React.RefObject<HTMLElement> as React.RefObject<HTMLDivElement>}
        className={"feed-split tw-font-ps tw-text-ps-text" + (panel ? " open" : "")}
        style={{ "--feed-top": top + "px", "--feed-panel": width + "%" } as React.CSSProperties}>
        <section ref={list} onFocus={event => { focused.current = event.target; }} className="feed-pane" aria-label="Lista pism i maili">
            <div className="feed-tools" hidden={!!related}>
                <div className="feed-line">
                    <ScreenTitle title="Pisma" />
                    <span className="push" />
                    {mail && !!boxes?.length && <MailboxesMenu boxes={boxes} onOpen={readBoxes} />}
                    {mail && <button type="button" className="feed-button" disabled={syncing} onClick={() => void synchronize()}>{syncing ? "Odświeżam…" : "Odśwież pocztę"}</button>}
                    {!readOnly && <Dropdown align="end">
                        <Dropdown.Toggle as="button" type="button" bsPrefix="feed-button primary" data-pomoc="letter-add">+ Dodaj</Dropdown.Toggle>
                        <Dropdown.Menu className="feed-menu">
                            <OurLetterAddNewModalButton modalProps={{ onAddNew: added }} />
                            <IncomingLetterAddNewModalButton modalProps={{ onAddNew: added }} />
                            {mail && <OpenDispatch value={id => openDispatch(id, undefined)}><NewMessage inMenu place={senderPlace} onChanged={reload} /></OpenDispatch>}
                        </Dropdown.Menu>
                    </Dropdown>}
                </div>
                <FeedTools form={form} applied={applied} view={view} setView={next => { setView(next); setNotice(""); }} onSearch={search} onProject={pickProject} onReset={() => reset(defaultFilters())}
                    mail={mail} draftCount={draftCount ?? feed.page?.draftCount} attentionCount={feed.page?.attentionCount} narrow={narrow} />
            </div>
            {related && <div className="feed-tools">
                <div><button type="button" className="feed-link feed-back" onClick={back}>← Wróć do wyników</button></div>
                <h1>Powiązane z {relatedTo(related.row)}</h1>
                {narrow ? <select aria-label="Zakres powiązań" className="form-select" value={related.mode} onChange={event => setRelated({ ...related, mode: event.target.value as RelatedMode })}>
                    {modes.map(mode => <option key={mode[0]} value={mode[0]}>{modeLabel(mode)}</option>)}
                </select> : <div><div className="feed-segments" role="group" aria-label="Zakres powiązań">
                    {modes.map(mode => <button key={mode[0]} type="button" aria-pressed={mode[0] === related.mode} onClick={() => setRelated({ ...related, mode: mode[0] })}>{modeLabel(mode)}</button>)}
                </div></div>}
            </div>}
            {access === "error" && <p role="alert" className="feed-message">Nie udało się sprawdzić dostępu do poczty. Widzisz same pisma. <button type="button" className="feed-button" onClick={retryAccess}>Ponów</button></p>}
            {refreshFailed && mail && <p role="alert" className="feed-message">Nie udało się odświeżyć licznika szkiców. <button type="button" className="feed-button" onClick={retryAccess}>Ponów</button></p>}
            {boxError && <p role="alert" className="feed-message">{boxError}</p>}
            {error && <p role="alert" className="feed-message text-danger">{error}</p>}
            {notice && <p role="status" className="feed-message">{notice}</p>}
            {view === "TRASH" && !related && <p className="feed-message">Szkic można przywrócić przez 30 dni od usunięcia.</p>}
            <div hidden={!!related}>
                {results(feed, false)}
                {!feed.busy && !feed.error && !feed.outdated && !feed.rows.length && <div className="feed-empty">
                    <h2>Nic nie znaleziono</h2>
                    <p>Brak pism i maili{searchText?.trim() ? ` dla „${searchText.trim()}”` : ""}{applied._project ? ` w projekcie ${applied._project.ourId}` : ""}{range}.</p>
                    <div className="feed-line">
                        {range && <button type="button" className={psButtonClass("primary")} onClick={() => reset({ ...applied, creationDateFrom: "", creationDateTo: "" })}>Szukaj we wszystkich datach</button>}
                        <button type="button" className="feed-button" onClick={() => reset(defaultFilters())}>Wyczyść filtry</button>
                    </div>
                </div>}
            </div>
            {related && results(relatedFeed, true)}
            {related && !relatedFeed.busy && !relatedFeed.error && !relatedFeed.outdated && !relatedFeed.rows.length &&
                <p className="feed-message">Brak powiązanych pozycji. Ukrytych maili i szkiców z kosza tu nie widać.</p>}
        </section>
        {panel && <aside ref={aside} className={"feed-side" + (full ? " full" : "")} aria-labelledby="panel-title">
            {!narrow && !full && <Resizer width={width} setWidth={setWidth} />}
            {blocked && <Alert variant="danger" className="feed-blocked">
                <p>{blocked.kept ? "Twoich zmian nie ma w zapisanym szkicu. Są niżej, pod „Niezapisane zmiany do skopiowania”. Skopiuj je, zanim przejdziesz dalej."
                    : "Nie udało się zapisać zmian. Tekst jest nadal w tym oknie, nie przechodzę do innego wiersza."}</p>
                <div className="feed-line">
                    {!blocked.kept && <button type="button" className={psButtonClass("primary")} onClick={() => void leaveThen(blocked.next, true)}>Ponów zapis</button>}
                    <button type="button" className="feed-button" onClick={() => setBlocked(undefined)}>Zostań w szkicu</button>
                    <button type="button" className={psButtonClass("outline-danger")} onClick={() => {
                        turn.current++;
                        leave.current?.discard();
                        leave.current = undefined;
                        setBlocked(undefined);
                        void blocked.next();
                    }}>Odrzuć zmiany</button>
                </div>
            </Alert>}
            <OpenDispatch value={openDispatch}>
                {panel.kind === "dispatch" ? <DispatchEditor key={panel.id} id={panel.id} full={full} onFull={narrow ? undefined : setFull} onDiscarded={() => setBlocked(undefined)} onClose={close} leave={leave}
                    onLoaded={loaded => {
                        setDraft(loaded);
                        // Wczytana treść zastępuje nagłówek, na którym stał fokus.
                        if (document.activeElement === document.body) focusPanel();
                    }} context={current?.place ? <PanelPlace row={current.place} /> : undefined} />
                    : panel.kind === "notice" ? <SendNotice row={panel.row} problem={panel.problem} actions={actions} onClose={close} />
                    : row ? <RowPreview key={row.key} row={row} assignCase={panel.assignCase} actions={actions} relatedCount={current?.count} onClose={close} />
                    : <PanelFrame title="" onClose={close} />}
            </OpenDispatch>
        </aside>}
    </main>;
}
