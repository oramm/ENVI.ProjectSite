import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faEnvelope, faFileLines, faPen } from "@fortawesome/free-solid-svg-icons";
import { useMailAccess } from "./MailAccess";
import { FormProvider } from "../View/Modals/FormContext";
import { useForm } from "react-hook-form";
import type { Case, Contract } from "../../Typings/bussinesTypes";
import { CaseSelectMenuElement, ContractSelector } from "../View/Modals/CommonFormComponents/BussinesObjectSelectors";
import RepositoryReact from "../React/RepositoryReact";
import LettersSearch from "../Letters/LettersList/LettersSearch";
import FilterableTable from "../View/Resultsets/FilterableTable/FilterableTable";
import { LetterStatusBadge } from "../View/Resultsets/CommonComponents";
import { psButtonClass, psStatusBase, psTone } from "../View/psAppearance";
import CorrespondencePage from "./CorrespondencePage";
import { Criteria, Cursor, FeedFilter, FeedRow, fetchFeed, filters, rowDelivery, visibleLetterStatus } from "./feed";
import { DeliveryBadges } from "./DeliveryBadges";
import { fetchSyncStatus, MailboxSyncStatus, syncMailboxes } from "./correspondenceApi";
import { FeedDrawer, formatTime } from "./FeedDrawer";
import { NewMessage, DraftSummary } from "./DraftActions";
import "./FeedScreen.css";

const keyOf = (item: FeedRow) => item.key;
function selectionAction(row: FeedRow) {
    if (row.kind === "letter") return {
        label: "Otwórz pocztę pisma " + (row.letter.number || row.letter.description || formatTime(row.date)),
        content: <><FontAwesomeIcon icon={row.envelope || row.delivery || row.draftCount || row.draft ? faEnvelope : faFileLines}
            aria-hidden="true" /> Pismo {row.letter.number ?? "bez numeru"}</>,
    };
    const mail = row.kind === "mail";
    const draft = !mail && row.dispatch.state === "DRAFT";
    const kind = mail ? "wiadomość" : draft ? "szkic" : "wysyłkę";
    const subject = mail ? row.mail.subject : row.dispatch.subject;
    return {
        label: "Otwórz " + kind + " " + (subject?.trim() || [mail ? senderName(row.mail.from) : row.dispatch.author, formatTime(row.date)].filter(Boolean).join(" · ")),
        content: <><FontAwesomeIcon icon={draft ? faPen : faEnvelope} aria-hidden="true" />
            {mail ? "Mail" : row.dispatch.deletedAt ? "Kosz" : draft ? "Szkic" : "Wysyłka"}</>,
    };
}

function senderName(from: string) {
    const name = from.replace(/<[^<>]+>\s*$/, "").trim().replace(/^"(.+)"$/, "$1");
    return name.split("|")[0].trim() || name || from;
}

const columns = [{ selectionAction, renderTdBody: (row: FeedRow) => <Summary row={row} /> }];

