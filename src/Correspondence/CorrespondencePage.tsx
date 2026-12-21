import { NewMessage } from "./DraftActions";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, Col, Nav, Row } from "react-bootstrap";
import { Link, useSearchParams } from "react-router-dom";
import { dispatchApi, dispatchError, dispatchPath, DispatchSummary, stateLabel } from "./dispatchApi";
import { MailMessageData } from "../../Typings/bussinesTypes";
import FilterableTable from "../View/Resultsets/FilterableTable/FilterableTable";
import { CorrespondenceRepository, fetchSyncStatus, MailboxScope, MailboxSyncStatus, MailFolder, syncMailboxes } from "./correspondenceApi";
import { makeCorrespondenceFilterBody } from "./CorrespondenceFilterBody";
import { MessageView } from "./MessageView";

const FOLDERS: { key: MailFolder | "DRAFTS"; label: string }[] = [
    { key: "INBOX", label: "Odebrane" },
    { key: "SENT", label: "Wysłane" },
    { key: "DRAFTS", label: "Szkice" },
    { key: "ATTENTION", label: "Wymagające reakcji" },
];

/** Godzina, a gdy synchronizacja była innego dnia niż dziś - data i godzina. */
export function formatSyncTime(date: Date, now = new Date()): string {
    const time = date.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
    return date.toDateString() === now.toDateString() ? time : `${date.toLocaleDateString("pl-PL")} ${time}`;
}
const toNumber = (value: string | number | null | undefined) => (value !== null && value !== undefined && value !== "" && !Number.isNaN(Number(value)) ? Number(value) : undefined);

/** Najstarsza zakończona synchronizacja z podanych skrzynek (null = którejś jeszcze nie doczytano do końca). */
function oldestRun(runs: (string | null | undefined)[]): Date | null {
    if (runs.length === 0 || runs.some(run => !run)) return null;
    return new Date(Math.min(...runs.map(run => new Date(run!).getTime())));
}