function Summary({ row }: { row: FeedRow }) {
    const letter = row.kind === "letter" ? row : undefined;
    const mail = row.kind === "mail" ? row.mail : letter?.envelope;
    const dispatch = row.kind === "dispatch" ? row.dispatch : undefined;
    const delivery = rowDelivery(row);
    const timestamp = delivery?.sentAt ?? row.date;
    const status = letter && visibleLetterStatus(letter);
    const tone = mail?.direction === "IN" ? "received" : "sent";
    return <div className="feed-summary">
        <div className="tw-min-w-0">
            <strong className="tw-block tw-truncate">{letter ? letter.letter.description || "Bez opisu" : dispatch?.subject || mail?.subject || "(bez tematu)"}</strong>
            <div className="tw-truncate tw-text-ps-text-secondary">
                {mail && <>{letter && delivery?.state === "SENDING" && <>Wiadomość z {formatTime(letter.envelope?.date)} · </>}{senderName(mail.from)}{mail.snippet && " · " + mail.snippet}</>}
                {row.kind === "mail" && row.messagesInThread > 1 && <> · Wątek ({row.messagesInThread})</>}
                {dispatch && dispatch.state !== "DRAFT" && dispatch.author}
            </div>
            {dispatch?.state === "DRAFT" && <DraftSummary item={dispatch} />}
            {mail?.regardingLetterId && <div>Mail roboczy · Dotyczy pisma {mail.regardingLetterNumber || "bez numeru"}</div>}
            {row.kind === "mail" && row.hiddenAt && <div>{row.hiddenByName && <>Ukrył(a): {row.hiddenByName}, </>}{formatTime(row.hiddenAt)}</div>}
            {!letter?.draftCount && letter?.draft && <span className={psStatusBase + " " + psTone.draft}>Szkic · {letter.draft.author} · {formatTime(letter.draft.date)}</span>}
        </div>
        <div className="tw-flex tw-flex-wrap tw-gap-ps-4">
            {!!letter?.draftCount && <span className={psStatusBase + " " + psTone.draft}>Szkice ({letter.draftCount})</span>}
            {status && <span>{delivery && "Pismo: "}<LetterStatusBadge appearance="ps" status={status} /></span>}
            {dispatch?.deletedAt ? <span>Usunięto</span> : delivery ? <DeliveryBadges delivery={delivery} />
                : !letter && mail && <span className={psStatusBase + " " + psTone[tone]}>{mail.direction === "IN" ? "Odebrano" : "Wychodząca"}</span>}
        </div>
        {!dispatch?.deletedAt && <time dateTime={timestamp?.startsWith("0001-01-01") ? undefined : timestamp}>{formatTime(timestamp, !!letter && !mail && !delivery)}</time>}
    </div>;
}

export function FeedScreen({ register = false }: { register?: boolean }) {
    const [params] = useSearchParams();
    const { access, refresh, draftCount } = useMailAccess();
    const allowed = typeof access === "number";
    const folder = params.get("folder");
    const filter = folder === "DRAFTS" || folder === "MAIL" || folder === "ATTENTION" || folder === "HIDDEN" || folder === "TRASH" ? folder : "ALL";
    if (!register && !allowed) return <main className="container">
        {access === "loading" ? <p role="status">Sprawdzam dostęp do poczty…</p>
            : access === "error" ? <p role="alert">Nie udało się sprawdzić dostępu do poczty. <button onClick={refresh}>Ponów</button></p>
            : <p>Brak dostępu do poczty.</p>}
        <Link to="/letters">Rejestr pism</Link>
    </main>;
    if (!register && (["mailboxId", "contractId", "projectOurId", "caseId"].some(k => params.has(k))
        || folder === "INBOX" || folder === "SENT")) return <CorrespondencePage />;
    return <main className="feed-screen tw-font-ps tw-text-ps-text">
        {allowed && <div key="tabs" className="container">
            <h1 className="tw-text-lg tw-font-semibold tw-mb-ps-12">Pisma i korespondencja</h1>
            <nav aria-label="Rodzaj korespondencji" className="feed-tabs">
                {Object.entries(filters).map(([key, label]) => <Link key={key}
                    aria-current={key === (register ? "LETTERS" : filter) ? "page" : undefined}
                    to={key === "LETTERS" ? "/letters" : key === "ALL" ? "/correspondence" : "/correspondence?folder=" + key}><span>{label}</span>{key === "DRAFTS" && draftCount != null && ` (${draftCount}, moje ${access})`}</Link>)}
            </nav>
        </div>}
        {register ? <LettersSearch title="Rejestr pism" appearance="ps" /> : <Feed filter={filter} />}
    </main>;
}

function Feed({ filter }: { filter: FeedFilter }) {
    const { revision, beginRead, refreshFailed, refresh: retryAccess } = useMailAccess();
    const repository = useMemo(() => new RepositoryReact<FeedRow>({ name: "correspondenceFeed_temp",
        actionRoutes: { getRoute: "correspondenceFeed", editRoute: "", addNewRoute: "", deleteRoute: "" } }), []);
    const form = useForm();
    const contractLabel = React.useId();
    const caseLabel = React.useId();
    const contract: Contract | undefined = form.watch("_contract");
    const cases = useMemo(() => new RepositoryReact<Case>({
        name: "feedCases_temp", actionRoutes: { getRoute: "cases", editRoute: "", addNewRoute: "", deleteRoute: "" },
    }), [contract?.id]);
    useEffect(() => { form.setValue("_case", null); }, [contract?.id, form.setValue]);
    const [criteria, setCriteria] = useState<Omit<Criteria, "filter">>({});
    const [cursor, setCursor] = useState<Cursor>();
    const [page, setPage] = useState<{ rows: FeedRow[]; next: Cursor | null; revision: number }>({ rows: [], next: null, revision: 0 });
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [syncError, setSyncError] = useState("");
    const [syncing, setSyncing] = useState(false);
    const [boxes, setBoxes] = useState<MailboxSyncStatus[]>([]);
    const [selected, select] = useState<{ row: FeedRow }>();
    const results = useRef<HTMLDivElement>(null);
    const search = useRef<HTMLInputElement>(null);
    const loadedPages = useRef(1);
    const returnKey = useRef<string>();
    useEffect(() => {
        if (selected) returnKey.current = selected.row.key;
        else if (returnKey.current) {
            const buttons = results.current?.querySelectorAll<HTMLButtonElement>("button[data-row-key]");
            const target = buttons && Array.from(buttons).find(button => button.dataset.rowKey === returnKey.current);
            (target ?? search.current)?.focus();
            returnKey.current = undefined;
        }
    }, [selected]);
    const [statusRevision, refreshStatus] = useState(0);
    const [statusError, setStatusError] = useState("");
    const [refresh, setRefresh] = useState(0);
    const reload = () => { setCursor(undefined); setRefresh(n => n + 1); };
    const previousRevision = useRef(revision);
    const previousFilter = useRef(filter);
    const previousCriteria = useRef(criteria);
    useEffect(() => {
        document.title = "Pisma i korespondencja";
        let current = true;
        setStatusError("");
        fetchSyncStatus().then(result => { if (current) setBoxes(result.mailboxes); }).catch(() => {
            if (current) setStatusError("Nie udało się odczytać stanu skrzynek.");
        });
        return () => { current = false; };
    }, [statusRevision]);
    useEffect(() => {
        if (previousRevision.current !== revision) {
            previousRevision.current = revision;
            if (cursor) { setCursor(undefined); return; }
        }
        if (previousFilter.current !== filter || previousCriteria.current !== criteria) {
            loadedPages.current = 1;
            previousFilter.current = filter;
            previousCriteria.current = criteria;
            select(undefined);
            setNotice("");
            setPage(p => ({ rows: [], next: null, revision: p.revision + 1 }));
            if (cursor) { setCursor(undefined); return; }
        }
        const controller = new AbortController();
        const { signal } = controller;
        setBusy(true);
        setError("");
        async function readPages() {
            const count = cursor ? 1 : loadedPages.current;
            let result = await fetchFeed({ filter, ...criteria, cursor }, signal);
            const rows = [...result.rows];
            let pages = 1;
            while (!signal.aborted && pages < count && result.nextCursor) {
                result = await fetchFeed({ filter, ...criteria, cursor: result.nextCursor }, signal);
                rows.push(...result.rows);
                pages++;
            }
            return { ...result, rows, pages };
        }
        const { report, stale } = beginRead();
        readPages().then(result => {
            if (signal.aborted) return;
            loadedPages.current = cursor ? loadedPages.current + 1 : result.pages;
            const focused = document.activeElement as HTMLElement | null;
            const key = focused?.dataset.rowKey;
            if (!cursor && key && results.current?.contains(focused) && !result.rows.some(row => row.key === key)) {
                search.current?.focus();
            }
            report(result.myDraftCount, result.draftCount);
            setPage(p => {
                const rows = new Map((cursor ? p.rows : []).map(row => [row.key, row]));
                result.rows.forEach(row => rows.set(row.key, row));
                return { rows: [...rows.values()], next: result.nextCursor, revision: p.revision + 1 };
            });
        }).catch(() => {
            if (signal.aborted) return;
            // Nowszy licznik nie zawiera wierszy. Pobierz brakującą stronę na nowo.
            if (stale()) setRefresh(n => n + 1);
            else setError("Nie udało się pobrać korespondencji. Spróbuj ponownie.");
        })
            .finally(() => { if (!signal.aborted) setBusy(false); });
        return () => controller.abort();
    }, [filter, criteria, cursor, refresh, beginRead, revision]);

    async function synchronize() {
        setSyncing(true);
        setSyncError("");
        try {
            const result = await syncMailboxes(criteria);
            const failed = result.mailboxes.filter(box => box.error).map(box => box.address);
            if (failed.length) setSyncError("Błąd synchronizacji: " + failed.join(", "));
            else if (result.remaining > (result.held ?? 0)) setSyncError("Kliknij „Odśwież” ponownie, aby pobrać pozostałą pocztę.");
            refreshStatus(n => n + 1);
            reload();
        } catch { setSyncError("Nie udało się zsynchronizować poczty."); }
        finally { setSyncing(false); }
    }

    return <>
        <div className="container">
            <div className="tw-mb-ps-12"><NewMessage key={filter} onChanged={reload} /></div>
            {filter === "TRASH" && <p>Szkic można przywrócić przez 30 dni od usunięcia.</p>}
            <form role="search" autoComplete="off" className="feed-search" onSubmit={event => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                const value = (name: string) => String(data.get(name) || "").trim() || undefined;
                setCursor(undefined);
                setCriteria({ searchText: value("searchText"), projectOurId: value("projectOurId"),
                    contractId: contract?.id, caseId: contract ? form.getValues("_case")?.id : undefined });
            }}>
                <input ref={search} type="search" name="searchText" maxLength={200} autoComplete="off" aria-label="Szukaj pism i maili" placeholder="Numer pisma, temat, nadawca lub treść…" />
                <button className={psButtonClass("primary")}>Szukaj</button>
                <button type="button" className={psButtonClass("outline-primary")} disabled={syncing}
                    onClick={() => void synchronize()}>{syncing ? "Odświeżam…" : "Odśwież"}</button>
                <details>
                    <summary>Filtry</summary>
                    <div className="tw-flex tw-flex-wrap tw-gap-ps-12">
                        <label>Oznaczenie projektu<input name="projectOurId" maxLength={40} pattern="[a-zA-Z0-9._\-]+" /></label>
                        <FormProvider value={form}>
                            <div className="tw-min-w-0 tw-flex-1 tw-basis-64" role="group" aria-label="Numer umowy"><span id={contractLabel}>Numer umowy</span><ContractSelector labelledBy={contractLabel} defaultStatuses={[]} /></div>
                            {contract && <div className="tw-min-w-0 tw-flex-1 tw-basis-64" role="group" aria-label="Sprawa">
                                <span id={caseLabel}>Sprawa</span>
                                <CaseSelectMenuElement labelledBy={caseLabel} key={contract.id} _contract={contract} repository={cases} multiple={false} />
                            </div>}
                        </FormProvider>
                    </div>
                </details>
            </form>
            {!selected && refreshFailed && <p role="alert">Nie udało się odświeżyć licznika szkiców. <button className={psButtonClass("outline-primary")} onClick={retryAccess}>Ponów</button></p>}
            {statusError && <p role="alert">{statusError}</p>}
            {notice && <p role="alert">{notice}</p>}
            {syncError && <p role="alert">{syncError}</p>}
            {error && <p role="alert">{error} <button className={psButtonClass("outline-primary")} onClick={() => setRefresh(n => n + 1)}>Ponów</button></p>}
            {busy && <p role="status">Ładuję korespondencję…</p>}
        </div>
        <div ref={results} className="feed-results">
            <FilterableTable id="correspondenceFeed" appearance="ps" repository={repository} rowKey={keyOf}
                initialObjects={page.rows} externalUpdate={page.revision} snapshotMode="criteria-only"
                showTableHeader={false} isDeletable={false} tableStructure={columns} paginated onRowClick={row => select({ row })} />
        </div>
        {page.next && <div className="container tw-mt-ps-12"><button className={psButtonClass("outline-primary")}
            disabled={busy} onClick={() => { if (page.next === cursor) setRefresh(n => n + 1); else setCursor(page.next!); }}>Pokaż starsze</button></div>}
        {selected && <FeedDrawer key={selected.row.key} row={selected.row} boxes={boxes} needsAction={filter === "ATTENTION"}
            close={() => select(undefined)} onChanged={message => { setNotice(message ?? ""); select(current => current === selected ? undefined : current); reload(); }} />}
    </>;
}