export default function CorrespondencePage({ embedded = false, contractId }: { embedded?: boolean; contractId?: number }) {
    const [params, setParams] = useSearchParams();
    const [embeddedFolder, setEmbeddedFolder] = useState<MailFolder | "DRAFTS">("INBOX");
    const folder = embedded ? embeddedFolder : FOLDERS.find(f => f.key === params.get("folder"))?.key ?? "INBOX";
    const [boxes, setBoxes] = useState<MailboxSyncStatus[]>();
    const [statusRefresh, setStatusRefresh] = useState(0);
    const [selected, setSelected] = useState<MailMessageData | null>(null);
    const [refreshKey, setRefreshKey] = useState(0);
    const [syncing, setSyncing] = useState(false);
    const [syncError, setSyncError] = useState("");
    const [syncedAt, setSyncedAt] = useState<Date | null>(null);
    const [mailboxProblems, setMailboxProblems] = useState<string[]>([]);
    const [remaining, setRemaining] = useState(0);

    const scope = useMemo(() => ({
        mailboxId: toNumber(params.get("mailboxId")),
        projectOurId: params.get("projectOurId") || undefined,
        contractId: contractId ?? toNumber(params.get("contractId")),
        caseId: toNumber(params.get("caseId")),
    }), [params, contractId]);
    const hasProjectScope = !!(scope.projectOurId || scope.contractId || scope.mailboxId);

    const repository = useMemo(() => new CorrespondenceRepository(), [scope, folder]);
    const mailboxScope = useMemo(() => ({ mailboxId: scope.mailboxId, projectOurId: scope.projectOurId, contractId: scope.contractId }),
        [scope.mailboxId, scope.projectOurId, scope.contractId]);

    // Stan skrzynek z osobnej trasy, niezależnie od wyników listy: skrzynka bez wiadomości albo z błędem logowania też się liczy.
    // Ekran nie synchronizuje się sam przy otwarciu.
    const showStatus = useCallback((boxes: MailboxSyncStatus[]) => {
        setBoxes(boxes);
        setSyncedAt(oldestRun(boxes.map(box => box.lastSuccessAt)));
        setMailboxProblems(boxes.filter(box => box.error).map(box => `${box.address}: ${box.error}`));
    }, []);
    useEffect(() => {
        let cancelled = false;
        setSyncError("");
        setBoxes(undefined);
        fetchSyncStatus(mailboxScope)
            .then(result => { if (!cancelled) showStatus(result.mailboxes); })
            .catch(e => { if (!cancelled) setSyncError(e instanceof Error ? e.message : "Nie udało się odczytać stanu skrzynek."); });
        return () => { cancelled = true; };
    }, [mailboxScope, showStatus, statusRefresh]);
    const FilterBody = useMemo(() => makeCorrespondenceFilterBody({ showProject: !hasProjectScope, showToReview: folder === "SENT" }), [hasProjectScope, folder]);
    const fixedCriteria = useMemo(() => ({ ...scope, folder }), [scope, folder]);

    async function refresh() {
        setSyncing(true);
        setSyncError("");
        try {
            // Projekt wybrany w formularzu wyszukiwania (bez zawężenia z adresu) zawęża też synchronizację.
            const chosenProject = repository.lastCriteria.projectOurId as string | undefined;
            const result = await syncMailboxes(hasProjectScope || !chosenProject ? mailboxScope : { ...mailboxScope, projectOurId: chosenProject });
            showStatus(result.mailboxes);
            setRemaining(result.remaining - (result.held ?? 0));
            setRefreshKey(key => key + 1);
        } catch (e) {
            setSyncError(e instanceof Error ? e.message : "Nie udało się pobrać nowej poczty.");
        } finally { setSyncing(false); }
    }

    return (
        <div className={embedded ? "" : "container-fluid py-3"}>
            {!embedded && <h2 className="h4">Korespondencja</h2>}
            {scope.caseId && <div className="tw-mb-ps-12"><NewMessage key={scope.caseId} caseId={scope.caseId} /></div>}
            {folder !== "DRAFTS" && <div className="d-flex align-items-center gap-2 mb-2 flex-wrap">
                <Button size="sm" variant="outline-primary" disabled={syncing} onClick={() => void refresh()}>{syncing ? "Odświeżam…" : "Odśwież"}</Button>
                <small className="text-muted">{syncedAt ? `Zsynchronizowano ${formatSyncTime(syncedAt)}` : "Brak informacji o ostatniej synchronizacji"}</small>
                {remaining > 0 && <small className="text-muted">Jest jeszcze więcej poczty do pobrania - kliknij „Odśwież” ponownie.</small>}
            </div>}
            {syncError && <Alert variant="warning">{syncError}</Alert>}
            {mailboxProblems.length > 0 && <Alert variant="warning">Nie udało się pobrać poczty ze skrzynki: {mailboxProblems.join("; ")}</Alert>}
            <Nav variant="tabs" activeKey={folder} onSelect={key => {
                if (!key) return;
                setSelected(null);
                if (embedded) setEmbeddedFolder(key as MailFolder | "DRAFTS");
                else {
                    const next = new URLSearchParams(params);
                    next.set("folder", key);
                    setParams(next, { replace: true });
                }
            }} className="mb-3">
                {FOLDERS.map(item => <Nav.Item key={item.key}><Nav.Link eventKey={item.key}>{item.label}</Nav.Link></Nav.Item>)}
            </Nav>
            {folder === "DRAFTS"
                ? <Drafts boxes={boxes} scope={hasProjectScope ? mailboxScope : undefined}
                    refreshStatus={() => setStatusRefresh(n => n + 1)} />
                : <Row className="g-3">
                    <Col xs={12} lg={5}>
                        <FilterableTable<MailMessageData>
                            refreshToken={refreshKey}
                            id={`correspondence-${folder}-${JSON.stringify(scope)}`}
                            repository={repository}
                            fixedCriteria={fixedCriteria}
                            searchOnMount
                            // Treść poczty nie trafia do sessionStorage przeglądarki: zapamiętujemy tylko kryteria.
                            snapshotMode="criteria-only"
                            isDeletable={false}
                            showTableHeader={false}
                            FilterBodyComponent={FilterBody}
                            onRowClick={setSelected}
                            tableStructure={[{
                                renderTdBody: item => <div>
                                    <div className="d-flex justify-content-between gap-2"><strong className="text-truncate">{item.subject || "(bez tematu)"}</strong>
                                        <small className="text-muted text-nowrap">{new Date(item.date).toLocaleDateString("pl-PL")}</small></div>
                                    <small className="d-block text-truncate">{folder === "SENT" ? `Do: ${item.to}` : item.from}</small>
                                    <small className="text-muted">
                                        {item._mailbox?.projectOurId ?? item._mailbox?.address}
                                        {item.hasAttachments && " · załącznik"}
                                        {!!item.messagesInThread && item.messagesInThread > 1 && ` · ${item.messagesInThread} wiadomości`}
                                        {item._regardingLetter && ` · Dotyczy pisma ${item._regardingLetter.number || "bez numeru"}`}
                                        {item._letters?.map(letter => ` · Pismo formalne ${letter.number}`)}
                                        {item._case && " · sprawa"}
                                    </small>
                                </div>,
                            }]}
                        />
                    </Col>
                    <Col xs={12} lg={7}>
                        {selected ? <MessageView messageId={selected.id} scope={selected._mailbox} viewedMailboxId={scope.mailboxId}
                            onChanged={() => setRefreshKey(key => key + 1)} />
                            : <p className="text-muted">Wybierz wiadomość z listy.</p>}
                    </Col>
                </Row>}
        </div>
    );
}

function Drafts({ boxes, scope, refreshStatus }: { boxes?: MailboxSyncStatus[]; scope?: MailboxScope; refreshStatus: () => void }) {
    const [items, setItems] = useState<DispatchSummary[]>();
    const [error, setError] = useState("");
    const [refresh, setRefresh] = useState(0);
    useEffect(() => {
        let cancelled = false;
        setError("");
        setItems(undefined);
        dispatchApi.list().then(rows => {
            if (!cancelled) setItems(rows.filter(d => d.state !== "SENT" || d.copyState !== "OK"));
        }).catch(e => { if (!cancelled) setError(dispatchError(e)); });
        return () => { cancelled = true; };
    }, [refresh]);
    const visible = items?.filter(d => !scope || boxes?.some(b => b.id === d.mailboxId));
    return <section aria-label="Szkice i wysyłki">
        <Button size="sm" variant="outline-primary" className="mb-2" onClick={() => {
            refreshStatus();
            setRefresh(n => n + 1);
        }}>Odśwież szkice</Button>
        {error ? <Alert variant="warning">{error}</Alert> : !visible ? <p>Ładuję szkice…</p>
            : scope && !boxes ? <p>Czekam na listę skrzynek.</p>
            : !visible.length ? <p>Brak szkiców i wysyłek wymagających uwagi.</p>
            : <div className="list-group" style={{ overflowWrap: "anywhere" }}>
                {visible.map(d => <Link key={d.id} to={dispatchPath(d.id)} state={{ scope }}
                    className="list-group-item list-group-item-action d-flex flex-wrap gap-2 justify-content-between">
                    <span><strong>{d.subject || "(bez tematu)"}</strong><br />
                        <small>{d.fromAddress || boxes?.find(b => b.id === d.mailboxId)?.address}</small>
                        {d.regardingLetter && <small className="d-block">Dotyczy pisma {d.regardingLetter.number || d.regardingLetter.description || "bez numeru"}</small>}
                        {d.letter && <small className="d-block">Pismo formalne {d.letter.number || d.letter.description || "bez numeru"}</small>}
                        <small className="d-block">{[d.contractNumber, d.contractName, d.caseNumber, d.caseName].filter(Boolean).join(" · ")}</small></span>
                    <span>Wysyłka: {stateLabel[d.state]}{d.state === "SENT" && " · brak potwierdzonej kopii"}</span>
                </Link>)}
            </div>}
    </section>;
}
